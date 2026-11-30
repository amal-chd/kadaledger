/**
 * Cutover protocol (L-05). Postgres is real (PGlite). Firestore is an
 * in-memory model in which every operation is atomic, mirroring Firestore
 * transactions; the Khata writer mirrors POST /api/transactions (reads the
 * vendor's ledger state in the same atomic step as the write).
 *
 * The core property: Khata writes may land between ANY two cutover steps,
 * and afterwards every customer's ledger balance equals their Firestore
 * balance, with each event either posted or included — never both.
 */
import type { PGlite } from '@electric-sql/pglite';
import { createTestLedgerDb } from './helpers/pglite-db';
import { LedgerService } from '@/lib/ledger/ledger-service';
import { runCutover, type CutoverStore, type VendorLedgerInfo, type VendorLedgerState } from '@/lib/ledger/cutover';
import {
    buildKhataOutboxEvent, relayWithFreshRead, outboxUpdateFor, customerRequiresOutbox, vendorLedgerLocked,
    type KhataOutboxEvent,
} from '@/lib/ledger/outbox';
import { parseDecimalToMinor } from '@/lib/accounting/money';

jest.setTimeout(120000);

// ------------------------------------------------------ Firestore model
interface FakeCustomer { name: string; balance: number; ledgerTracked?: boolean; txs: Map<string, { type: string; amount: number }> }
interface FakeVendor { currency: string; ledger: VendorLedgerInfo; customers: Map<string, FakeCustomer>; outbox: Map<string, KhataOutboxEvent> }

class FakeFirestore {
    vendors = new Map<string, FakeVendor>();
    private seq = 0;

    addVendor(id: string) {
        this.vendors.set(id, { currency: 'INR', ledger: {}, customers: new Map(), outbox: new Map() });
    }
    addCustomer(v: string, c: string, opts: { balance?: number; txs?: [string, number][] } = {}) {
        const txs = new Map<string, { type: string; amount: number }>();
        let computed = 0;
        for (const [type, amount] of opts.txs ?? []) {
            txs.set(`seed_${++this.seq}`, { type, amount });
            computed += type === 'CREDIT' ? amount : -amount;
        }
        const vendor = this.vendors.get(v)!;
        // Mirrors POST /api/customers: tracked from birth once a cutover has started.
        vendor.customers.set(c, { name: c, balance: opts.balance ?? computed, txs, ...(vendorLedgerLocked({ ledger: vendor.ledger }) ? { ledgerTracked: true } : {}) });
    }
    /** Mirrors POST /api/transactions: one atomic step. */
    khataWrite(v: string, c: string, type: 'CREDIT' | 'PAYMENT', amount: number) {
        const vendor = this.vendors.get(v)!;
        const cust = vendor.customers.get(c);
        if (!cust) throw new Error('customer not found');
        const id = `tx_${++this.seq}`;
        cust.txs.set(id, { type, amount });
        cust.balance += type === 'CREDIT' ? amount : -amount;
        if (customerRequiresOutbox(cust)) {
            vendor.outbox.set(id, buildKhataOutboxEvent({
                businessId: v, transactionId: id, customerId: c, type,
                amountMinor: parseDecimalToMinor(amount, 2), currency: 'INR', date: new Date('2026-12-01T06:00:00Z'),
            }));
        }
        return id;
    }
}

class FakeStore implements CutoverStore {
    failNextTransitionTo: VendorLedgerState | null = null;
    constructor(private fs: FakeFirestore, private onStep: (step: string) => Promise<void> = async () => {}) {}
    private v(id: string) { return this.fs.vendors.get(id); }

