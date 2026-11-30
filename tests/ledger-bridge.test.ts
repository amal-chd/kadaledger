/**
 * Reconciliation, cutover and the Firestore→Postgres outbox relay.
 * Postgres parts run on PGlite; Firestore is replaced by plain objects
 * (the relay's Firestore I/O is a thin loop in app/api/cron/ledger-relay).
 */
import type { PGlite } from '@electric-sql/pglite';
import { createTestLedgerDb } from './helpers/pglite-db';
import { LedgerService } from '@/lib/ledger/ledger-service';
import { reconcileBusiness, planCutover, reconciliationCsv, CutoverBlockedError } from '@/lib/ledger/reconciliation';
import {
    buildKhataOutboxEvent, relayKhataEvent, relayWithFreshRead, outboxUpdateFor, nextAttemptDelayMs,
    MAX_TRANSIENT_ATTEMPTS, type KhataOutboxEvent,
} from '@/lib/ledger/outbox';
import { isAuthorizedCron } from '@/lib/cron-auth';

jest.setTimeout(60000);

const customers = [
    { id: 'c1', name: 'Asha', balance: 1500.5 },
    { id: 'c2', name: '=HYPERLINK("http://evil")', balance: 0.30000000000000004 }, // float drift residue
    { id: 'c3', name: 'Ravi', balance: 100 },                                       // mismatch
    { id: 'c4', name: 'Advance', balance: -250 },
];
const transactions = [
    { id: 't1', customerId: 'c1', type: 'CREDIT', amount: 2000.5 },
    { id: 't2', customerId: 'c1', type: 'PAYMENT', amount: 500 },
    { id: 't3', customerId: 'c2', type: 'CREDIT', amount: 0.1 },
    { id: 't4', customerId: 'c2', type: 'CREDIT', amount: 0.2 },
    { id: 't5', customerId: 'c3', type: 'CREDIT', amount: 120 },
    { id: 't6', customerId: 'c4', type: 'PAYMENT', amount: 250 },
    { id: 't7', customerId: 'ghost', type: 'CREDIT', amount: 5 },
    { id: 't8', customerId: 'c1', type: 'REFUND', amount: 1 },
];

describe('reconciliation (read-only)', () => {
    const report = reconcileBusiness({ businessId: 'v1', currency: 'INR', customers, transactions });

    test('per-customer comparison in exact minor units', () => {
        const by = Object.fromEntries(report.customers.map(c => [c.customerId, c]));
        expect(by.c1).toMatchObject({ recordedMinor: 150050n, computedMinor: 150050n, ok: true, transactionCount: 2 });
        expect(by.c2).toMatchObject({ recordedMinor: 30n, computedMinor: 30n, ok: true }); // 0.1+0.2 drift tolerated as rounding
        expect(by.c3).toMatchObject({ recordedMinor: 10000n, computedMinor: 12000n, differenceMinor: -2000n, ok: false });
        expect(by.c4).toMatchObject({ recordedMinor: -25000n, ok: true });
        expect(report.totals.customersWithMismatch).toBe(1);
    });

    test('anomalies are reported, not fixed', () => {
        const kinds = report.anomalies.map(a => `${a.kind}:${a.transactionId ?? a.customerId}`).sort();
        expect(kinds).toEqual(['BALANCE_EXCESS_PRECISION:c2', 'BALANCE_MISMATCH:c3', 'TX_ORPHAN:t7', 'TX_UNKNOWN_TYPE:t8'].sort());
    });

    test('legacy negative amounts still count (they moved the stored balance)', () => {
        const r = reconcileBusiness({ businessId: 'v', currency: 'INR', customers: [{ id: 'x', balance: -50 }],
            transactions: [{ id: 'n', customerId: 'x', type: 'CREDIT', amount: -50 }] });
        expect(r.customers[0].ok).toBe(true);
        expect(r.anomalies.map(a => a.kind)).toContain('TX_NEGATIVE_OR_ZERO');
    });

    test('unreadable balance blocks the cutover', () => {
        const r = reconcileBusiness({ businessId: 'v', currency: 'INR', customers: [{ id: 'x', balance: 'abc' }], transactions: [] });
        expect(() => planCutover(r, { cutoverDate: '2026-12-01', acceptRecordedBalances: true })).toThrow(CutoverBlockedError);
    });

    test('checksum is independent of input order and changes with any amount', () => {
        const shuffled = reconcileBusiness({ businessId: 'v1', currency: 'INR', customers: [...customers].reverse(), transactions: [...transactions].reverse() });
        expect(shuffled.checksum).toBe(report.checksum);
        const changed = reconcileBusiness({ businessId: 'v1', currency: 'INR', customers: [{ ...customers[0], balance: 1500.51 }, ...customers.slice(1)], transactions });
        expect(changed.checksum).not.toBe(report.checksum);
    });

    test('CSV is exact and neutralises formula injection', () => {
        const csv = reconciliationCsv(report);
        expect(csv).toContain('c1,Asha,1500.50,1500.50,0.00,2,yes');
        expect(csv).toContain('c3,Ravi,100.00,120.00,-20.00,1,NO');
        expect(csv).toContain(`"'=HYPERLINK(""http://evil"")"`);
    });

    test('mismatches block the cutover until the owner accepts recorded balances', () => {
        expect(() => planCutover(report, { cutoverDate: '2026-12-01' })).toThrow(CutoverBlockedError);
        const plan = planCutover(report, { cutoverDate: '2026-12-01', acceptRecordedBalances: true });
        expect(plan.entries.map(e => e.sourceId)).toEqual(['c1', 'c2', 'c3', 'c4']);
        expect(plan.totalReceivableMinor).toBe(150050n + 30n + 10000n - 25000n);
    });
});

