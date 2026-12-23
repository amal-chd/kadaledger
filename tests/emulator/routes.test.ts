/**
 * Real route handlers against the Firestore emulator (P0-03).
 * Only authentication is mocked (to choose the calling vendor).
 */
jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { getJwtPayload } from '@/lib/auth';
import { POST as postTransaction } from '@/app/api/transactions/route';
import { DELETE as deleteCustomer } from '@/app/api/customers/[id]/route';
import { POST as postInvoice } from '@/app/api/invoices/route';
import { POST as importData } from '@/app/api/vendor/import-data/route';
import { POST as postBill } from '@/app/api/suppliers/bills/route';

const db = () => getFirestore();
let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

function asVendor(id: string) {
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: id, phone: '0' });
}

async function seedVendor(opts: { ledgerState?: string; customers?: Record<string, number> } = {}) {
    const vendorId = uid('v');
    await db().collection('vendors').doc(vendorId).set({
        businessName: 'Test', currency: 'INR', totalPending: 0, totalCustomers: 0,
        ...(opts.ledgerState ? { ledger: { state: opts.ledgerState } } : {}),
    });
    for (const [cid, balance] of Object.entries(opts.customers ?? { c1: 0 })) {
        await db().collection('vendors').doc(vendorId).collection('customers').doc(cid).set({
            id: cid, name: cid, balance,
            // After a snapshot (or for vendors already live) customers are ledger-tracked.
            ...(opts.ledgerState ? { ledgerTracked: true } : {}),
        });
    }
    asVendor(vendorId);
    return vendorId;
}

const txReq = (body: unknown, key?: string) => new Request('http://test/api/transactions', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) },
    body: JSON.stringify(body),
});

async function customer(vendorId: string, cid: string) {
    return (await db().doc(`vendors/${vendorId}/customers/${cid}`).get()).data();
}
async function count(path: string) {
    return (await db().collection(path).count().get()).data().count;
}

