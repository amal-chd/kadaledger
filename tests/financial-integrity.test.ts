/**
 * Regression tests for the P0 financial-integrity fixes (2026-11-21).
 * Each test names the defect it guards against.
 */
import { Money, parseDecimalToMinor, currencyDecimals, InvalidAmountError } from '@/lib/accounting/money';
import { validateJournalEntry, InvalidJournalError, toMinorUnits } from '@/lib/accounting/journal-engine';
import { SYSTEM_ACCOUNT_CODES } from '@/lib/accounting/chart-of-accounts';
import {
    validateLegacyTransactionInput,
    TransactionInputError,
    normalizeIdempotencyKey,
} from '@/lib/ledger/legacy-transaction-input';

describe('Money parsing without floating point', () => {
    test('parses exact decimal strings into minor units', () => {
        expect(Money.parse('1234.56', 'INR').amount).toBe(123456n);
        expect(Money.parse('0.1', 'USD').amount).toBe(10n);
        expect(Money.parse('-7.5', 'USD').amount).toBe(-750n);
        expect(Money.parse('.25', 'USD').amount).toBe(25n);
        expect(Money.parse(49.5, 'USD').amount).toBe(4950n);
    });

    test('is exact beyond 2^53 (float parsing would lose cents)', () => {
        expect(Money.parse('90071992547409.93', 'USD').amount).toBe(9007199254740993n);
    });

    test('rejects thousands separators instead of reading "1,000.50" as 1', () => {
        expect(() => Money.parse('1,000.50', 'INR')).toThrow(InvalidAmountError);
    });

    test('rejects junk, NaN, Infinity, exponents and empty input', () => {
        for (const bad of ['', ' ', 'abc', '12abc', '1.2.3', '₹100', '1e5', '-', '.']) {
            expect(() => Money.parse(bad, 'USD')).toThrow(InvalidAmountError);
        }
        expect(() => Money.parse(NaN, 'USD')).toThrow(InvalidAmountError);
        expect(() => Money.parse(Infinity, 'USD')).toThrow(InvalidAmountError);
        expect(() => Money.parse(1e21, 'USD')).toThrow(InvalidAmountError);
    });

    test('strict parse rejects excess precision; fromMajor rounds half-even', () => {
        expect(() => Money.parse('10.005', 'USD')).toThrow(InvalidAmountError);
        expect(Money.fromMajor('10.005', 'USD').amount).toBe(1000n); // tie -> even
        expect(Money.fromMajor('10.015', 'USD').amount).toBe(1002n); // tie -> even
        expect(Money.fromMajor('10.0051', 'USD').amount).toBe(1001n);
    });

    test('uses ISO-4217 precision per currency (no silent 2-decimal default)', () => {
        expect(currencyDecimals('JPY')).toBe(0);
        expect(currencyDecimals('KWD')).toBe(3);
        expect(currencyDecimals('BHD')).toBe(3);
        expect(currencyDecimals('INR')).toBe(2);
        expect(Money.parse('1500', 'JPY').amount).toBe(1500n);
        expect(() => Money.parse('15.5', 'JPY')).toThrow(InvalidAmountError);
        expect(Money.parse('1.234', 'KWD').amount).toBe(1234n);
        expect(() => currencyDecimals('XX')).toThrow(InvalidAmountError);
        expect(() => currencyDecimals('ZZZ')).toThrow(InvalidAmountError); // well-formed but not ISO-4217
        expect(currencyDecimals('CHF')).toBe(2); // unlisted but real: resolved via Intl
    });

    test('toDecimalString is exact', () => {
        expect(new Money(5n, 'USD').toDecimalString()).toBe('0.05');
        expect(new Money(-123456n, 'INR').toDecimalString()).toBe('-1234.56');
        expect(new Money(1234n, 'KWD').toDecimalString()).toBe('1.234');
        expect(new Money(1500n, 'JPY').toDecimalString()).toBe('1500');
    });

    test('constructor rejects fractional minor units', () => {
        expect(() => new Money(10.5, 'USD')).toThrow(InvalidAmountError);
        expect(() => new Money('10.5', 'USD')).toThrow(InvalidAmountError);
    });

    test('multiply with string factors is exact (18% GST on 999.99)', () => {
        // 99999 * 0.18 = 17999.82 -> 18000 (half-even on .82 rounds up)
        expect(new Money(99999n, 'INR').multiply('0.18').amount).toBe(18000n);
        // 1250 * 0.002 = 2.5 -> 2 (tie to even)
        expect(new Money(1250n, 'USD').multiply('0.002').amount).toBe(2n);
        expect(new Money(-1000n, 'USD').multiply('1.05').amount).toBe(-1050n);
    });

    test('allocate preserves every minor unit, including negatives and zero weights', () => {
        const parts = new Money(-100n, 'USD').allocate([1, 1, 1]);
        expect(parts.reduce((s, p) => s + p.amount, 0n)).toBe(-100n);
        const withZero = new Money(10n, 'USD').allocate([0, 1, 1]);
        expect(withZero.map(p => p.amount)).toEqual([0n, 5n, 5n]);
        const odd = new Money(7n, 'USD').allocate([0, 1, 1]);
        expect(odd[0].amount).toBe(0n);
        expect(odd[1].amount + odd[2].amount).toBe(7n);
    });
});

