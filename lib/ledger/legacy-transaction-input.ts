import { validCollectionDate } from '../collections/overview';
import { currencyDecimals, minorToDecimalString, parseDecimalToMinor, InvalidAmountError } from '../accounting/money';

/**
 * Validation for POST /api/transactions — the live customer-credit (Khata)
 * write path that the existing web and mobile clients use.
 *
 * The stored document shape is intentionally unchanged (amount is still a JS
 * number in major units) so existing clients and data keep working. What
 * changes is that malformed input can no longer reach the ledger:
 *   - `type` must be CREDIT or PAYMENT (previously any other string was
 *     silently treated as a payment);
 *   - amount must be a positive decimal with at most the currency's
 *     precision (previously negatives and "1,000" -> NaN/1 slipped through);
 *   - an optional idempotency key makes client retries safe.
 */

export const LEGACY_TRANSACTION_TYPES = ['CREDIT', 'PAYMENT'] as const;
export type LegacyTransactionType = (typeof LEGACY_TRANSACTION_TYPES)[number];

/** Upper bound per entry (major units) to catch fat-finger / overflow input. */
export const MAX_TRANSACTION_MAJOR = 1_000_000_000_000n; // 1 trillion

export interface ValidatedLegacyTransaction {
    customerId: string;
    type: LegacyTransactionType;
    /** Exact minor units — use for any arithmetic. */
    amountMinor: bigint;
    /** Exact decimal string, e.g. "1250.50". */
    amountDecimal: string;
    /** Legacy storage value (major units as JS number). Display/storage only. */
    amountNumber: number;
    /** Signed change applied to the customer balance (major units, legacy). */
    balanceChange: number;
    description: string | null;
    date: Date;
    idempotencyKey: string | null;
}

export class TransactionInputError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'TransactionInputError';
    }
}

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,128}$/;
const MAX_DESCRIPTION = 500;

export function normalizeIdempotencyKey(raw: unknown): string | null {
    if (raw === undefined || raw === null || raw === '') return null;
    if (typeof raw !== 'string') throw new TransactionInputError('Invalid idempotency key.');
    const key = raw.trim();
    if (!IDEMPOTENCY_KEY_RE.test(key) || /^__.*__$/.test(key)) {
        throw new TransactionInputError(
            'Idempotency key must be 8-128 characters of letters, digits, "-" or "_".'
        );
    }
    return key;
}

export function validateLegacyTransactionInput(
    body: unknown,
    opts: { currency?: string; idempotencyHeader?: string | null; now?: Date } = {}
): ValidatedLegacyTransaction {
    if (!body || typeof body !== 'object') {
        throw new TransactionInputError('Request body must be a JSON object.');
    }
    const b = body as Record<string, unknown>;

    const customerId = typeof b.customerId === 'string' ? b.customerId.trim() : '';
    if (!customerId || customerId.includes('/') || customerId.length > 128) {
        throw new TransactionInputError('A valid customerId is required.');
    }

    const type = String(b.type ?? '').trim().toUpperCase();
    if (!(LEGACY_TRANSACTION_TYPES as readonly string[]).includes(type)) {
        throw new TransactionInputError('type must be CREDIT or PAYMENT.');
    }

    const currency = (opts.currency || 'INR').toUpperCase();
    const decimals = currencyDecimals(currency);

    if (b.amount === undefined || b.amount === null || b.amount === '') {
        throw new TransactionInputError('amount is required.');
    }
    if (typeof b.amount !== 'string' && typeof b.amount !== 'number') {
        throw new TransactionInputError('amount must be a number or decimal string.');
    }
    let amountMinor: bigint;
    try {
        amountMinor = parseDecimalToMinor(b.amount, decimals, 'reject');
    } catch (e) {
        if (e instanceof InvalidAmountError) throw new TransactionInputError(e.message);
        throw e;
    }
    if (amountMinor <= 0n) {
        throw new TransactionInputError('amount must be greater than zero. Use type PAYMENT to reduce a balance.');
    }
    if (amountMinor > MAX_TRANSACTION_MAJOR * 10n ** BigInt(decimals)) {
        throw new TransactionInputError('amount exceeds the maximum allowed for a single entry.');
    }

    const now = opts.now ?? new Date();
    let date = now;
    if (b.date !== undefined && b.date !== null && b.date !== '') {
        if (typeof b.date !== 'string' || !/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(b.date) ||
            !validCollectionDate(b.date.slice(0, 10))) throw new TransactionInputError('Invalid date format.');
        date = new Date(b.date);
        if (isNaN(date.getTime())) throw new TransactionInputError('Invalid date format.');
        // Allow small clock skew, reject entries far in the future.
        if (date.getTime() - now.getTime() > 24 * 60 * 60 * 1000) {
            throw new TransactionInputError('date cannot be more than one day in the future.');
        }
    }

    let description: string | null = null;
    if (b.description !== undefined && b.description !== null) {
        description = String(b.description).trim().slice(0, MAX_DESCRIPTION) || null;
    }

    const idempotencyKey = normalizeIdempotencyKey(opts.idempotencyHeader ?? b.idempotencyKey ?? b.clientId);

    const amountDecimal = minorToDecimalString(amountMinor, decimals);
    const amountNumber = Number(amountDecimal);

    return {
        customerId,
        type: type as LegacyTransactionType,
        amountMinor,
        amountDecimal,
        amountNumber,
        balanceChange: type === 'CREDIT' ? amountNumber : -amountNumber,
        description,
        date,
        idempotencyKey,
    };
}
