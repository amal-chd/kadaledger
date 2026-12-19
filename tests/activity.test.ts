import { activityTotals } from '@/lib/ledger/activity';

describe('activityTotals', () => {
    test('an undone entry and its reversal are not counted as credit or payment', () => {
        const t = activityTotals([
            { type: 'CREDIT', amount: 100, reversedBy: 'r1' },
            { type: 'PAYMENT', amount: 100, reversalOf: 't1' },
            { type: 'CREDIT', amount: 50 },
            { type: 'DEBIT', amount: 20 },
        ]);
        expect(t).toEqual({ credit: 50, payment: 20, count: 2 });
    });
    test('sums are exact to the paisa', () => {
        const t = activityTotals(Array.from({ length: 10 }, () => ({ type: 'CREDIT', amount: 0.1 })));
        expect(t.credit).toBe(1);
    });
    test('ignores unknown types and junk amounts', () => {
        expect(activityTotals([{ type: 'OPENING', amount: 9 }, { type: 'CREDIT', amount: 'x' }])).toEqual({ credit: 0, payment: 0, count: 1 });
    });
});