describe('POST /api/transactions', () => {
    test('credit writes both copies and moves both counters atomically', async () => {
        const v = await seedVendor();
        const res = await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: '250.50' }));
        expect(res.status).toBe(201);
        const body = await res.json();
        expect(body).toMatchObject({ type: 'CREDIT', amount: 250.5, amountMinor: '25050' });
        expect((await customer(v, 'c1'))!.balance).toBe(250.5);
        expect((await db().doc(`vendors/${v}`).get()).get('totalPending')).toBe(250.5);
        expect(await count(`vendors/${v}/customers/c1/transactions`)).toBe(1);
        expect(await count(`vendors/${v}/transactions`)).toBe(1);
    });

    test('a retried request with the same Idempotency-Key posts once', async () => {
        const v = await seedVendor();
        const key = uid('key');
        const a = await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 100 }, key));
        const b = await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 100 }, key));
        expect([a.status, b.status]).toEqual([201, 200]);
        expect((await b.json()).id).toBe(key);
        expect((await customer(v, 'c1'))!.balance).toBe(100);
        expect(await count(`vendors/${v}/customers/c1/transactions`)).toBe(1);
    });

    test('10 concurrent retries of one request increment the balance exactly once', async () => {
        const v = await seedVendor();
        const key = uid('burst');
        const results = await Promise.all(Array.from({ length: 10 }, () =>
            postTransaction(txReq({ customerId: 'c1', type: 'PAYMENT', amount: '40' }, key))));
        const statuses = results.map(r => r.status).sort();
        expect(statuses.filter(s => s === 201)).toHaveLength(1);
        expect(statuses.every(s => s === 200 || s === 201)).toBe(true);
        expect((await customer(v, 'c1'))!.balance).toBe(-40);
        expect(await count(`vendors/${v}/transactions`)).toBe(1);
    });

    test('10 simultaneous different credits on ONE customer all land', async () => {
        const v = await seedVendor({ ledgerState: 'LIVE' });
        const res = await Promise.all(Array.from({ length: 10 }, (_, i) =>
            postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: `${i + 1}.10` }, uid('same-cust')))));
        expect(res.map(r => r.status)).toEqual(Array(10).fill(201));
        expect((await customer(v, 'c1'))!.balance).toBeCloseTo(56, 6); // 1.1+2.1+…+10.1
        expect(await count(`vendors/${v}/ledger_outbox`)).toBe(10);
    });

    test('20 simultaneous credits across 5 customers of one vendor all land', async () => {
        const custs = { a: 0, b: 0, c: 0, d: 0, e: 0 };
        const v = await seedVendor({ ledgerState: 'LIVE', customers: custs });
        const ids = Object.keys(custs);
        const res = await Promise.all(Array.from({ length: 20 }, (_, i) =>
            postTransaction(txReq({ customerId: ids[i % 5], type: 'CREDIT', amount: '5' }, uid('many')))));
        expect(res.map(r => r.status)).toEqual(Array(20).fill(201));
        expect((await db().doc(`vendors/${v}`).get()).get('totalPending')).toBe(100);
        expect(await count(`vendors/${v}/ledger_outbox`)).toBe(20);
    });

    test('reusing a key for a different amount is refused and changes nothing', async () => {
        const v = await seedVendor();
        const key = uid('reuse');
        await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 10 }, key));
        const res = await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 11 }, key));
        expect(res.status).toBe(409);
        expect((await customer(v, 'c1'))!.balance).toBe(10);
    });

    test('missing customer → 404 and no documents written', async () => {
        const v = await seedVendor();
        const res = await postTransaction(txReq({ customerId: 'nobody', type: 'CREDIT', amount: 5 }));
        expect(res.status).toBe(404);
        expect(await count(`vendors/${v}/transactions`)).toBe(0);
        expect(await count(`vendors/${v}/customers/nobody/transactions`)).toBe(0);
        expect((await db().doc(`vendors/${v}`).get()).get('totalPending')).toBe(0);
    });

    test('invalid input → 400 and no documents written', async () => {
        const v = await seedVendor();
        for (const body of [
            { customerId: 'c1', type: 'DEBIT', amount: 5 },
            { customerId: 'c1', type: 'CREDIT', amount: -5 },
            { customerId: 'c1', type: 'CREDIT', amount: '1,000' },
        ]) {
            expect((await postTransaction(txReq(body))).status).toBe(400);
        }
        expect(await count(`vendors/${v}/transactions`)).toBe(0);
        expect((await customer(v, 'c1'))!.balance).toBe(0);
    });

    test('no outbox event for a customer that is not ledger-tracked', async () => {
        const v = await seedVendor();
        await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 5 }));
        expect(await count(`vendors/${v}/ledger_outbox`)).toBe(0);
    });

    test('ledger-tracked customer: outbox event is written in the same transaction', async () => {
        const v = await seedVendor({ ledgerState: 'CUTTING_OVER' });
        const res = await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: '99.99', date: '2026-11-20T19:00:00Z' }));
        const tx = await res.json();
        const ev = (await db().doc(`vendors/${v}/ledger_outbox/${tx.id}`).get()).data()!;
        expect(ev).toMatchObject({
            kind: 'KHATA', businessId: v, customerId: 'c1', type: 'CREDIT',
            amountMinor: '9999', currency: 'INR', status: 'PENDING', entryDate: '2026-11-21', // 00:30 IST
        });
    });
});

describe('customer creation', () => {
    test('a customer created after a cutover starts is ledger-tracked from birth', async () => {
        const { POST: createCustomer } = require('@/app/api/customers/route');
        const mk = () => createCustomer(new Request('http://test/api/customers', {
            method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: uid('new') }),
        }));
        await seedVendor();
        expect((await (await mk()).json()).ledgerTracked).toBeUndefined();
        await seedVendor({ ledgerState: 'CUTTING_OVER' });
        expect((await (await mk()).json()).ledgerTracked).toBe(true);
    });
});