describe('cutover and outbox relay on Postgres', () => {
    let pg: PGlite;
    let ledger: LedgerService;
    const BIZ = 'v1';
    const report = reconcileBusiness({ businessId: BIZ, currency: 'INR', customers, transactions });
    const plan = planCutover(report, { cutoverDate: '2026-12-01', acceptRecordedBalances: true });

    const event = (txId: string, over: Partial<KhataOutboxEvent> = {}): KhataOutboxEvent => ({
        ...buildKhataOutboxEvent({
            businessId: BIZ, transactionId: txId, customerId: 'c1', type: 'CREDIT',
            amountMinor: 1000n, currency: 'INR', date: new Date('2026-12-02T05:00:00Z'),
        }),
        ...over,
    });

    beforeAll(async () => {
        const t = await createTestLedgerDb();
        pg = t.pg;
        ledger = new LedgerService(t.db);
    });
    afterAll(async () => { await pg.close(); });

    test('before cutover the relay waits and posts nothing', async () => {
        const out = await relayWithFreshRead(BIZ, async () => event('pre1'), ledger);
        expect(out).toEqual({ status: 'WAITING_FOR_CUTOVER' });
        expect(outboxUpdateFor({ attempts: 0 }, out)).toEqual({ nextAttemptAt: expect.any(Date) }); // attempts not burnt
    });

    test('cutover posts opening balances, verifies the total and records itself atomically', async () => {
        const res = await ledger.applyCutover(plan, 'owner');
        expect(res).toEqual({ posted: 4 }); // all opening entries + cutover row in one transaction
        expect(await ledger.hasCutover(BIZ)).toBe(true);
        expect(await ledger.customerBalance(BIZ, 'c3')).toBe(10000n); // recorded balance, as accepted
        expect(await ledger.customerBalance(BIZ, 'c4')).toBe(-25000n);
        expect((await ledger.trialBalance(BIZ)).balanced).toBe(true);
        await expect(ledger.applyCutover(plan, 'owner')).rejects.toThrow(/already been cut over/);
    });

    test('after cutover a pending event posts exactly once, however often it is relayed', async () => {
        const ev = event('post1');
        const a = await relayWithFreshRead(BIZ, async () => ev, ledger);
        const b = await relayWithFreshRead(BIZ, async () => ev, ledger);
        expect(a).toMatchObject({ status: 'POSTED', replayed: false });
        expect(b).toMatchObject({ status: 'POSTED', replayed: true });
        expect(await ledger.customerBalance(BIZ, 'c1')).toBe(150050n + 1000n);
    });

    test('an event marked INCLUDED_IN_OPENING by the cutover is never posted (race-safe fresh read)', async () => {
        // The relay's query saw PENDING, but by the time it re-reads (after
        // confirming the cutover), the cutover has marked it.
        const stale = event('race1');
        const out = await relayWithFreshRead(BIZ, async () => ({ ...stale, status: 'INCLUDED_IN_OPENING' }), ledger);
        expect(out.status).toBe('SKIPPED');
        expect(await ledger.customerBalance(BIZ, 'c1')).toBe(150050n + 1000n);
    });

    test('a payment event credits AR and debits cash', async () => {
        await relayKhataEvent(event('pay1', { type: 'PAYMENT', amountMinor: '400' }), ledger);
        expect(await ledger.customerBalance(BIZ, 'c1')).toBe(150050n + 1000n - 400n);
    });

    test('rule violations fail permanently; corrupt amounts too', async () => {
        const bad = await relayKhataEvent(event('bad1', { currency: 'ZZZ' }), ledger);
        expect(bad).toMatchObject({ status: 'FAILED', permanent: true });
        expect(outboxUpdateFor({ attempts: 0 }, bad)).toMatchObject({ status: 'FAILED', attempts: 1 });
        const corrupt = await relayKhataEvent(event('bad2', { amountMinor: '12.5' }), ledger);
        expect(corrupt).toMatchObject({ status: 'FAILED', permanent: true });
    });

    test('transient failures back off and give up after the cap', () => {
        const transient = { status: 'FAILED' as const, error: 'connection reset', permanent: false };
        const u1 = outboxUpdateFor({ attempts: 0 }, transient, new Date(0))!;
        expect(u1).toMatchObject({ attempts: 1, nextAttemptAt: new Date(nextAttemptDelayMs(1)) });
        expect(u1.status).toBeUndefined();
        expect(outboxUpdateFor({ attempts: MAX_TRANSIENT_ATTEMPTS - 1 }, transient)).toMatchObject({ status: 'FAILED' });
        expect(nextAttemptDelayMs(30)).toBe(6 * 60 * 60_000);
    });

    test('events are dated in the business timezone', () => {
        const late = buildKhataOutboxEvent({ businessId: BIZ, transactionId: 'x', customerId: 'c1', type: 'CREDIT',
            amountMinor: 1n, currency: 'inr', date: new Date('2026-12-01T19:00:00Z') });
        expect(late.entryDate).toBe('2026-12-02'); // 00:30 IST
        expect(late.currency).toBe('INR');
        expect(late.amountMinor).toBe('1');
    });
});

