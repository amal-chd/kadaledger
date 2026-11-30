import { SYSTEM_ACCOUNT_CODES } from '../accounting/chart-of-accounts';

/**
 * Posting rules (ADR-001). Pure functions: business event in, one balanced
 * journal request out. The ledger service validates and persists; the
 * database enforces the invariants again.
 *
 * Amounts are bigint minor units. Every request carries a deterministic
 * idempotency key derived from the source record, so the same business event
 * can never be posted twice no matter how often it is relayed.
 */

export type PartyType = 'CUSTOMER' | 'SUPPLIER';
export type SourceType =
    | 'KHATA_CREDIT' | 'KHATA_PAYMENT' | 'OPENING_BALANCE' | 'MANUAL'
    | 'INVOICE' | 'BILL' | 'PAYMENT' | 'REVERSAL';

export interface PostingLine {
    accountCode: string;
    debit: bigint;
    credit: bigint;
    partyType?: PartyType;
    partyId?: string;
    description?: string;
}

export interface PostingRequest {
    businessId: string;
    entryDate: string; // YYYY-MM-DD in the business's timezone
    currency: string;
    description: string;
    sourceType: SourceType;
    sourceId?: string;
    idempotencyKey: string;
    reversalOf?: string;
    lines: PostingLine[];
}

export class PostingRuleError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'PostingRuleError';
    }
}

const A = SYSTEM_ACCOUNT_CODES;

function requirePositive(amount: bigint, what: string) {
    if (typeof amount !== 'bigint' || amount <= 0n) {
        throw new PostingRuleError(`${what} must be a positive minor-unit amount`);
    }
}

function requireDate(d: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || isNaN(Date.parse(d))) {
        throw new PostingRuleError(`entryDate must be YYYY-MM-DD, got "${d}"`);
    }
}

/**
 * Calendar date of an instant in a timezone (default Asia/Kolkata, the
 * legacy app's market). Ledger dates must not be taken from UTC: a 00:30 IST
 * sale belongs to that IST day.
 */
export function businessDate(instant: Date, timeZone = 'Asia/Kolkata'): string {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(instant);
    const get = (t: string) => parts.find(p => p.type === t)!.value;
    return `${get('year')}-${get('month')}-${get('day')}`;
}

export interface KhataEvent {
    businessId: string;
    transactionId: string; // legacy Firestore transaction id
    customerId: string;
    type: 'CREDIT' | 'PAYMENT';
    amountMinor: bigint;
    currency: string;
    entryDate: string;
    description?: string | null;
    /** Where a payment was received. Defaults to Cash on Hand. */
    receivedIntoAccount?: string;
}

/**
 * Khata CREDIT (goods/services given on credit):  Dr AR[customer] / Cr Sales
 * Khata PAYMENT (customer pays):                  Dr Cash|Bank   / Cr AR[customer]
 */
export function khataEntry(ev: KhataEvent): PostingRequest {
    requirePositive(ev.amountMinor, 'Khata amount');
    requireDate(ev.entryDate);
    if (!ev.customerId) throw new PostingRuleError('customerId is required');

    const party = { partyType: 'CUSTOMER' as const, partyId: ev.customerId };
    const memo = ev.description?.slice(0, 500) || undefined;

    const lines: PostingLine[] = ev.type === 'CREDIT'
        ? [
            { accountCode: A.ACCOUNTS_RECEIVABLE, debit: ev.amountMinor, credit: 0n, ...party, description: memo },
            { accountCode: A.SALES_REVENUE, debit: 0n, credit: ev.amountMinor, description: memo },
        ]
        : [
            { accountCode: ev.receivedIntoAccount || A.CASH_ON_HAND, debit: ev.amountMinor, credit: 0n, description: memo },
            { accountCode: A.ACCOUNTS_RECEIVABLE, debit: 0n, credit: ev.amountMinor, ...party, description: memo },
        ];

    return {
        businessId: ev.businessId,
        entryDate: ev.entryDate,
        currency: ev.currency,
        description: ev.type === 'CREDIT' ? 'Credit given to customer' : 'Payment received from customer',
        sourceType: ev.type === 'CREDIT' ? 'KHATA_CREDIT' : 'KHATA_PAYMENT',
        sourceId: ev.transactionId,
        idempotencyKey: `khata:${ev.transactionId}`,
        lines,
    };
}

/**
 * Cutover opening balance for one customer (ADR-001):
 *   owes us   (balance > 0): Dr AR[customer] / Cr Opening Balance Equity
 *   advance   (balance < 0): Dr Opening Balance Equity / Cr AR[customer]
 *   zero: no entry (returns null).
 */
export function customerOpeningBalanceEntry(args: {
    businessId: string;
    customerId: string;
    balanceMinor: bigint;
    currency: string;
    cutoverDate: string;
}): PostingRequest | null {
    requireDate(args.cutoverDate);
    if (args.balanceMinor === 0n) return null;
    const amt = args.balanceMinor < 0n ? -args.balanceMinor : args.balanceMinor;
    const ar: PostingLine = {
        accountCode: A.ACCOUNTS_RECEIVABLE, debit: 0n, credit: 0n,
        partyType: 'CUSTOMER', partyId: args.customerId,
    };
    const obe: PostingLine = { accountCode: A.OPENING_BALANCE_EQUITY, debit: 0n, credit: 0n };
    const lines = args.balanceMinor > 0n
        ? [{ ...ar, debit: amt }, { ...obe, credit: amt }]
        : [{ ...obe, debit: amt }, { ...ar, credit: amt }];
    return {
        businessId: args.businessId,
        entryDate: args.cutoverDate,
        currency: args.currency,
        description: args.balanceMinor > 0n
            ? 'Opening balance: amount owed by customer at cutover'
            : 'Opening balance: customer advance at cutover',
        sourceType: 'OPENING_BALANCE',
        sourceId: args.customerId,
        idempotencyKey: `opening:customer:${args.customerId}`,
        lines,
    };
}

/** Mirror image of a posted entry. One reversal per entry (DB-enforced). */
export function reversalEntry(original: {
    id: string;
    businessId: string;
    currency: string;
    entryNumber: string | number | bigint;
    lines: PostingLine[];
}, reason: string, entryDate: string): PostingRequest {
    requireDate(entryDate);
    if (!reason || !reason.trim()) throw new PostingRuleError('A reversal needs a reason');
    return {
        businessId: original.businessId,
        entryDate,
        currency: original.currency,
        description: `Reversal of entry #${original.entryNumber}: ${reason.trim()}`.slice(0, 500),
        sourceType: 'REVERSAL',
        sourceId: original.id,
        reversalOf: original.id,
        idempotencyKey: `reversal:${original.id}`,
        lines: original.lines.map(l => ({ ...l, debit: l.credit, credit: l.debit })),
    };
}