describe('Journal validation', () => {
    const base = { businessId: 'b1', entryDate: '2026-11-21', description: 't' };

    test('rejects negative amounts instead of clamping them to zero', () => {
        expect(() =>
            validateJournalEntry({
                ...base,
                lines: [
                    { accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND, debit: -500, credit: 0 },
                    { accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0, credit: -500 },
                ],
            })
        ).toThrow(InvalidJournalError);
    });

    test('rejects fractional minor units instead of rounding them', () => {
        expect(() =>
            validateJournalEntry({
                ...base,
                lines: [
                    { accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND, debit: 100.4, credit: 0 },
                    { accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0, credit: 100 },
                ],
            })
        ).toThrow(InvalidJournalError);
    });

    test('rejects entries that mix currencies even when raw sums balance', () => {
        expect(() =>
            validateJournalEntry({
                ...base,
                lines: [
                    { accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND, debit: 1000n, credit: 0n, currency: 'USD' },
                    { accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0n, credit: 1000n, currency: 'INR' },
                ],
            })
        ).toThrow(/share one currency/);
    });

    test('accepts integer-string amounts as stored by the journal API', () => {
        const r = validateJournalEntry({
            ...base,
            lines: [
                { accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND, debit: '9007199254740993' as any, credit: 0n },
                { accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0n, credit: 9007199254740993n },
            ],
        });
        expect(r.totalDebit).toBe(9007199254740993n);
    });

    test('toMinorUnits rejects unsafe integers and junk', () => {
        expect(() => toMinorUnits(2 ** 60, 'x')).toThrow(InvalidJournalError);
        expect(() => toMinorUnits('12.5', 'x')).toThrow(InvalidJournalError);
        expect(() => toMinorUnits(null, 'x')).toThrow(InvalidJournalError);
        expect(toMinorUnits('42', 'x')).toBe(42n);
    });
});