describe('cron authorisation fails closed', () => {
    const original = process.env.CRON_SECRET;
    afterEach(() => { process.env.CRON_SECRET = original; });
    const req = (auth?: string) => new Request('http://x/api/cron', { headers: auth ? { authorization: auth } : {} });

    test('unset secret authorises nothing, including "Bearer undefined"', () => {
        delete process.env.CRON_SECRET;
        expect(isAuthorizedCron(req('Bearer undefined'))).toBe(false);
        expect(isAuthorizedCron(req())).toBe(false);
    });

    test('correct secret passes, wrong one fails', () => {
        process.env.CRON_SECRET = 's'.repeat(32);
        expect(isAuthorizedCron(req(`Bearer ${'s'.repeat(32)}`))).toBe(true);
        expect(isAuthorizedCron(req(`Bearer ${'t'.repeat(32)}`))).toBe(false);
        expect(isAuthorizedCron(req('Bearer short'))).toBe(false);
    });
});

describe('node-postgres adapter transaction handling', () => {
    const { wrapPgPool } = require('@/lib/ledger/sql');
    function fakePool(failOn?: string, failRollback = false) {
        const log: string[] = [];
        const released: (Error | undefined)[] = [];
        const client = {
            query: async (t: string) => {
                log.push(t);
                if (failRollback && t === 'ROLLBACK') throw new Error('connection lost');
                if (failOn && t.includes(failOn)) throw new Error('boom');
                return { rows: [] };
            },
            release: (e?: Error) => { released.push(e); },
        };
        return { pool: { query: client.query, connect: async () => client }, log, released };
    }

    test('commits and releases on success', async () => {
        const f = fakePool();
        await wrapPgPool(f.pool).transaction(async (tx: any) => { await tx.query('INSERT 1'); });
        expect(f.log).toEqual(['BEGIN', 'INSERT 1', 'COMMIT']);
        expect(f.released).toEqual([undefined]);
    });

    test('rolls back, releases and rethrows on failure', async () => {
        const f = fakePool('INSERT');
        await expect(wrapPgPool(f.pool).transaction(async (tx: any) => { await tx.query('INSERT 1'); })).rejects.toThrow('boom');
        expect(f.log).toEqual(['BEGIN', 'INSERT 1', 'ROLLBACK']);
        expect(f.released).toEqual([undefined]);
    });

    test('a connection that fails to roll back is discarded, not returned to the pool', async () => {
        const f = fakePool('INSERT', true);
        await expect(wrapPgPool(f.pool).transaction(async (tx: any) => { await tx.query('INSERT 1'); })).rejects.toThrow('boom');
        expect(f.released[0]).toBeInstanceOf(Error);
    });
});

