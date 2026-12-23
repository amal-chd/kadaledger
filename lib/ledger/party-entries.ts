import { moveBalance } from './balances';
import { validCollectionDate } from '../collections/overview';
import { businessDate } from './posting-rules';
import type { Firestore, DocumentReference, Transaction } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';
import { currencyDecimals, minorToDecimalString, parseDecimalToMinor } from '../accounting/money';
import { validateLegacyTransactionInput, TransactionInputError } from './legacy-transaction-input';
import { buildKhataOutboxEvent, customerRequiresOutbox } from './outbox';

/**
 * Shared rules for party ledgers: customers (money owed TO the business) and
 * suppliers (money the business OWES). Both are append-only: a mistake is
 * corrected by a reversal entry that stays visible next to the original.
 */

export type PartyKind = 'customer' | 'supplier';
export type SupplierEntryType = 'PURCHASE' | 'PAYMENT';

export { TransactionInputError };

/** YYYY-MM-DD or null; anything else is rejected. */
export function parseDueDate(v: unknown): string | null {
    if (v === null || v === '' || v === undefined) return null;
    if (!validCollectionDate(v)) {
        throw new TransactionInputError('dueDate must be YYYY-MM-DD');
    }
    return v;
}

/** Credit limit as a non-negative major-unit number with currency precision, or null. */
export function parseCreditLimit(v: unknown, currency: string): number | null {
    if (v === null || v === '' || v === undefined || v === 0) return null;
    let minor: bigint;
    try {
        minor = parseDecimalToMinor(typeof v === 'number' ? v : String(v), currencyDecimals(currency), 'reject');
    } catch {
        throw new TransactionInputError('creditLimit must be an amount like 5000 (no commas)');
    }
    if (minor < 0n) throw new TransactionInputError('creditLimit cannot be negative');
    return minor === 0n ? null : Number(minorToDecimalString(minor, currencyDecimals(currency)));
}

/** UPI VPA like name@bank. Returns null to clear. */
export function parseUpiId(v: unknown): string | null {
    if (v === null || v === '' || v === undefined) return null;
    const s = String(v).trim();
    if (!/^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/.test(s)) {
        throw new TransactionInputError('Enter a UPI ID like yourname@bank');
    }
    return s;
}

/**
 * Supplier entry validation. PURCHASE = bought on credit (you owe more);
 * PAYMENT = you paid the supplier (you owe less). Reuses the customer
 * validator's strict amount/date/idempotency rules.
 */
export function validateSupplierEntryInput(body: unknown, opts: { currency: string; idempotencyHeader?: string | null; now?: Date }) {
    const b = (body ?? {}) as Record<string, unknown>;
    const type = String(b.type ?? '').trim().toUpperCase();
    if (type !== 'PURCHASE' && type !== 'PAYMENT') {
        throw new TransactionInputError('type must be PURCHASE or PAYMENT');
    }
    const v = validateLegacyTransactionInput(
        { ...b, customerId: b.supplierId, type: type === 'PURCHASE' ? 'CREDIT' : 'PAYMENT' },
        opts
    );
    return { ...v, supplierId: v.customerId, type: type as SupplierEntryType, payableChange: v.balanceChange };
}

interface ReverseArgs {
    db: Firestore;
    vendorRef: DocumentReference;
    kind: PartyKind;
    partyId: string;
    entryId: string;
    reason?: string | null;
    currency: string;
    timeZone?: string;
    now?: Date;
}

export type ReverseOutcome =
    | { status: 201 | 200; entry: Record<string, unknown> }
    | { status: 404 | 409; error: string };

/**
 * Reverses one entry: writes the opposite entry (same amount), links the two
 * (`reversalOf` / `reversedBy`), and moves the balance back — in one Firestore
 * transaction. Idempotent: the reversal id is derived from the original, so
 * repeating the request returns the same reversal.
 *
 * For a ledger-tracked customer the reversal also emits a Khata outbox event
 * with the opposite direction, so the Postgres ledger is corrected the same
 * way (by a new entry, never an edit).
 */
