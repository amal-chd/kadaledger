/**
 * End-to-end cutover on the Firestore emulator + Postgres (PGlite), with the
 * real POST /api/transactions handler writing concurrently throughout.
 */
jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import type { PGlite } from '@electric-sql/pglite';
import { getJwtPayload } from '@/lib/auth';
import { POST as postTransaction } from '@/app/api/transactions/route';
import { POST as postInvoice } from '@/app/api/invoices/route';
import { createTestLedgerDb } from '../helpers/pglite-db';
import { LedgerService } from '@/lib/ledger/ledger-service';
import { runCutover } from '@/lib/ledger/cutover';
import { FirestoreCutoverStore } from '@/lib/ledger/cutover-firestore';
import { relayPendingOutbox } from '@/lib/ledger/relay-firestore';
import { parseDecimalToMinor } from '@/lib/accounting/money';

const db = () => getFirestore();
let pg: PGlite;
let ledger: LedgerService;

beforeAll(async () => {
    const t = await createTestLedgerDb();
    pg = t.pg;
    ledger = new LedgerService(t.db);
});
afterAll(async () => { await pg.close(); });

const CUSTOMERS = ['alpha', 'bravo', 'charlie', 'delta', 'echo'];

async function seed(vendorId: string) {
    await db().doc(`vendors/${vendorId}`).set({ businessName: 'E2E', currency: 'INR', totalPending: 0, totalCustomers: CUSTOMERS.length });
    for (const c of CUSTOMERS) {
        await db().doc(`vendors/${vendorId}/customers/${c}`).set({ id: c, name: c, phoneNumber: '9000000000', balance: 0 });
    }
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: vendorId, phone: '0' });
}

let n = 0;
async function khata(customerId: string, type: 'CREDIT' | 'PAYMENT', amount: string) {
    const res = await postTransaction(new Request('http://test/api/transactions', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': `e2e-key-${++n}-${customerId}` },
        body: JSON.stringify({ customerId, type, amount }),
    }));
    if (res.status !== 201) throw new Error(`khata write failed: ${res.status} ${await res.text()}`);
}

async function invoice(customerId: string, i: number) {
    const res = await postInvoice(new Request('http://test/api/invoices', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'idempotency-key': `e2e-inv-${++n}-${customerId}` },
        body: JSON.stringify({ customerId, lines: [{ quantity: '1.5', unitPrice: `${10 + (i % 5)}.99`, taxRatePercentage: '18' }] }),
    }));
    if (res.status !== 201) throw new Error(`invoice failed: ${res.status} ${await res.text()}`);
}

/** A steady stream of credits, payments and GST invoices across all customers until `stop` is set. */
async function traffic(stop: { done: boolean }) {
    let i = 0;
    while (!stop.done) {
        const c = CUSTOMERS[i % CUSTOMERS.length];
        if (i % 4 === 3) await invoice(c, i);
        else await khata(c, i % 3 === 0 ? 'PAYMENT' : 'CREDIT', `${(i % 9) + 1}.${(i * 7) % 100 < 10 ? '0' : ''}${(i * 7) % 100}`);
        i++;
    }
    return i;
}

async function relayUntilQuiet() {
    for (let i = 0; i < 10; i++) {
        const r = await relayPendingOutbox(db(), ledger, { limit: 500, now: new Date(Date.now() + 1000) });
        if (r.scanned === 0) return;
    }
    throw new Error('relay did not drain');
}

async function assertConsistent(vendorId: string) {
    const ledgerBalances = await ledger.customerBalances(vendorId);
    for (const c of CUSTOMERS) {
        const fsBalance = (await db().doc(`vendors/${vendorId}/customers/${c}`).get()).get('balance');
        expect({ c, minor: ledgerBalances.get(c) ?? 0n }).toEqual({ c, minor: parseDecimalToMinor(fsBalance, 2, 'half-even') });
    }
    const outbox = await db().collection(`vendors/${vendorId}/ledger_outbox`).get();
    const statuses = outbox.docs.map(d => d.get('status'));
    expect(statuses.filter(s => s !== 'POSTED' && s !== 'INCLUDED_IN_OPENING')).toEqual([]);
    expect((await ledger.trialBalance(vendorId)).balanced).toBe(true);
    return { posted: statuses.filter(s => s === 'POSTED').length, included: statuses.filter(s => s === 'INCLUDED_IN_OPENING').length };
}