    async getVendor(id: string) {
        await this.onStep('getVendor');
        const v = this.v(id);
        return { exists: !!v, currency: v?.currency ?? 'INR', ledger: { ...(v?.ledger ?? {}) } };
    }
    async transitionLedgerState(id: string, from: VendorLedgerState | null, to: VendorLedgerState, extra: Partial<VendorLedgerInfo>) {
        await this.onStep(`transition:${to}`);
        if (this.failNextTransitionTo === to) { this.failNextTransitionTo = null; throw new Error('simulated crash'); }
        const v = this.v(id)!;
        if ((v.ledger.state ?? null) !== from) return false;
        v.ledger = { ...v.ledger, ...extra, state: to };
        return true;
    }
    async listCustomerIds(id: string) {
        await this.onStep('list');
        return [...this.v(id)!.customers.keys()].sort();
    }
    async readCustomerForDryRun(id: string, c: string) {
        await this.onStep('dryRead');
        const cust = this.v(id)!.customers.get(c);
        if (!cust) return null;
        return {
            customer: { id: c, name: cust.name, balance: cust.balance },
            transactions: [...cust.txs].map(([tid, t]) => ({ id: tid, customerId: c, ...t })),
        };
    }
    async snapshotCustomer(id: string, c: string) {
        await this.onStep(`snapshot:${c}`);
        // --- atomic from here (no awaits) ---
        const v = this.v(id)!;
        const cust = v.customers.get(c);
        if (!cust) return null;
        const included: string[] = [];
        for (const [eid, ev] of v.outbox) {
            if (ev.customerId === c && ev.status === 'PENDING') {
                v.outbox.set(eid, { ...ev, status: 'INCLUDED_IN_OPENING' });
                included.push(eid);
            }
        }
        cust.ledgerTracked = true;
        return {
            customer: { id: c, name: cust.name, balance: cust.balance },
            transactions: [...cust.txs].map(([tid, t]) => ({ id: tid, customerId: c, ...t })),
            includedEventIds: included,
        };
    }
    async trackRemainingCustomers(id: string) {
        await this.onStep('sweep');
        const tracked: string[] = [], untrackedWithBalance: string[] = [];
        for (const [cid, cust] of this.v(id)!.customers) {
            if (cust.ledgerTracked) continue;
            if (cust.balance !== 0) untrackedWithBalance.push(cid);
            else { cust.ledgerTracked = true; tracked.push(cid); }
        }
        return { tracked, untrackedWithBalance };
    }
}

async function relayAll(fs: FakeFirestore, v: string, ledger: LedgerService) {
    const vendor = fs.vendors.get(v)!;
    for (const [id, ev] of vendor.outbox) {
        if (ev.status !== 'PENDING') continue;
        const out = await relayWithFreshRead(v, async () => vendor.outbox.get(id) ?? null, ledger);
        const upd = outboxUpdateFor(ev, out);
        if (upd) vendor.outbox.set(id, { ...vendor.outbox.get(id)!, ...(upd as Partial<KhataOutboxEvent>) });
    }
}

async function expectLedgerMatchesFirestore(fs: FakeFirestore, v: string, ledger: LedgerService) {
    const balances = await ledger.customerBalances(v);
    for (const [cid, cust] of fs.vendors.get(v)!.customers) {
        expect({ cid, ledger: balances.get(cid) ?? 0n }).toEqual({ cid, ledger: parseDecimalToMinor(cust.balance, 2, 'half-even') });
    }
    for (const ev of fs.vendors.get(v)!.outbox.values()) {
        expect(['POSTED', 'INCLUDED_IN_OPENING']).toContain(ev.status);
    }
    expect((await ledger.trialBalance(v)).balanced).toBe(true);
}

// ---------------------------------------------------------------- tests
let pg: PGlite;
let ledger: LedgerService;
let superQuery: (sql: string) => Promise<any[]>;

beforeAll(async () => {
    const t = await createTestLedgerDb();
    pg = t.pg;
    ledger = new LedgerService(t.db);
    superQuery = async (sql) => (await t.superDb.query(sql)).rows;
});
afterAll(async () => { await pg.close(); });

const base = { cutoverDate: '2026-12-01', performedBy: 'owner' };

function seedVendor(fs: FakeFirestore, v: string) {
    fs.addVendor(v);
    fs.addCustomer(v, 'a', { txs: [['CREDIT', 1000], ['PAYMENT', 250.5]] });
    fs.addCustomer(v, 'b', { txs: [['CREDIT', 0.1], ['CREDIT', 0.2]] }); // float residue in balance
    fs.addCustomer(v, 'c', { txs: [['PAYMENT', 300]] });                  // advance
    fs.addCustomer(v, 'd');                                              // zero
}

