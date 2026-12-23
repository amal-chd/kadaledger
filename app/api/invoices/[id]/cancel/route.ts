import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { moveBalance } from '@/lib/ledger/balances';
import { Money } from '@/lib/accounting/money';
import { businessDate } from '@/lib/ledger/posting-rules';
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
        if (!id || id.includes('/')) return badJson();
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
            if (Number(d.paidAmount) !== 0 || d.balanceDue !== d.totalAmount || !Array.isArray(d.lines) ||
                typeof d.customerId !== 'string' || !d.customerId || d.customerId.includes('/')) {
                return { status: 409 as const, error: 'Reconcile payments and invoice details before cancelling' };
            }
            const customerRef = vendorRef.collection('customers').doc(d.customerId);
            const histRef = customerRef.collection('transactions').doc(id);
            const revId = `rev_${id}`;
            const journalRef = d.ledger === 'OUTBOX'
                ? vendorRef.collection('ledger_outbox').doc(`invoice_${id}`)
                : vendorRef.collection('journal_entries').doc(`je_${id}`);
            // Only reverse actual SALE movements. A linked service or untracked item
            // has an itemId too, but its invoice never reduced stock.
            const linked = (d.lines as { itemId?: string; qtyMilli: number }[]).map((l, i) => ({ l, i })).filter(({ l }) => l.itemId);
            const sales = await Promise.all(linked.map(({ i }) => t.get(vendorRef.collection('stock_movements').doc(`${id}_L${i}`))));
            const stocked = linked.filter((_, i) => sales[i].exists);
            if (linked.some(({ l }, i) => sales[i].exists && (sales[i].get('invoiceId') !== id ||
                sales[i].get('type') !== 'SALE' || sales[i].get('itemId') !== l.itemId || sales[i].get('qtyMilli') !== -l.qtyMilli))) {
                return { status: 409 as const, error: 'Reconcile the sale movements before cancelling this invoice' };
            }
            if (d.stockLineIndexes !== undefined && (!Array.isArray(d.stockLineIndexes) ||
                d.stockLineIndexes.length !== stocked.length || stocked.some(({ i }, n) => i !== d.stockLineIndexes[n]))) {
                return { status: 409 as const, error: 'Reconcile missing or unexpected stock movements before cancelling' };
            }
            const itemRefs = [...new Set(stocked.map(({ l }) => l.itemId as string))].map((x) => vendorRef.collection('items').doc(x));
            const vendorHistRef = vendorRef.collection('transactions').doc(id);
            const [customer, hist, vendorHist, journal, ...items] = await Promise.all([
                t.get(customerRef), t.get(histRef), t.get(vendorHistRef), t.get(journalRef), ...itemRefs.map((r) => t.get(r)),
            ]);
            if (!customer.exists) return { status: 409 as const, error: 'The customer for this invoice no longer exists' };
            if (hist.exists && hist.get('reversedBy')) return { status: 409 as const, error: 'This invoice was already reversed' };

            const now = new Date();
            if (!journal.exists || !journal.get('lines')?.length ||
                (d.ledger !== 'OUTBOX' && (journal.get('totalAmount') !== d.totalAmountMinor || journal.get('status') !== 'POSTED')) || !hist.exists || !vendorHist.exists ||
                vendorHist.get('customerId') !== d.customerId || items.some(item => !item.exists) ||
                d.currency !== ctx.currency || hist.get('amountMinor') !== d.totalAmountMinor ||
                vendorHist.get('amountMinor') !== d.totalAmountMinor) {
                return { status: 409 as const, error: 'Reconcile the invoice, stock and journal before cancelling' };
            }
            const entryDate = businessDate(now, ctx.vendor.get('timezone') || ctx.vendor.get('timeZone') || 'Asia/Kolkata');
            const amount = new Money(d.totalAmountMinor, d.currency).toMajor();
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
            t.update(customerRef, { ...moveBalance(customer.data()!, d.currency, -BigInt(d.totalAmountMinor)), updatedAt: now });
            t.update(vendorRef, { totalPending: FieldValue.increment(-amount) });

            // Stock comes back.
            const stockNow = new Map(items.filter((x) => x.exists).map((x) => [x.id, BigInt(x.get('stockMilli') ?? 0)]));
            for (const { l, i } of stocked) {
                if (!l.itemId || !stockNow.has(l.itemId) || !l.qtyMilli) continue;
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
                        businessId: ctx.vendorId, entryDate, currency: d.currency,
                        description: `Cancelled invoice ${d.invoiceNumber}`, sourceType: 'INVOICE', sourceId: `${id}_cancel`,
                        idempotencyKey: `invoice-cancel:${id}`,
                        lines: lines.map((l) => ({ accountCode: l.accountCode, debit: BigInt(l.credit), credit: BigInt(l.debit), ...(l.partyType ? { partyType: l.partyType, partyId: l.partyId } : {}) })),
                    }, d.customerId, now));
                } else {
                    t.create(vendorRef.collection('journal_entries').doc(`je_${id}_cancel`), {
                        ...journal.data(), id: `je_${id}_cancel`, entryNumber: `JE-CN-${d.invoiceNumber}`,
                        description: `Cancelled invoice ${d.invoiceNumber}`, sourceType: 'INVOICE_CANCEL', reversalOf: `je_${id}`,
                        entryDate,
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
