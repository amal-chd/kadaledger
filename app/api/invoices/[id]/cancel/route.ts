import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { badJson, readJson, serverError, vendorContext } from '@/lib/inventory/http';
import { buildJournalOutboxEvent } from '@/lib/ledger/outbox';

export const dynamic = 'force-dynamic';

/**
 * Cancel an invoice. Nothing is deleted: in one transaction the invoice is
 * marked CANCELLED (its number stays used, as GST requires), an opposite
 * entry is added to the customer's history, the balance goes back down,
 * stock returns (SALE_RETURN movements), and the journal is reversed —
 * a swapped legacy journal, or for ledger-tracked customers an opposite
 * JOURNAL outbox event. Repeating the request returns the same result.
 *
 * GST: cancel only before the month's GSTR-1 is filed; after that a credit
 * note is the correct document.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const { id } = await params;
        const body = await readJson(req);
        if (!body) return badJson();
        const reason = String(body.reason ?? '').trim().slice(0, 200);
        if (!reason) return NextResponse.json({ error: 'Give a reason for cancelling', field: 'reason' }, { status: 400 });

        const { db, vendorRef } = ctx;
        const invRef = vendorRef.collection('invoices').doc(id);
        const result = await db.runTransaction(async (t) => {
            const inv = await t.get(invRef);
            if (!inv.exists) return { status: 404 as const, error: 'Invoice not found' };
            const d = inv.data()!;
            if (d.status === 'CANCELLED') return { status: 200 as const, invoice: d };
            const customerRef = vendorRef.collection('customers').doc(d.customerId);
            const histRef = customerRef.collection('transactions').doc(id);
            const revId = `rev_${id}`;
            const journalRef = d.ledger === 'OUTBOX'
                ? vendorRef.collection('ledger_outbox').doc(`invoice_${id}`)
                : vendorRef.collection('journal_entries').doc(`je_${id}`);
            const stocked = (d.lines as any[]).map((l, i) => ({ l, i })).filter(({ l }) => l.itemId);
            const itemRefs = [...new Set(stocked.map(({ l }) => l.itemId as string))].map((x) => vendorRef.collection('items').doc(x));
            const vendorHistRef = vendorRef.collection('transactions').doc(id);
            const [customer, hist, vendorHist, journal, ...items] = await Promise.all([
                t.get(customerRef), t.get(histRef), t.get(vendorHistRef), t.get(journalRef), ...itemRefs.map((r) => t.get(r)),
            ]);
            if (!customer.exists) return { status: 409 as const, error: 'The customer for this invoice no longer exists' };
            if (hist.exists && hist.get('reversedBy')) return { status: 409 as const, error: 'This invoice was already reversed' };

            const now = new Date();
            const amount = Number(d.totalAmount);
            const rev = {
                id: revId, vendorId: ctx.vendorId, customerId: d.customerId, type: 'PAYMENT', amount,
                amountMinor: d.totalAmountMinor, description: `Cancelled invoice ${d.invoiceNumber} — ${reason}`.slice(0, 500),
                source: 'INVOICE_CANCEL', invoiceId: id, reversalOf: id, date: now, createdAt: now, recordedAt: now,
                customer: { id: d.customerId, name: customer.get('name') ?? null, phoneNumber: customer.get('phoneNumber') ?? null },
            };
            t.create(customerRef.collection('transactions').doc(revId), rev);
            t.create(vendorRef.collection('transactions').doc(revId), rev);
            if (hist.exists) t.update(histRef, { reversedBy: revId, reversedAt: now });
            if (vendorHist.exists) t.update(vendorHistRef, { reversedBy: revId, reversedAt: now });
            t.update(customerRef, { balance: FieldValue.increment(-amount), updatedAt: now });
            t.update(vendorRef, { totalPending: FieldValue.increment(-amount) });

            // Stock comes back.
            const stockNow = new Map(items.filter((x) => x.exists).map((x) => [x.id, BigInt(x.get('stockMilli') ?? 0)]));
            for (const { l, i } of stocked) {
                if (!stockNow.has(l.itemId) || !l.qtyMilli) continue;
                const bal = stockNow.get(l.itemId)! + BigInt(l.qtyMilli);
                stockNow.set(l.itemId, bal);
                const mvId = `${id}_L${i}_ret`;
                t.create(vendorRef.collection('stock_movements').doc(mvId), {
                    id: mvId, itemId: l.itemId, type: 'SALE_RETURN', qtyMilli: Number(l.qtyMilli), balanceMilli: Number(bal),
                    invoiceId: id, note: `Cancelled invoice ${d.invoiceNumber}`, date: now, createdAt: now,
                });
            }
            for (const [itemId, bal] of stockNow) t.update(vendorRef.collection('items').doc(itemId), { stockMilli: Number(bal), updatedAt: now });

            // Reverse the journal (swap debits and credits).
            if (journal.exists) {
                const lines = (journal.get('lines') as any[]) ?? [];
                if (d.ledger === 'OUTBOX') {
                    t.create(vendorRef.collection('ledger_outbox').doc(`invoice_cancel_${id}`), buildJournalOutboxEvent({
                        businessId: ctx.vendorId, entryDate: now.toISOString().slice(0, 10), currency: d.currency,
                        description: `Cancelled invoice ${d.invoiceNumber}`, sourceType: 'INVOICE', sourceId: `${id}_cancel`,
                        idempotencyKey: `invoice-cancel:${id}`,
                        lines: lines.map((l) => ({ accountCode: l.accountCode, debit: BigInt(l.credit), credit: BigInt(l.debit), ...(l.partyType ? { partyType: l.partyType, partyId: l.partyId } : {}) })),
                    }, d.customerId, now));
                } else {
                    t.create(vendorRef.collection('journal_entries').doc(`je_${id}_cancel`), {
                        ...journal.data(), id: `je_${id}_cancel`, entryNumber: `JE-CN-${d.invoiceNumber}`,
                        description: `Cancelled invoice ${d.invoiceNumber}`, sourceType: 'INVOICE_CANCEL', reversalOf: `je_${id}`,
                        entryDate: now.toISOString().slice(0, 10),
                        lines: lines.map((l) => ({ ...l, debit: l.credit, credit: l.debit })), postedAt: now,
                    });
                }
            }
            const updated = { ...d, status: 'CANCELLED', balanceDue: 0, cancelledAt: now, cancelReason: reason, updatedAt: now };
            t.update(invRef, { status: 'CANCELLED', balanceDue: 0, cancelledAt: now, cancelReason: reason, updatedAt: now });
            return { status: 201 as const, invoice: updated };
        });
        if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json(serializeFirestoreData(result.invoice), { status: result.status });
    } catch (e) {
        return serverError('Cancel invoice', e);
    }
}
