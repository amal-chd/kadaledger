import { collectionsOverview, validCollectionDate } from '@/lib/collections/overview';

describe('collections overview', () => {
    const today = '2026-12-04';
    const records = [
        { id: 'old', balance: 0.102, dueDate: '2026-10-04' },
        { id: 'sixty', balance: 2, dueDate: '2026-10-05' },
        { id: 'thirty', balance: '0.201', dueDate: '2026-11-04' },
        { id: 'due', balance: 10, dueDate: today, collectionFollowUp: { nextDate: today, note: 'Call today', revision: 'r1' } },
        { id: 'legacy', currentBalance: 20, dueDate: '2026-02-30' },
        { id: 'advance', balance: -99, dueDate: today },
        { id: 'paid', balance: 0, currentBalance: 500, dueDate: today },
    ];

    test('adds exact minor units, excludes settled accounts and uses account due dates for aging', () => {
        const data = collectionsOverview(records, 'KWD', today, true);
        expect(data.outstanding).toEqual({ amountMinor: '32303', count: 5 });
        expect(data.overdue).toEqual({ amountMinor: '2303', count: 3 });
        expect(data.aging?.map(bucket => bucket.amountMinor)).toEqual(['10000', '201', '2000', '102', '20000']);
        expect(data.followUpsDue).toBe(1);
        expect(data.customers.map(customer => customer.id)).toEqual(['due', 'old', 'sixty', 'thirty', 'legacy']);
        expect(data.customers[0].daysOverdue).toBe(0);
    });

    test('keeps balances and existing notes readable on Free', () => {
        const data = collectionsOverview(records, 'KWD', today, false);
        expect(data.aging).toBeNull();
        expect(data.followUpsDue).toBe(0);
        expect(data.customers[0].id).toBe('old');
        expect(data.customers.find(row => row.id === 'due')?.followUp?.note).toBe('Call today');
    });

    test('rejects invalid calendar days and accepts leap day', () => {
        expect(validCollectionDate('2026-02-29')).toBe(false);
        expect(validCollectionDate('2024-02-29')).toBe(true);
        expect(validCollectionDate('2026-12-04T00:00:00Z')).toBe(false);
    });
});

test('collections use exact balances and stop on inconsistent stored amounts', () => {
    const row = { id: 'shop', balanceMinor: '7' };
    expect(collectionsOverview([row], 'KWD', '2026-12-01', false).outstanding.amountMinor).toBe('7');
    expect(() => collectionsOverview([{ ...row, balance: 1 }], 'KWD', '2026-12-01', false)).toThrow(/reconciliation/);
});
