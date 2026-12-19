import { currencyDecimals, minorToDecimalString, parseDecimalToMinor, InvalidAmountError } from '../accounting/money';
import { TransactionInputError, normalizeIdempotencyKey } from '../ledger/legacy-transaction-input';

/**
 * Shop expenses (rent, salary, electricity, …): money that leaves the shop
 * without a customer or supplier on the other side. Stored per business in
 * vendors/{id}/expenses; deleting one only marks it deleted, so the record
 * (and any backup made before) stays consistent.
 */

export const EXPENSE_CATEGORIES = [
    'RENT', 'SALARY', 'UTILITIES', 'TRANSPORT', 'SUPPLIES', 'FOOD', 'MAINTENANCE', 'OTHER',
] as const;
export type ExpenseCategory = typeof EXPENSE_CATEGORIES[number];

export const EXPENSE_CATEGORY_LABELS: Record<ExpenseCategory, string> = {
    RENT: 'Rent',
    SALARY: 'Salary & wages',
    UTILITIES: 'Electricity, water, internet',
    TRANSPORT: 'Transport & delivery',
    SUPPLIES: 'Shop supplies',
    FOOD: 'Tea & food',
    MAINTENANCE: 'Repairs & maintenance',
    OTHER: 'Other',
};

export const PAYMENT_MODES = ['CASH', 'UPI', 'BANK', 'CARD'] as const;
export type PaymentMode = typeof PAYMENT_MODES[number];

const MAX_MAJOR = 100_000_000n; // 10 crore in one expense is surely a typo
const MAX_NOTE = 200;

export interface ValidatedExpense {
    category: ExpenseCategory;
    amountMinor: bigint;
    amount: number;
    /** YYYY-MM-DD, the day the money was spent (shop's local date). */
    date: string;
    paymentMode: PaymentMode;
    note: string | null;
    idempotencyKey: string | null;
}

export function validateExpenseInput(
    body: unknown,
    /** today: the shop's local date, YYYY-MM-DD; expenses can't be dated after it. */
    opts: { currency: string; today: string; idempotencyHeader?: string | null },
): ValidatedExpense {
    if (!body || typeof body !== 'object') throw new TransactionInputError('Request body must be a JSON object.');
    const b = body as Record<string, unknown>;

    const category = String(b.category ?? '').trim().toUpperCase();
    if (!(EXPENSE_CATEGORIES as readonly string[]).includes(category)) {
        throw new TransactionInputError(`category must be one of ${EXPENSE_CATEGORIES.join(', ')}`);
    }

    const decimals = currencyDecimals(opts.currency);
    if (typeof b.amount !== 'string' && typeof b.amount !== 'number') {
        throw new TransactionInputError('amount is required.');
    }
    let amountMinor: bigint;
    try {
        amountMinor = parseDecimalToMinor(b.amount, decimals, 'reject');
    } catch (e) {
        if (e instanceof InvalidAmountError) throw new TransactionInputError(e.message);
        throw e;
    }
    if (amountMinor <= 0n) throw new TransactionInputError('amount must be greater than zero.');
    if (amountMinor > MAX_MAJOR * 10n ** BigInt(decimals)) {
        throw new TransactionInputError('amount is too large for one expense.');
    }

    const today = opts.today;
    let date = today;
    if (b.date !== undefined && b.date !== null && b.date !== '') {
        if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(b.date) || isNaN(Date.parse(b.date))) {
            throw new TransactionInputError('date must be YYYY-MM-DD.');
        }
        if (b.date > today) throw new TransactionInputError('date cannot be in the future.');
        date = b.date;
    }

    const mode = String(b.paymentMode ?? 'CASH').trim().toUpperCase();
    if (!(PAYMENT_MODES as readonly string[]).includes(mode)) {
        throw new TransactionInputError(`paymentMode must be one of ${PAYMENT_MODES.join(', ')}`);
    }

    const note = b.note == null ? null : String(b.note).trim().slice(0, MAX_NOTE) || null;

    const idempotencyKey = normalizeIdempotencyKey(opts.idempotencyHeader ?? b.idempotencyKey);

    return {
        category: category as ExpenseCategory,
        amountMinor,
        amount: Number(minorToDecimalString(amountMinor, decimals)),
        date,
        paymentMode: mode as PaymentMode,
        note,
        idempotencyKey,
    };
}

export interface StoredExpense {
    id: string;
    category: string;
    amountMinor: string;
    date: string;
    deletedAt?: unknown;
}

export interface ExpenseSummary {
    totalMinor: string;
    count: number;
    byCategory: { category: ExpenseCategory; label: string; totalMinor: string; count: number }[];
}

/** Totals for live (not deleted) expenses, biggest category first. */
export function summarizeExpenses(expenses: StoredExpense[]): ExpenseSummary {
    let total = 0n;
    let count = 0;
    const by = new Map<ExpenseCategory, { total: bigint; count: number }>();
    for (const e of expenses) {
        if (e.deletedAt) continue;
        let minor: bigint;
        try { minor = BigInt(e.amountMinor); } catch { continue; }
        const cat = (EXPENSE_CATEGORIES as readonly string[]).includes(e.category) ? e.category as ExpenseCategory : 'OTHER';
        total += minor;
        count++;
        const c = by.get(cat) ?? { total: 0n, count: 0 };
        c.total += minor;
        c.count++;
        by.set(cat, c);
    }
    return {
        totalMinor: total.toString(),
        count,
        byCategory: [...by.entries()]
            .sort((a, b) => (a[1].total === b[1].total ? 0 : a[1].total > b[1].total ? -1 : 1))
            .map(([category, v]) => ({ category, label: EXPENSE_CATEGORY_LABELS[category], totalMinor: v.total.toString(), count: v.count })),
    };
}

/** "YYYY-MM-DD" range check for query params; both ends inclusive. */
export function parseRange(from: string | null, to: string | null, today: string): { from: string; to: string } {
    const ok = (s: string | null) => !!s && /^\d{4}-\d{2}-\d{2}$/.test(s) && !isNaN(Date.parse(s));
    const end = ok(to) ? to! : today;
    const start = ok(from) ? from! : `${end.slice(0, 7)}-01`;
    if (start > end) throw new TransactionInputError('from must be on or before to.');
    return { from: start, to: end };
}