test('dry run reads only: no state change, no marks, empty ledger', async () => {
    const fs = new FakeFirestore();
    seedVendor(fs, 'dry');
    const r = await runCutover({ ...base, store: new FakeStore(fs), ledger, vendorId: 'dry', dryRun: true });
    expect(r.status).toBe('DRY_RUN');
    if (r.status === 'DRY_RUN') expect(r.plan!.entries).toHaveLength(3);
    expect(fs.vendors.get('dry')!.ledger).toEqual({});
    expect(await ledger.hasCutover('dry')).toBe(false);
});

test('Khata writes between every cutover step: ledger ends exactly equal to Firestore', async () => {
    const fs = new FakeFirestore();
    const V = 'interleaved';
    seedVendor(fs, V);
    let n = 0;
    const store = new FakeStore(fs, async (step) => {
        // A credit and a payment land just before every single store operation.
        fs.khataWrite(V, 'a', 'CREDIT', 10 + (n++ % 7));
        fs.khataWrite(V, step.endsWith(':b') ? 'b' : 'c', 'PAYMENT', 1.25);
        if (step === 'snapshot:b') fs.addCustomer(V, 'zz_late'); // created mid-cutover
        if (step.startsWith('snapshot:zz')) fs.khataWrite(V, 'zz_late', 'CREDIT', 42);
        if (step === 'transition:LIVE') { fs.addCustomer(V, 'zz_after'); fs.khataWrite(V, 'zz_after', 'CREDIT', 8); }
    });

    const r = await runCutover({ ...base, store, ledger, vendorId: V, dryRun: false });
    expect(r.status).toBe('LIVE');
    if (r.status === 'LIVE') {
        expect(r.includedEvents).toBeGreaterThan(0);
        expect(r.untrackedWithBalance).toEqual([]);
    }

    // More activity after go-live, then the relay runs (possibly twice).
    fs.khataWrite(V, 'zz_late', 'PAYMENT', 2);
    fs.khataWrite(V, 'd', 'CREDIT', 99.99);
    await relayAll(fs, V, ledger);
    await relayAll(fs, V, ledger);

    expect(fs.vendors.get(V)!.ledger.state).toBe('LIVE');
    await expectLedgerMatchesFirestore(fs, V, ledger);
});

test('blocked by mismatches: stays CUTTING_OVER, ledger untouched, Khata keeps working; accepted re-run reconciles', async () => {
    const fs = new FakeFirestore();
    const V = 'blocked';
    seedVendor(fs, V);
    fs.addCustomer(V, 'm', { balance: 500, txs: [['CREDIT', 400]] }); // drifted by 100

    const first = await runCutover({ ...base, store: new FakeStore(fs), ledger, vendorId: V, dryRun: false });
    expect(first.status).toBe('BLOCKED');
    expect(fs.vendors.get(V)!.ledger.state).toBe('CUTTING_OVER');
    expect(await ledger.hasCutover(V)).toBe(false);
    expect(await ledger.customerBalances(V)).toEqual(new Map());

    // While blocked, Khata writes now emit events (state is set) …
    fs.khataWrite(V, 'm', 'PAYMENT', 50);
    fs.khataWrite(V, 'a', 'CREDIT', 5);
    // … the relay won't post them yet …
    await relayAll(fs, V, ledger);
    expect([...fs.vendors.get(V)!.outbox.values()].every(e => e.status === 'PENDING')).toBe(true);

    // … and the accepted re-run includes them in the opening balances.
    const second = await runCutover({ ...base, store: new FakeStore(fs), ledger, vendorId: V, dryRun: false, acceptRecordedBalances: true });
    expect(second.status).toBe('LIVE');
    await relayAll(fs, V, ledger);
    await expectLedgerMatchesFirestore(fs, V, ledger);
    expect(await ledger.customerBalance(V, 'm')).toBe(45000n); // stored 500 − 50, as accepted
});