describe('writers that bypass the ledger are refused for ledger vendors (invoices are covered below)', () => {
    test('bulk import → 409', async () => {
        const v = await seedVendor({ ledgerState: 'CUTTING_OVER' });
        const res = await importData(new Request('http://test/api/vendor/import-data', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ customers: [{ name: 'Sneaky', balance: 5000 }] }),
        }));
        expect(res.status).toBe(409);
        expect(await count(`vendors/${v}/customers`)).toBe(1);
    });

    test('deleting a customer who owes money → 409; once settled → 204 and gone', async () => {
        const v = await seedVendor({ ledgerState: 'LIVE', customers: { c1: 0 } });
        await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 30 }));
        const del = () => deleteCustomer(new Request('http://test', { method: 'DELETE' }), { params: Promise.resolve({ id: 'c1' }) });

        expect((await del()).status).toBe(409);
        expect(await customer(v, 'c1')).toBeDefined();

        await postTransaction(txReq({ customerId: 'c1', type: 'PAYMENT', amount: 30 }));
        const ok = await del();
        expect(ok.status).toBe(204);
        expect(await customer(v, 'c1')).toBeUndefined();
        expect(await count(`vendors/${v}/customers/c1/transactions`)).toBe(0);
        // The ledger events for this customer remain, as they must.
        expect(await count(`vendors/${v}/ledger_outbox`)).toBe(2);
    });
});

describe('POST /api/invoices', () => {
    const invReq = (body: unknown, key?: string) => new Request('http://test/api/invoices', {
        method: 'POST',
        headers: { 'content-type': 'application/json', ...(key ? { 'idempotency-key': key } : {}) },
        body: JSON.stringify(body),
    });
    const gstInvoice = {
        customerId: 'c1', issueDate: '2026-12-02',
        lines: [
            { description: 'Rice 25kg', quantity: '2', unitPrice: '1250.00', taxRatePercentage: '5' },
            { description: 'Oil', quantity: '1.5', unitPrice: '199.99', discount: '10', taxRatePercentage: '18' },
        ],
    };
    // 2×1250 = 2500.00 net, tax 125.00; 1.5×199.99 = 299.985 → 299.99, −10 = 289.99, tax 52.1982 → 52.20
    const expectedTotal = 2967.19; // exact: 2500.00 + 125.00 + 289.99 + 52.20

    test('legacy vendor: invoice, history entry, balance, totalPending and legacy journal in one write', async () => {
        const v = await seedVendor();
        const res = await postInvoice(invReq(gstInvoice));
        expect(res.status).toBe(201);
        const inv = await res.json();
        expect(inv).toMatchObject({ totalAmount: 2967.19, totalAmountMinor: '296719', taxAmount: 177.2 });
        expect((await customer(v, 'c1'))!.balance).toBeCloseTo(expectedTotal, 6);
        expect((await db().doc(`vendors/${v}`).get()).get('totalPending')).toBeCloseTo(expectedTotal, 6);
        const hist = (await db().doc(`vendors/${v}/customers/c1/transactions/${inv.id}`).get()).data()!;
        expect(hist).toMatchObject({ type: 'CREDIT', source: 'INVOICE', amountMinor: '296719' });
        expect(await count(`vendors/${v}/journal_entries`)).toBe(1);
        expect(await count(`vendors/${v}/ledger_outbox`)).toBe(0);
    });

    test('ledger-tracked customer: JOURNAL outbox event with the tax split, no legacy journal', async () => {
        const v = await seedVendor({ ledgerState: 'LIVE' });
        const inv = await (await postInvoice(invReq(gstInvoice))).json();
        const ev = (await db().doc(`vendors/${v}/ledger_outbox/invoice_${inv.id}`).get()).data()!;
        expect(ev).toMatchObject({ kind: 'JOURNAL', sourceType: 'INVOICE', customerId: 'c1', status: 'PENDING', entryDate: '2026-12-02' });
        const byAccount = Object.fromEntries(ev.lines.map((l: any) => [l.accountCode, l]));
        expect(byAccount['1200']).toMatchObject({ debit: '296719', partyId: 'c1' });
        expect(byAccount['4010'].credit).toBe('278999');
        expect(byAccount['2110'].credit).toBe('17720');
        expect(await count(`vendors/${v}/journal_entries`)).toBe(0);
    });

    test('retry with the same key → 200, one invoice, one increment; different invoice same key → 409', async () => {
        const v = await seedVendor();
        const key = uid('inv');
        expect((await postInvoice(invReq(gstInvoice, key))).status).toBe(201);
        expect((await postInvoice(invReq(gstInvoice, key))).status).toBe(200);
        expect((await postInvoice(invReq({ ...gstInvoice, lines: [gstInvoice.lines[0]] }, key))).status).toBe(409);
        expect(await count(`vendors/${v}/invoices`)).toBe(1);
        expect((await customer(v, 'c1'))!.balance).toBeCloseTo(expectedTotal, 6);
    });

    test('bad lines are rejected with a reason and write nothing', async () => {
        const v = await seedVendor();
        for (const [line, reason] of [
            [{ quantity: '0', unitPrice: '10' }, /quantity/],
            [{ quantity: '1.2345', unitPrice: '10' }, /quantity/],
            [{ quantity: '1', unitPrice: '1,000' }, /Invalid decimal/],
            [{ quantity: '1', unitPrice: '-5' }, /negative/],
            [{ quantity: '1', unitPrice: '10', taxRatePercentage: '150' }, /tax rate/],
        ] as const) {
            const res = await postInvoice(invReq({ customerId: 'c1', lines: [line] }));
            expect(res.status).toBe(400);
            expect((await res.json()).error).toMatch(reason);
        }
        expect((await postInvoice(invReq({ customerId: 'c1', lines: [{ quantity: '1', unitPrice: '10', discount: '50' }] }))).status).toBe(400); // total 0
        expect((await postInvoice(invReq({ customerId: 'ghost', lines: [{ unitPrice: '10' }] }))).status).toBe(404);
        expect(await count(`vendors/${v}/invoices`)).toBe(0);
        expect((await customer(v, 'c1'))!.balance).toBe(0);
    });
});