describe('POST /api/transactions input validation', () => {
    const now = new Date('2026-11-21T10:00:00Z');
    const ok = { customerId: 'cust_1', type: 'CREDIT', amount: '250.50' };

    test('accepts a valid credit and computes the signed balance change', () => {
        const v = validateLegacyTransactionInput(ok, { currency: 'INR', now });
        expect(v.amountMinor).toBe(25050n);
        expect(v.amountNumber).toBe(250.5);
        expect(v.balanceChange).toBe(250.5);
        expect(v.idempotencyKey).toBeNull();
    });

    test('a payment reduces the balance', () => {
        const v = validateLegacyTransactionInput({ ...ok, type: 'PAYMENT' }, { now });
        expect(v.balanceChange).toBe(-250.5);
    });

    test('normalises lowercase type (legacy treated "credit" as a payment)', () => {
        expect(validateLegacyTransactionInput({ ...ok, type: 'credit' }, { now }).type).toBe('CREDIT');
    });

    test('rejects unknown transaction types', () => {
        for (const type of ['DEBIT', 'REFUND', '', undefined]) {
            expect(() => validateLegacyTransactionInput({ ...ok, type }, { now })).toThrow(TransactionInputError);
        }
    });

    test('rejects zero, negative and malformed amounts', () => {
        for (const amount of [0, '0', -10, '-10', '1,000', 'abc', '10.001', null, {}, true]) {
            expect(() => validateLegacyTransactionInput({ ...ok, amount }, { currency: 'INR', now }))
                .toThrow(TransactionInputError);
        }
    });

    test('rejects absurdly large amounts', () => {
        expect(() => validateLegacyTransactionInput({ ...ok, amount: '1000000000000.01' }, { now }))
            .toThrow(/maximum/);
    });

    test('rejects dates far in the future and invalid dates', () => {
        expect(() => validateLegacyTransactionInput({ ...ok, date: '2027-01-01' }, { now })).toThrow(TransactionInputError);
        expect(() => validateLegacyTransactionInput({ ...ok, date: 'yesterday' }, { now })).toThrow(TransactionInputError);
        expect(validateLegacyTransactionInput({ ...ok, date: '2026-11-01' }, { now }).date.toISOString())
            .toBe('2026-11-01T00:00:00.000Z');
    });

    test('rejects customerIds that could escape the Firestore path', () => {
        expect(() => validateLegacyTransactionInput({ ...ok, customerId: '../other/cust' }, { now }))
            .toThrow(TransactionInputError);
    });

    test('idempotency key: header wins, format enforced', () => {
        const v = validateLegacyTransactionInput({ ...ok, idempotencyKey: 'body-key-123' }, {
            now,
            idempotencyHeader: 'header-key-456',
        });
        expect(v.idempotencyKey).toBe('header-key-456');
        expect(() => normalizeIdempotencyKey('short')).toThrow(TransactionInputError);
        expect(() => normalizeIdempotencyKey('has/slash/in/it')).toThrow(TransactionInputError);
    });

    test('respects currency precision (JPY has no minor unit)', () => {
        expect(() => validateLegacyTransactionInput({ ...ok, amount: '100.5' }, { currency: 'JPY', now }))
            .toThrow(TransactionInputError);
        expect(validateLegacyTransactionInput({ ...ok, amount: '100' }, { currency: 'JPY', now }).amountMinor).toBe(100n);
    });
});

describe('JWT secret handling', () => {
    const original = { secret: process.env.JWT_SECRET, env: process.env.NODE_ENV };
    afterEach(() => {
        process.env.JWT_SECRET = original.secret;
        (process.env as any).NODE_ENV = original.env;
        jest.resetModules();
    });

    test('never falls back to a well-known secret in production', () => {
        delete process.env.JWT_SECRET;
        (process.env as any).NODE_ENV = 'production';
        const { getJwtSecret } = require('@/lib/jwt-secret');
        expect(() => getJwtSecret()).toThrow(/not configured/);
    });

    test('uses a random per-process secret in development, never "super-secret-key"', () => {
        delete process.env.JWT_SECRET;
        (process.env as any).NODE_ENV = 'development';
        const warn = jest.spyOn(console, 'warn').mockImplementation(() => {});
        const { getJwtSecret } = require('@/lib/jwt-secret');
        const s = getJwtSecret();
        expect(s).not.toBe('super-secret-key');
        expect(s.length).toBeGreaterThanOrEqual(64);
        expect(getJwtSecret()).toBe(s);
        warn.mockRestore();
    });

    test('uses the configured secret when present', () => {
        process.env.JWT_SECRET = 'x'.repeat(40);
        const { getJwtSecret } = require('@/lib/jwt-secret');
        expect(getJwtSecret()).toBe('x'.repeat(40));
    });
});
