/**
 * READ-ONLY reconciliation of one vendor's legacy Khata data (P0-06).
 * Reads Firestore, writes two local files, changes nothing anywhere.
 *
 *   npx ts-node -O '{"module":"commonjs"}' scripts/ledger/reconcile.ts --vendor=<vendorId> [--out=./reconciliation]
 *
 * Output: <out>/<vendorId>.csv (per customer) and <vendorId>.json (anomalies, totals, checksum).
 * Run it against a staging copy or a Firestore export first.
 */
import 'dotenv/config';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import { mkdirSync, writeFileSync } from 'fs';
import path from 'path';
import { reconcileBusiness, reconciliationCsv } from '../../lib/ledger/reconciliation';

function arg(name: string): string | undefined {
    const hit = process.argv.find(a => a.startsWith(`--${name}=`));
    return hit?.slice(name.length + 3);
}

async function main() {
    const vendorId = arg('vendor');
    const outDir = arg('out') || './reconciliation';
    if (!vendorId) {
        console.error('Usage: reconcile.ts --vendor=<vendorId> [--out=dir]');
        process.exit(2);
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
    const db = getFirestore();
    const vendorRef = db.collection('vendors').doc(vendorId);
    const vendor = await vendorRef.get();
    if (!vendor.exists) throw new Error(`Vendor ${vendorId} not found`);
    const currency = String(vendor.get('currency') || 'INR');

    const customerDocs = (await vendorRef.collection('customers').get()).docs;
    const customers = customerDocs.map(d => ({ id: d.id, name: d.get('name'), balance: d.get('balance') }));

    // Per-customer subcollections are what the customer screen lists.
    const transactions: { id: string; customerId: string; type: unknown; amount: unknown }[] = [];
    for (const c of customerDocs) {
        const txs = await c.ref.collection('transactions').get();
        for (const t of txs.docs) {
            transactions.push({ id: t.id, customerId: c.id, type: t.get('type'), amount: t.get('amount') });
        }
    }

    const report = reconcileBusiness({ businessId: vendorId, currency, customers, transactions });

    // The vendor-wide copy should mirror the subcollections; report divergence.
    const vendorCopy = await vendorRef.collection('transactions').select().get();
    const copyDivergence = vendorCopy.size - transactions.length;

    mkdirSync(outDir, { recursive: true });
    writeFileSync(path.join(outDir, `${vendorId}.csv`), reconciliationCsv(report));
    writeFileSync(path.join(outDir, `${vendorId}.json`), JSON.stringify({
        ...report,
        customers: undefined,
        vendorTransactionCopyCount: vendorCopy.size,
        customerTransactionCount: transactions.length,
        copyDivergence,
        storedTotalPending: vendor.get('totalPending') ?? null,
    }, (_k, v) => (typeof v === 'bigint' ? v.toString() : v), 2));

    console.log(`${vendorId}: ${customers.length} customers, ${transactions.length} transactions, ` +
        `${report.totals.customersWithMismatch} mismatched, ${report.anomalies.length} anomalies, ` +
        `copy divergence ${copyDivergence}. Checksum ${report.checksum.slice(0, 12)}…`);
}

main().catch((e) => {
    console.error('Reconciliation failed:', e.message);
    process.exit(1);
});