export async function reversePartyEntry(a: ReverseArgs): Promise<ReverseOutcome> {
    const now = a.now ?? new Date();
    const isCustomer = a.kind === 'customer';
    const partyRef = a.vendorRef.collection(isCustomer ? 'customers' : 'suppliers').doc(a.partyId);
    const entries = partyRef.collection(isCustomer ? 'transactions' : 'entries');
    const origRef = entries.doc(a.entryId);
    const revId = `rev_${a.entryId}`.slice(0, 150);
    const revRef = entries.doc(revId);
    const vendorCopyOrig = isCustomer ? a.vendorRef.collection('transactions').doc(a.entryId) : null;
    const vendorCopyRev = isCustomer ? a.vendorRef.collection('transactions').doc(revId) : null;
    const reason = a.reason ? String(a.reason).trim().slice(0, 200) : '';

    return a.db.runTransaction(async (t: Transaction): Promise<ReverseOutcome> => {
        const [party, orig, existingRev, vendorOrig] = await Promise.all([
            t.get(partyRef), t.get(origRef), t.get(revRef), vendorCopyOrig ? t.get(vendorCopyOrig) : Promise.resolve(null),
        ]);
        if (!party.exists || party.get('archived')) return { status: 404, error: `${isCustomer ? 'Customer' : 'Supplier'} not found` };
        if (existingRev.exists) {
            return existingRev.get('reversalOf') === a.entryId && orig.get('reversedBy') === revId
                ? { status: 200, entry: existingRev.data()! }
                : { status: 409, error: 'A different entry already uses this reversal ID' };
        }
        if (!orig.exists) return { status: 404, error: 'Entry not found' };
        const o = orig.data()!;
        if (o.reversalOf) return { status: 409, error: 'This entry is itself a reversal and cannot be reversed' };
        if (o.reversedBy) return { status: 409, error: 'This entry has already been reversed' };
        if (o.source === 'INVOICE') return { status: 409, error: 'Invoices are corrected with a credit note, not by undoing the entry' };

        if (!(isCustomer ? ['CREDIT', 'PAYMENT', 'DEBIT'] : ['PURCHASE', 'PAYMENT']).includes(o.type)) {
            return { status: 409, error: 'This entry type cannot be reversed' };
        }
        if (isCustomer && (!vendorOrig?.exists || vendorOrig.get('customerId') !== a.partyId ||
            ['amount', 'amountMinor', 'type', 'reversedBy', 'reversalOf'].some(k => vendorOrig.get(k) !== o[k]))) {
            return { status: 409, error: 'The transaction copies do not match' };
        }
        const decimals = currencyDecimals(a.currency);
        let amountMinor: bigint;
        try {
            amountMinor = typeof o.amountMinor === 'string' && /^\d+$/.test(o.amountMinor)
                ? BigInt(o.amountMinor)
                : parseDecimalToMinor(Number(o.amount ?? 0), decimals, 'half-even');
        } catch {
            return { status: 409, error: 'The original amount could not be read; contact support' };
        }
        if (amountMinor <= 0n) return { status: 409, error: 'The original entry has no positive amount to reverse' };
        const amount = Number(minorToDecimalString(amountMinor, decimals));
        if (o.amount != null && Number(o.amount) !== amount) {
            return { status: 409, error: 'Reconcile the original amount before reversing' };
        }

        const flipped = isCustomer
            ? (o.type === 'CREDIT' ? 'PAYMENT' : 'CREDIT')
            : (o.type === 'PURCHASE' ? 'PAYMENT' : 'PURCHASE');
        // Customer: CREDIT raised the balance, so its reversal lowers it.
        // Supplier: PURCHASE raised the payable, so its reversal lowers it.
        const raisesBalance = isCustomer ? flipped === 'CREDIT' : flipped === 'PURCHASE';
        const change = raisesBalance ? amount : -amount;
        const balance = moveBalance(party.data()!, a.currency, raisesBalance ? amountMinor : -amountMinor, !isCustomer);
        // A purchase created by a bill has a matching journal. Reverse both or neither.
        if (!isCustomer && o.billId) {
            const billRef = a.vendorRef.collection('supplier_bills').doc(o.billId);
            const bill = await t.get(billRef);
            if (!bill.exists || bill.get('supplierId') !== a.partyId || bill.get('status') !== 'PENDING' ||
                !bill.get('journalEntryId') || Number(bill.get('paidAmount')) !== 0 || bill.get('totalAmount') !== amount) {
                return { status: 409, error: 'This supplier bill needs reconciliation before it can be reversed' };
            }
            const journals = a.vendorRef.collection('journal_entries');
            const original = await t.get(journals.doc(bill.get('journalEntryId')));
            const lines = original.get('lines');
            if (!original.exists || original.get('status') !== 'POSTED' || !Array.isArray(lines) || lines.length < 2 ||
                original.get('totalAmount') !== amountMinor.toString()) {
                return { status: 409, error: 'The bill journal is missing or inconsistent' };
            }
            const opposite = journals.doc('rev_' + original.id);
            t.create(opposite, {
                ...original.data(), id: opposite.id, entryNumber: 'REV-' + original.get('entryNumber'),
                reversalOf: original.id, entryDate: businessDate(now, a.timeZone || 'Asia/Kolkata'),
                lines: lines.map(line => ({ ...line, debit: line.credit, credit: line.debit })), postedAt: now,
            });
            t.update(billRef, { status: 'CANCELLED', cancelledAt: now, reversalJournalId: opposite.id });
        }
        const label = String(o.description || (isCustomer ? (o.type === 'CREDIT' ? 'Credit given' : 'Payment received') : (o.type === 'PURCHASE' ? 'Purchase' : 'Payment made')));

        const rev: Record<string, unknown> = {
            id: revId,
            vendorId: a.vendorRef.id,
            [isCustomer ? 'customerId' : 'supplierId']: a.partyId,
            type: flipped,
            amount,
            amountMinor: amountMinor.toString(),
            description: `Reversal of “${label}”${reason ? ` — ${reason}` : ''}`.slice(0, 500),
            reversalOf: a.entryId,
            date: now,
            createdAt: now,
            recordedAt: now,
            ...(isCustomer ? { customer: { id: a.partyId, name: party.get('name') ?? null, phoneNumber: party.get('phoneNumber') ?? null } } : {}),
        };

        t.create(revRef, rev);
        t.update(origRef, { reversedBy: revId, reversedAt: now });
        if (isCustomer) {
            t.create(vendorCopyRev!, rev);
            if (vendorOrig?.exists) t.update(vendorCopyOrig!, { reversedBy: revId, reversedAt: now });
            t.update(partyRef, { ...balance, updatedAt: now });
            t.update(a.vendorRef, { totalPending: FieldValue.increment(change) });
            if (customerRequiresOutbox(party.data())) {
                t.create(a.vendorRef.collection('ledger_outbox').doc(revId), buildKhataOutboxEvent({
                    businessId: a.vendorRef.id,
                    transactionId: revId,
                    customerId: a.partyId,
                    type: flipped as 'CREDIT' | 'PAYMENT',
                    amountMinor,
                    currency: a.currency,
                    date: now, timeZone: a.timeZone,
                }));
            }
        } else {
            t.update(partyRef, { ...balance, updatedAt: now });
            t.update(a.vendorRef, { totalPayable: FieldValue.increment(change) });
        }
        return { status: 201, entry: rev };
    });
}