describe('POST /api/suppliers/bills', () => {
    test('records a bill (this write failed for every bill before the undefined-field fix)', async () => {
        const v = await seedVendor();
        await db().doc(`vendors/${v}/suppliers/s1`).set({ id: 's1', name: 'Wholesaler', currentPayable: 0 });
        const res = await postBill(new Request('http://test/api/suppliers/bills', {
            method: 'POST', headers: { 'content-type': 'application/json' },
            body: JSON.stringify({ supplierId: 's1', billNumber: 'B-1', amount: '4500.50' }),
        }));
        expect(res.status).toBe(201);
        expect((await db().doc(`vendors/${v}/suppliers/s1`).get()).get('currentPayable')).toBe(4500.5);
        const je = (await db().collection(`vendors/${v}/journal_entries`).get()).docs[0].data();
        expect(je.totalAmount).toBe('450050');
        // The supplier's khata shows the bill, so its history adds up to what is owed.
        const entries = (await db().collection(`vendors/${v}/suppliers/s1/entries`).get()).docs.map((d) => d.data());
        expect(entries).toHaveLength(1);
        expect(entries[0]).toMatchObject({ type: 'PURCHASE', amount: 4500.5, description: 'Bill B-1' });
    });
});

describe('DELETE /api/customers/:id (non-ledger vendors)', () => {
    const del = () => deleteCustomer(new Request('http://test', { method: 'DELETE' }), { params: Promise.resolve({ id: 'c1' }) });

    test('a customer with a balance cannot be deleted', async () => {
        const v = await seedVendor();
        await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 30 }));
        expect((await del()).status).toBe(409);
        expect(await customer(v, 'c1')).toBeDefined();
    });

    test('a settled customer is removed but the business retains both financial entries without the contact snapshot', async () => {
        const v = await seedVendor();
        await postTransaction(txReq({ customerId: 'c1', type: 'CREDIT', amount: 30 }));
        await postTransaction(txReq({ customerId: 'c1', type: 'PAYMENT', amount: 30 }));
        expect(await count(`vendors/${v}/transactions`)).toBe(2);
        expect((await del()).status).toBe(204);
        expect(await customer(v, 'c1')).toBeUndefined();
        expect(await count(`vendors/${v}/customers/c1/transactions`)).toBe(0);
        const history = await db().collection(`vendors/${v}/transactions`).get();
        expect(history.size).toBe(2);
        expect(history.docs.map(d => d.get('type')).sort()).toEqual(['CREDIT', 'PAYMENT']);
        for (const row of history.docs) expect(row.data()).toMatchObject({
            amountMinor: '3000', customerId: 'c1', customer: null, customerRemoved: true,
        });
    });
});
