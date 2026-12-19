import { parseRange, summarizeExpenses, validateExpenseInput } from '@/lib/expenses/expenses';
import { TransactionInputError } from '@/lib/ledger/legacy-transaction-input';

const opts = { currency: 'INR', today: '2026-12-12' };

describe('expense input', () => {
    it('accepts a normal expense and defaults date and payment mode', () => {
        const v = validateExpenseInput({ category: 'rent', amount: '12000.50', note: '  December rent ' }, opts);
        expect(v).toMatchObject({ category: 'RENT', amount: 12000.5, date: '2026-12-12', paymentMode: 'CASH', note: 'December rent' });
        expect(v.amountMinor).toBe(1200050n);
    });

    it('rejects bad category, amount, date and mode', () => {
        const bad = [
            { category: 'PARTY', amount: 10 },
            { category: 'RENT', amount: 0 },
            { category: 'RENT', amount: -5 },
            { category: 'RENT', amount: '1,000' },
            { category: 'RENT', amount: '10.555' },
            { category: 'RENT' },
            { category: 'RENT', amount: 10, date: '2026-12-13' },
            { category: 'RENT', amount: 10, date: '12/11/2026' },
            { category: 'RENT', amount: 10, paymentMode: 'CHEQUE' },
            { category: 'RENT', amount: '1000000000' },
        ];
        for (const b of bad) expect(() => validateExpenseInput(b, opts)).toThrow(TransactionInputError);
    });

    it('uses currency precision (JPY has no decimals) and the idempotency header', () => {
        expect(() => validateExpenseInput({ category: 'OTHER', amount: '10.5' }, { ...opts, currency: 'JPY' })).toThrow(TransactionInputError);
        const v = validateExpenseInput({ category: 'OTHER', amount: 500 }, { ...opts, currency: 'JPY', idempotencyHeader: 'exp_abcdef123' });
        expect(v.amountMinor).toBe(500n);
        expect(v.idempotencyKey).toBe('exp_abcdef123');
        expect(() => validateExpenseInput({ category: 'OTHER', amount: 5 }, { ...opts, idempotencyHeader: 'bad key!' })).toThrow(TransactionInputError);
    });
});

describe('expense summary', () => {
    it('totals live expenses by category, biggest first, skipping deleted ones', () => {
        const s = summarizeExpenses([
            { id: '1', category: 'RENT', amountMinor: '1200000', date: '2026-12-01' },
            { id: '2', category: 'FOOD', amountMinor: '5000', date: '2026-12-02' },
            { id: '3', category: 'FOOD', amountMinor: '7000', date: '2026-12-03' },
            { id: '4', category: 'SALARY', amountMinor: '900000', date: '2026-12-04', deletedAt: new Date() },
            { id: '5', category: 'WEIRD', amountMinor: '100', date: '2026-12-05' },
        ]);
        expect(s.totalMinor).toBe('1212100');
        expect(s.count).toBe(4);
        expect(s.byCategory.map((c) => [c.category, c.totalMinor, c.count])).toEqual([
            ['RENT', '1200000', 1],
            ['FOOD', '12000', 2],
            ['OTHER', '100', 1],
        ]);
    });
});

describe('expense date range', () => {
    it('defaults to this month up to today and rejects reversed ranges', () => {
        expect(parseRange(null, null, '2026-12-12')).toEqual({ from: '2026-12-01', to: '2026-12-12' });
        expect(parseRange('2026-11-01', '2026-11-30', '2026-12-12')).toEqual({ from: '2026-11-01', to: '2026-11-30' });
        expect(() => parseRange('2026-12-10', '2026-12-01', '2026-12-12')).toThrow(TransactionInputError);
    });
});
