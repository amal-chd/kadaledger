import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';
import { validateJournalEntry, JournalEntryInput, InvalidJournalError, UnbalancedJournalError } from '@/lib/accounting/journal-engine';
import { STANDARD_CHART_OF_ACCOUNTS } from '@/lib/accounting/chart-of-accounts';
import { normalizeIdempotencyKey } from '@/lib/ledger/legacy-transaction-input';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();

        const snap = await db
            .collection('vendors')
            .doc(vendorId)
            .collection('journal_entries')
            .orderBy('entryDate', 'desc')
            .limit(100)
            .get();

        const entries = snap.docs.map(doc => doc.data());
        return NextResponse.json(serializeFirestoreData(entries));

    } catch (error) {
        console.error('Fetch journals error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

/**
 * POST a manual journal entry.
 *
 * Posted entries are immutable: the document is written with create(), so an
 * existing entry can never be overwritten (previously a client-supplied `id`
 * replaced a posted entry). Corrections go through reversal entries.
 *
 * Send `Idempotency-Key` to make retries safe; replaying the same key returns
 * the already-posted entry.
 */
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vendorId = user.sub;
        let body: any;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
        }

        let idempotencyKey: string | null;
        try {
            idempotencyKey = normalizeIdempotencyKey(req.headers.get('idempotency-key') ?? body?.idempotencyKey);
        } catch (e: any) {
            return NextResponse.json({ error: e.message }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(vendorId);
        const vendorSnap = await vendorRef.get();
        if (!vendorSnap.exists) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const currency = String(body?.currency || vendorSnap.data()?.currency || 'INR').toUpperCase();

        const entryDate = String(body?.entryDate || new Date().toISOString().split('T')[0]);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(entryDate) || isNaN(Date.parse(entryDate))) {
            return NextResponse.json({ error: 'entryDate must be YYYY-MM-DD' }, { status: 400 });
        }

        const jeRef = idempotencyKey
            ? vendorRef.collection('journal_entries').doc(`je_${idempotencyKey}`)
            : vendorRef.collection('journal_entries').doc();

        // Only whitelisted fields from the client; id/status/postedAt are server-owned.
        const journalInput: JournalEntryInput = {
            id: jeRef.id,
            businessId: vendorId,
            entryDate,
            description: String(body?.description || 'Manual Journal Entry').slice(0, 500),
            sourceType: 'MANUAL',
            lines: Array.isArray(body?.lines) ? body.lines : [],
        };

        let validated;
        try {
            validated = validateJournalEntry(journalInput, currency);
        } catch (e) {
            if (e instanceof InvalidJournalError || e instanceof UnbalancedJournalError) {
                return NextResponse.json({ error: e.message }, { status: 400 });
            }
            throw e;
        }

        // Every line must reference an account in this business's chart.
        const accountsSnap = await vendorRef.collection('accounts').get();
        const knownCodes = new Set<string>(
            accountsSnap.empty
                ? STANDARD_CHART_OF_ACCOUNTS.map(a => a.code)
                : accountsSnap.docs.map(d => String(d.data().code ?? d.id))
        );
        const unknown = validated.validatedLines.map(l => l.accountId).filter(id => !knownCodes.has(id));
        if (unknown.length > 0) {
            return NextResponse.json(
                { error: `Unknown account(s): ${[...new Set(unknown)].join(', ')}` },
                { status: 400 }
            );
        }

        const stored = {
            id: jeRef.id,
            businessId: vendorId,
            entryNumber: `JE-${jeRef.id.slice(-8).toUpperCase()}`,
            entryDate,
            description: journalInput.description,
            sourceType: 'MANUAL',
            status: 'POSTED',
            isReversal: false,
            currency,
            // Minor units as integer strings: exact, and JSON/Firestore safe.
            totalAmount: validated.totalDebit.toString(),
            lines: validated.validatedLines.map(l => ({
                ...l,
                debit: l.debit.toString(),
                credit: l.credit.toString(),
            })),
            postedBy: vendorId,
            postedAt: new Date().toISOString(),
        };

        const outcome = await db.runTransaction(async (t) => {
            const existing = await t.get(jeRef);
            if (existing.exists) {
                const prior = existing.data()!;
                if (String(prior.totalAmount) !== stored.totalAmount) return { status: 409 as const };
                return { status: 200 as const, entry: prior };
            }
            t.create(jeRef, stored);
            return { status: 201 as const, entry: stored };
        });

        if (outcome.status === 409) {
            return NextResponse.json(
                { error: 'Idempotency key was already used for a different journal entry' },
                { status: 409 }
            );
        }
        return NextResponse.json(
            { success: true, journalEntry: serializeFirestoreData(outcome.entry) },
            { status: outcome.status }
        );
    } catch (error) {
        console.error('Post journal error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