test('cutover under concurrent Khata traffic: ledger equals Firestore for every customer', async () => {
    const V = `e2e_${Date.now().toString(36)}`;
    await seed(V);

    // Pre-cutover history (no outbox: vendor hasn't started a cutover).
    for (const c of CUSTOMERS) {
        await khata(c, 'CREDIT', '1000.00');
        await khata(c, 'PAYMENT', '125.75');
    }
    expect((await db().collection(`vendors/${V}/ledger_outbox`).get()).size).toBe(0);

    // Cutover with writes landing concurrently, through every phase.
    const stop = { done: false };
    const trafficRun = traffic(stop);
    const store = new FirestoreCutoverStore(db());
    const result = await runCutover({ store, ledger, vendorId: V, cutoverDate: '2026-12-01', performedBy: 'e2e', dryRun: false });
    const moreWrites = Array.from({ length: 10 }, (_, i) => khata(CUSTOMERS[i % 5], 'CREDIT', '3.33'));
    await Promise.all(moreWrites);
    stop.done = true;
    const writesDuring = await trafficRun;

    expect(result.status).toBe('LIVE');
    expect((await db().doc(`vendors/${V}`).get()).get('ledger.state')).toBe('LIVE');
    expect(writesDuring).toBeGreaterThan(0);

    await relayUntilQuiet();
    const { posted, included } = await assertConsistent(V);
    expect(posted).toBeGreaterThan(0); // events after the snapshot were relayed
    console.log(`[e2e] writes during cutover: ${writesDuring}, posted by relay: ${posted}, included in openings: ${included}`);

    // Re-running is a no-op.
    expect(await runCutover({ store, ledger, vendorId: V, cutoverDate: '2026-12-01', performedBy: 'e2e', dryRun: false }))
        .toEqual({ status: 'ALREADY_LIVE' });
});

test('relay crash after posting but before marking: re-relay is a harmless replay', async () => {
    const V = `e2e_replay_${Date.now().toString(36)}`;
    await seed(V);
    await runCutover({ store: new FirestoreCutoverStore(db()), ledger, vendorId: V, cutoverDate: '2026-12-01', performedBy: 'e2e', dryRun: false });
    await khata('alpha', 'CREDIT', '50');
    await relayUntilQuiet();

    // Simulate the crash: the doc is still PENDING although the ledger has the entry.
    const doc = (await db().collection(`vendors/${V}/ledger_outbox`).get()).docs[0];
    await doc.ref.update({ status: 'PENDING', nextAttemptAt: new Date(0) });
    await relayUntilQuiet();

    expect(await ledger.customerBalance(V, 'alpha')).toBe(5000n);
    await assertConsistent(V);
});

test('dry run against Firestore writes nothing', async () => {
    const V = `e2e_dry_${Date.now().toString(36)}`;
    await seed(V);
    await khata('bravo', 'CREDIT', '10');
    const before = (await db().doc(`vendors/${V}`).get()).data();
    const r = await runCutover({ store: new FirestoreCutoverStore(db()), ledger, vendorId: V, cutoverDate: '2026-12-01', performedBy: 'e2e', dryRun: true });
    expect(r.status).toBe('DRY_RUN');
    expect((await db().doc(`vendors/${V}`).get()).data()).toEqual(before);
    expect(await ledger.hasCutover(V)).toBe(false);
});

test('with the outbox enabled before cutover: pre-snapshot events are included, never double-counted', async () => {
    process.env.LEDGER_OUTBOX_ENABLED = 'true';
    try {
        const V = `e2e_early_${Date.now().toString(36)}`;
        await seed(V);
        for (const c of CUSTOMERS) await khata(c, 'CREDIT', '200.00'); // events PENDING, waiting for cutover
        const stop = { done: false };
        const trafficRun = traffic(stop);
        const r = await runCutover({ store: new FirestoreCutoverStore(db()), ledger, vendorId: V, cutoverDate: '2026-12-01', performedBy: 'e2e', dryRun: false });
        stop.done = true;
        const during = await trafficRun;
        expect(r.status).toBe('LIVE');
        await relayUntilQuiet();
        const { posted, included } = await assertConsistent(V);
        expect(included).toBeGreaterThanOrEqual(CUSTOMERS.length);
        console.log(`[e2e-early] writes during cutover: ${during}, posted: ${posted}, included: ${included}`);
    } finally {
        delete process.env.LEDGER_OUTBOX_ENABLED;
    }
});