describe('JOURNAL outbox events (invoices) on Postgres', () => {
    const { buildJournalOutboxEvent, relayOutboxEvent } = require('@/lib/ledger/outbox');
    let pg2: PGlite;
    let l2: LedgerService;
    const V = 'inv_vendor';
    const invoicePosting = (id: string, net: bigint, tax: bigint) => ({
        businessId: V, entryDate: '2026-12-02', currency: 'INR', description: `Invoice ${id}`,
        sourceType: 'INVOICE' as const, sourceId: id, idempotencyKey: `invoice:${id}`,
        lines: [
            { accountCode: '1200', debit: net + tax, credit: 0n, partyType: 'CUSTOMER' as const, partyId: 'cust_inv' },
            { accountCode: '4010', debit: 0n, credit: net },
            { accountCode: '2110', debit: 0n, credit: tax },
        ],
    });

    beforeAll(async () => {
        const t = await createTestLedgerDb();
        pg2 = t.pg;
        l2 = new LedgerService(t.db);
        await l2.applyCutover({ businessId: V, currency: 'INR', cutoverDate: '2026-12-01', entries: [],
            totalReceivableMinor: 0n, customersMigrated: 0, reportChecksum: 'c' }, 'owner');
    });
    afterAll(async () => { await pg2.close(); });

    test('an invoice posts AR, sales and tax exactly once', async () => {
        const ev = buildJournalOutboxEvent(invoicePosting('inv1', 100000n, 18000n), 'cust_inv');
        expect(ev.lines[0]).toEqual({ accountCode: '1200', debit: '118000', credit: '0', partyType: 'CUSTOMER', partyId: 'cust_inv' });
        expect(await relayOutboxEvent(ev, l2)).toMatchObject({ status: 'POSTED', replayed: false });
        expect(await relayOutboxEvent(ev, l2)).toMatchObject({ status: 'POSTED', replayed: true });
        expect(await l2.customerBalance(V, 'cust_inv')).toBe(118000n);
        const tb = await l2.trialBalance(V);
        expect(tb.accounts.find((a: any) => a.accountCode === '2110')!.totalCredit).toBe(18000n);
        expect(tb.balanced).toBe(true);
    });

    test('tampered or unsupported events fail permanently and post nothing', async () => {
        const good = buildJournalOutboxEvent(invoicePosting('inv2', 500n, 0n), 'cust_inv');
        const badAmount = { ...good, lines: [{ ...good.lines[0], debit: '5.5' }, good.lines[1], good.lines[2]] };
        expect(await relayOutboxEvent(badAmount, l2)).toMatchObject({ status: 'FAILED', permanent: true });
        const unbalanced = { ...good, lines: [{ ...good.lines[0], debit: '600' }, good.lines[1], good.lines[2]] };
        expect(await relayOutboxEvent(unbalanced, l2)).toMatchObject({ status: 'FAILED', permanent: true });
        expect(await relayOutboxEvent({ ...good, sourceType: 'MANUAL' }, l2)).toMatchObject({ status: 'FAILED', permanent: true });
        expect(await relayOutboxEvent({ ...good, kind: 'WHATEVER' }, l2)).toMatchObject({ status: 'FAILED', permanent: true });
        expect(await l2.customerBalance(V, 'cust_inv')).toBe(118000n);
        expect(() => buildJournalOutboxEvent({ ...invoicePosting('x', 1n, 0n), sourceType: 'MANUAL' }, 'c')).toThrow();
    });
});
