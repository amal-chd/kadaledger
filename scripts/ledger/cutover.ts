/**
 * Cut one vendor over from Firestore Khata to the Postgres ledger (ADR-001, L-05).
 *
 * DRY RUN (default — reads only, writes a local report):
 *   npm run ledger:cutover -- --vendor=<id>
 *
 * COMMIT (changes Firestore and Postgres):
 *   npm run ledger:cutover -- --vendor=<id> --commit \
 *       --project=<firebase project id> --backup=<path to a verified export> \
 *       --performed-by=<your name> [--cutover-date=YYYY-MM-DD] [--accept-recorded-balances]
 *
 * --accept-recorded-balances: use each customer's stored balance even where it
 * differs from the sum of their transactions. Only after reviewing the dry-run CSV.
 */
import 'dotenv/config';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { Pool } from 'pg';
import { existsSync, mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { wrapPgPool } from '../../lib/ledger/sql';
import { LedgerService } from '../../lib/ledger/ledger-service';
import { runCutover } from '../../lib/ledger/cutover';
import { FirestoreCutoverStore } from '../../lib/ledger/cutover-firestore';
import { reconciliationCsv } from '../../lib/ledger/reconciliation';
import { businessDate } from '../../lib/ledger/posting-rules';

const args = new Map(process.argv.slice(2).map(a => {
    const m = /^--([^=]+)(?:=(.*))?$/.exec(a);
    return m ? [m[1], m[2] ?? 'true'] as [string, string] : ['', ''] as [string, string];
}));

function fail(msg: string): never {
    console.error(`\n✖ ${msg}\n`);
    process.exit(2);
}

async function main() {
    const vendorId = args.get('vendor');
    if (!vendorId || vendorId === 'true') fail('--vendor=<vendorId> is required');
    const commit = args.get('commit') === 'true';
    const cutoverDate = args.get('cutover-date') || businessDate(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(cutoverDate)) fail('--cutover-date must be YYYY-MM-DD');

    if (commit) {
        const project = args.get('project');
        if (!project || project !== process.env.FIREBASE_PROJECT_ID) {
            fail(`--project must equal FIREBASE_PROJECT_ID (${process.env.FIREBASE_PROJECT_ID ?? 'unset'}). This confirms which Firestore you are about to change.`);
        }
        const backup = args.get('backup');
        if (!backup || !existsSync(backup)) fail('--backup=<path> must point to an existing, verified Firestore export taken before this run');
        const who = args.get('performed-by');
        if (!who || who === 'true') fail('--performed-by=<name> is required for the audit record');
        if (!process.env.LEDGER_DATABASE_URL) fail('LEDGER_DATABASE_URL is not set');
    }

    if (!getApps().length) {
        initializeApp({
            credential: cert({
                projectId: process.env.FIREBASE_PROJECT_ID,
                clientEmail: process.env.FIREBASE_CLIENT_EMAIL,
                privateKey: process.env.FIREBASE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
            }),
        });
    }
    const pool = process.env.LEDGER_DATABASE_URL
        ? new Pool({ connectionString: process.env.LEDGER_DATABASE_URL, ssl: process.env.LEDGER_DB_SSL === 'disable' ? false : { rejectUnauthorized: true } })
        : null;

    try {
        // A dry run without a ledger DB still needs a LedgerService object; it is never called.
        const ledger = new LedgerService(pool ? wrapPgPool(pool) : (null as any));
        const result = await runCutover({
            store: new FirestoreCutoverStore(getFirestore()),
            ledger,
            vendorId,
            cutoverDate,
            performedBy: args.get('performed-by') || 'dry-run',
            dryRun: !commit,
            acceptRecordedBalances: args.get('accept-recorded-balances') === 'true',
        });

        const outDir = args.get('out') || './reconciliation';
        if ('report' in result && result.report) {
            mkdirSync(outDir, { recursive: true });
            const stamp = new Date().toISOString().replace(/[:.]/g, '-');
            writeFileSync(path.join(outDir, `${vendorId}-${stamp}.csv`), reconciliationCsv(result.report));
            writeFileSync(path.join(outDir, `${vendorId}-${stamp}.json`), JSON.stringify(
                { ...result, report: { ...result.report, customers: undefined } },
                (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));
            console.log(`Report written to ${outDir}/${vendorId}-${stamp}.{csv,json}`);
        }

        switch (result.status) {
            case 'DRY_RUN':
                console.log(`DRY RUN ${vendorId}: ${result.report.customers.length} customers, ` +
                    `${result.report.totals.customersWithMismatch} mismatched, ${result.report.anomalies.length} anomalies.`);
                console.log(result.plan
                    ? `Would post ${result.plan.entries.length} opening entries, receivables ${result.plan.totalReceivableMinor} minor units.`
                    : `Cutover would be BLOCKED: ${result.blockedReason}`);
                break;
            case 'BLOCKED':
                console.log(`BLOCKED: ${result.reason}\nVendor stays CUTTING_OVER (Khata keeps working; events accumulate). Re-run after review.`);
                process.exitCode = 3;
                break;
            case 'LIVE':
                console.log(result.resumed
                    ? `Resumed: ledger already had the cutover; vendor marked LIVE.`
                    : `LIVE: posted ${result.plan!.entries.length} opening entries; ${result.includedEvents} outbox events included in opening balances.`);
                if (result.lateCustomersTracked.length) console.log(`Tracked ${result.lateCustomersTracked.length} late zero-balance customer(s).`);
                if (result.untrackedWithBalance.length) {
                    console.error(`\n⚠ ${result.untrackedWithBalance.length} customer(s) are NOT ledger-tracked but have a balance: ` +
                        `${result.untrackedWithBalance.join(', ')}.\nTheir entries bypassed the ledger. Investigate before relying on ledger balances.`);
                    process.exitCode = 4;
                }
                break;
            case 'ALREADY_LIVE':
                console.log(`${vendorId} is already on the ledger. Nothing to do.`);
                break;
        }
    } finally {
        await pool?.end();
    }
}

main().catch((e) => {
    console.error('Cutover failed:', e.message);
    process.exit(1);
});
