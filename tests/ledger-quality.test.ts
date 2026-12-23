import { moveBalance, partyMoney, sumMoney, validPositiveAmount } from '@/lib/ledger/balances';
import { summarizeActivity, periodEntries } from '@/lib/ledger/period';
import { parseDueDate } from '@/lib/ledger/party-entries';
import { getUtcRangeForLocalDates } from '@/lib/time-context';
import { LedgerStore } from './helpers/ledger-store';
import { postKhataEntry } from '@/lib/client/khata-entry';
import { api } from '@/lib/client/api';

test('exact balance migration accepts historic floating residue and rejects diverging projections', () => {
    expect(moveBalance({ balance: 0.1 + 0.2 }, 'INR', -30n)).toEqual({ balanceMinor: '0', balance: 0 });
    expect(moveBalance({ currentPayable: 0.002 }, 'KWD', -1n, true)).toEqual({ currentPayable: 0.001, currentPayableMinor: '1' });
    expect(moveBalance({ balance: 25 }, 'JPY', -26n)).toEqual({ balance: -1, balanceMinor: '-1' });
    expect(() => partyMoney({ balance: 5, balanceMinor: '50' }, 'INR')).toThrow(/reconciliation/);
    expect(sumMoney([0.005, 0.002, -0.003], 'KWD', true)).toBe(0.007);
    expect(validPositiveAmount('1.01', 'JPY')).toBe(false);
    expect(validPositiveAmount('-1.01', 'INR')).toBe(false);
    expect(validPositiveAmount('0.001', 'KWD')).toBe(true);
    expect(() => parseDueDate('2025-02-29')).toThrow();
    expect(parseDueDate('2024-02-29')).toBe('2024-02-29');
});

test('period summaries restate reversals, distinguish rows and handle legacy payments', () => {
    expect(summarizeActivity([
        { type: 'CREDIT', amountMinor: '1001' }, { type: 'DEBIT', amount: 0.002 },
        { type: 'CREDIT', reversedBy: 'r', amount: 3 },
    ], 'KWD')).toMatchObject({ netMinor: '999', totalCreditMinor: '1001', totalPaymentMinor: '2', rowCount: 3, count: 2 });
    expect(() => summarizeActivity([{ type: 'CREDIT', amount: 1, amountMinor: '12' }], 'JPY')).toThrow();
    expect(() => summarizeActivity([{ type: 'UNKNOWN', amount: 1 }], 'JPY')).toThrow();
});

test.each([['2026-03-08', 23], ['2026-11-01', 25]] as const)('daylight saving boundaries %s', (date, hours) => {
    const { start, end } = getUtcRangeForLocalDates(date, date, { timeZone: 'America/New_York', offsetMinutes: 0 });
    expect(+end - +start + 1).toBe(hours * 3600000);
});

test('period queries merge epoch, timestamp and offset strings without double counting midnight', async () => {
    const db = new LedgerStore();
    const { start, end } = getUtcRangeForLocalDates('2026-01-01', '2026-01-01', { timeZone: 'Asia/Kolkata', offsetMinutes: 330 });
    const dates = [start, +end, '2026-01-01T00:00:00+05:30', new Date(+start - 1), +end + 1, '2026-01-02T00:00:00+05:30'];
    dates.forEach((date, i) => db.rows.set('entries/' + i, { date }));
    const rows = await periodEntries(db.collection('entries') as any, start, end);
    expect(rows.map(r => r.id)).toEqual(['1', '0', '2']);
});

test('HTML from an intermediary is never treated as a completed write', async () => {
    const response = () => Promise.resolve(new Response('<html>offline</html>', { status: 200 }));
    const result = await postKhataEntry({ type: 'CREDIT', amount: '10', customerId: 'c' },
        { token: 'demo', idempotencyKey: 'same-key', fetchImpl: response });
    expect(result).toMatchObject({ ok: false, retryable: true });
    const spy = jest.spyOn(global, 'fetch').mockImplementation(response);
    try {
        await expect(api('/api/expenses', { method: 'POST', json: {} })).rejects.toThrow('No confirmation');
    } finally {
        spy.mockRestore();
    }
});
