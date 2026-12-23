import { InvalidAmountError } from '@/lib/accounting/money';
import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { vendorLedgerLocked } from '@/lib/ledger/outbox';
import {
    BackupInputError, LegacyImport, isBackupV2, legacyBodyToImport, legacyCsvToImport, EXCLUDED_COLLECTIONS,
} from '@/lib/backup/format';
import { planRestoreLegacy, planRestoreV2, RestorePlan } from '@/lib/backup/restore-plan';
import { applyRestorePlan, decodeBackupDocs, loadLiveState } from '@/lib/backup/firestore-backup';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * POST /api/vendor/import-data[?dryRun=1]
 *
 * Restores a backup by ADDING what is missing — it never overwrites or deletes
 * anything already in the account (see lib/backup/restore-plan.ts). Accepts:
 *   - a v2 JSON backup from GET /api/vendor/export-data
 *   - { csv: "<text>" } — an old CSV backup or the transactions CSV
 *   - { customers, transactions } — the body older dashboards sent
 * With dryRun=1 nothing is written; the response says what would change.
 */
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const vendorId = user.sub;
        const dryRun = new URL(req.url).searchParams.get('dryRun') === '1';

        let body: any;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'The backup file could not be read.' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        // A restore writes balances without ledger events; not allowed once a
        // vendor is moving to (or on) the ledger.
        const vendorSnap = await db.collection('vendors').doc(vendorId).get();
        if (!vendorSnap.exists) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        if (vendorLedgerLocked(vendorSnap.data())) {
            return NextResponse.json(
                { error: 'Import is unavailable while your account is on the new ledger. Add customers individually instead.' },
                { status: 409 }
            );
        }

        const currency = String(vendorSnap.get('currency') || 'INR').toUpperCase();
        let plan: RestorePlan;
        try {
            if (isBackupV2(body)) {
                if (body.vendor?.data?.currency && String(body.vendor.data.currency).toUpperCase() !== currency) {
                    throw new BackupInputError('This backup uses a different business currency.');
                }
                const collections: Record<string, any> = {};
                for (const [name, docs] of Object.entries(body.collections)) {
                    if (EXCLUDED_COLLECTIONS.has(name) || !Array.isArray(docs)) continue;
                    if (!/^[A-Za-z0-9_-]{1,100}$/.test(name)) throw new BackupInputError(`Unexpected collection "${name}" in the backup.`);
                    if (['__proto__', 'prototype', 'constructor'].includes(name)) throw new BackupInputError('Invalid collection name.');
                    const decoded = decodeBackupDocs(db, docs);
                    if (name === 'attachments' && decoded.some(doc => doc.data.path !== `vendors/${vendorId}/attachments/${doc.id}`)) {
                        throw new BackupInputError('Attachment files belong to the original business. Restore this backup there.');
                    }
                    collections[name] = decoded;
                }
                const backup = { ...body, collections };
                const others = Object.keys(collections).filter((n) => n !== 'customers' && n !== 'transactions');
                const live = await loadLiveState(db, vendorId, others);
                plan = planRestoreV2(backup, live, vendorId, currency);
            } else {
                let input: LegacyImport;
                if (typeof body?.csv === 'string') input = legacyCsvToImport(body.csv);
                else if (Array.isArray(body?.customers)) input = legacyBodyToImport(body);
                else return NextResponse.json({ error: 'This is not a Kada Ledger backup file.' }, { status: 400 });
                const live = await loadLiveState(db, vendorId, []);
                plan = planRestoreLegacy(input, live, vendorId, new Date(), currency);
            }
        } catch (e) {
            if (e instanceof BackupInputError) return NextResponse.json({ error: e.message }, { status: 400 });
            throw e;
        }

        if (dryRun) {
            return NextResponse.json({ success: true, dryRun: true, summary: { ...plan.summary, currency } });
        }
        await applyRestorePlan(db, vendorId, plan, currency);
        return NextResponse.json({
            success: true,
            summary: { ...plan.summary, currency },
            // kept for older clients
            imported: { customers: plan.summary.customersAdded, transactions: plan.summary.entriesAdded },
        });
    } catch (error: any) {
        if (error instanceof InvalidAmountError || error instanceof BackupInputError) {
            return NextResponse.json({ error: 'The backup contains inconsistent amounts or records. Check the currency and entries.' }, { status: 400 });
        }
        if (error?.code === 6 /* ALREADY_EXISTS */) {
            return NextResponse.json(
                { error: 'Some records changed while restoring. Nothing was overwritten — run the restore again to finish.' },
                { status: 409 }
            );
        }
        return NextResponse.json({ error: 'Failed to import data' }, { status: 500 });
    }
}