test('crash after the ledger commit but before LIVE: re-run resumes without re-posting', async () => {
    const fs = new FakeFirestore();
    const V = 'crash';
    seedVendor(fs, V);
    const store = new FakeStore(fs);
    store.failNextTransitionTo = 'LIVE';
    await expect(runCutover({ ...base, store, ledger, vendorId: V, dryRun: false })).rejects.toThrow('simulated crash');
    expect(await ledger.hasCutover(V)).toBe(true);
    expect(fs.vendors.get(V)!.ledger.state).toBe('CUTTING_OVER');

    fs.khataWrite(V, 'a', 'CREDIT', 7); // activity during the outage
    const resumed = await runCutover({ ...base, store, ledger, vendorId: V, dryRun: false });
    expect(resumed).toMatchObject({ status: 'LIVE', resumed: true });
    await relayAll(fs, V, ledger);
    await expectLedgerMatchesFirestore(fs, V, ledger);

    expect(await runCutover({ ...base, store, ledger, vendorId: V, dryRun: false })).toEqual({ status: 'ALREADY_LIVE' });
});

test('applyCutover is all-or-nothing: a failed check leaves no entries behind', async () => {
    const V = 'atomic';
    const entry = (c: string, amt: bigint) => ({
        businessId: V, entryDate: '2026-12-01', currency: 'INR', description: 'Opening', sourceType: 'OPENING_BALANCE' as const,
        sourceId: c, idempotencyKey: `opening:customer:${c}`,
        lines: [
            { accountCode: '1200', debit: amt, credit: 0n, partyType: 'CUSTOMER' as const, partyId: c },
            { accountCode: '3200', debit: 0n, credit: amt },
        ],
    });
    const plan = { businessId: V, currency: 'INR', cutoverDate: '2026-12-01', entries: [entry('x', 100n), entry('y', 200n)],
        totalReceivableMinor: 999n /* wrong on purpose */, customersMigrated: 2, reportChecksum: 'c' };
    await expect(ledger.applyCutover(plan, 'owner')).rejects.toMatchObject({ code: 'LEDGER_CUTOVER_MISMATCH' });
    const rows = await superQuery(`SELECT count(*)::int AS n FROM ledger.journal_entries WHERE business_id = '${V}'`);
    expect(rows[0].n).toBe(0);
    expect(await ledger.hasCutover(V)).toBe(false);

    await expect(ledger.applyCutover({ ...plan, totalReceivableMinor: 300n }, 'owner')).resolves.toEqual({ posted: 2 });
    await expect(ledger.applyCutover({ ...plan, totalReceivableMinor: 300n }, 'owner')).rejects.toThrow(/already been cut over/);
});

test('cutover refuses a ledger that already has entries for the business', async () => {
    const V = 'dirty';
    await ledger.ensureChartOfAccounts(V);
    await ledger.postEntry({
        businessId: V, entryDate: '2026-11-30', currency: 'INR', description: 'stray', sourceType: 'MANUAL', idempotencyKey: 'stray-entry-1',
        lines: [{ accountCode: '1010', debit: 1n, credit: 0n }, { accountCode: '3010', debit: 0n, credit: 1n }],
    }, 'x');
    await expect(ledger.applyCutover({ businessId: V, currency: 'INR', cutoverDate: '2026-12-01', entries: [],
        totalReceivableMinor: 0n, customersMigrated: 0, reportChecksum: 'c' }, 'owner')).rejects.toThrow(/already has ledger entries/);
});

test('Firestore says LIVE-less but ledger has no cutover: inconsistent states are surfaced, not papered over', async () => {
    const fs = new FakeFirestore();
    fs.addVendor('weird');
    const store = new FakeStore(fs);
    // Ledger has a cutover while Firestore state is none.
    await ledger.applyCutover({ businessId: 'weird', currency: 'INR', cutoverDate: '2026-12-01', entries: [],
        totalReceivableMinor: 0n, customersMigrated: 0, reportChecksum: 'c' }, 'owner');
    await expect(runCutover({ ...base, store, ledger, vendorId: 'weird', dryRun: false })).rejects.toThrow(/investigate/);
});

test('outbox/lock rules', () => {
    expect(customerRequiresOutbox({})).toBe(false); // LEDGER_OUTBOX_ENABLED unset in tests
    expect(customerRequiresOutbox({ ledgerTracked: true })).toBe(true);
    expect(customerRequiresOutbox({ ledgerTracked: 'yes' })).toBe(false);
    expect(vendorLedgerLocked({})).toBe(false);
    expect(vendorLedgerLocked(undefined)).toBe(false);
    expect(vendorLedgerLocked({ ledger: { state: 'LIVE' } })).toBe(true);
});
