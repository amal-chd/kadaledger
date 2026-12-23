import { moveBalance, sameEntry } from '@/lib/ledger/balances';
import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { validateSupplierEntryInput, TransactionInputError } from '@/lib/ledger/party-entries';

export const dynamic = 'force-dynamic';

/**
 * Supplier khata entry: PURCHASE (bought on credit — you owe more) or
 * PAYMENT (you paid — you owe less). Idempotent with Idempotency-Key, atomic
 * with the supplier's payable and the business's totalPayable.
 *
 * Note: supplier entries are not yet posted to the Postgres ledger (the
 * cutover migrates receivables only); see docs/22 L-08.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id: supplierId } = await params;
        let body: any;
        try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const vendor = await vendorRef.get();
        if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const currency = String(vendor.get('currency') || 'INR').toUpperCase();
        let input;
        try {
            input = validateSupplierEntryInput({ ...body, supplierId }, {
                currency,
                idempotencyHeader: req.headers.get('idempotency-key'),
            });
        } catch (e) {
            if (e instanceof TransactionInputError) return NextResponse.json({ error: e.message }, { status: 400 });
            throw e;
        }

        const supplierRef = vendorRef.collection('suppliers').doc(supplierId);
        const entryRef = input.idempotencyKey ? supplierRef.collection('entries').doc(input.idempotencyKey) : supplierRef.collection('entries').doc();
        const result = await db.runTransaction(async (t) => {
            const [s, existing] = await Promise.all([t.get(supplierRef), input.idempotencyKey ? t.get(entryRef) : Promise.resolve(null)]);
            if (!s.exists || s.get('archived')) return { status: 404 as const };
            if (existing?.exists) {
                const p = existing.data()!;
                return sameEntry(p, input, currency, body?.date)
                    ? { status: 200 as const, entry: p }
                    : { status: 409 as const };
            }
            const now = new Date();
            const entry = {
                id: entryRef.id,
                vendorId: user.sub,
                supplierId,
                type: input.type,
                amount: input.amountNumber,
                amountMinor: input.amountMinor.toString(),
                description: input.description,
                date: input.date,
                createdAt: input.date,
                recordedAt: now,
            };
            t.create(entryRef, entry);
            t.update(supplierRef, { ...moveBalance(s.data()!, currency, input.type === 'PURCHASE' ? input.amountMinor : -input.amountMinor, true), updatedAt: now });
            t.update(vendorRef, { totalPayable: FieldValue.increment(input.payableChange) });
            return { status: 201 as const, entry };
        });
        if (result.status === 404) return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
        if (result.status === 409) return NextResponse.json({ error: 'Idempotency key was already used for a different entry' }, { status: 409 });
        return NextResponse.json(serializeFirestoreData(result.entry), { status: result.status });
    } catch (error) {
        console.error('Supplier entry error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
