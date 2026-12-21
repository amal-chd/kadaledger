/**
 * Supplier khata, entry reversal (undo), due dates, credit limits and UPI ID —
 * real route handlers on the Firestore emulator.
 */
jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { getJwtPayload } from '@/lib/auth';
import { POST as postTransaction } from '@/app/api/transactions/route';
import { POST as reverseTx } from '@/app/api/transactions/[id]/reverse/route';
import { PATCH as patchCustomer, GET as getCustomer } from '@/app/api/customers/[id]/route';
import { POST as createSupplier } from '@/app/api/suppliers/route';
import { GET as getSupplier, DELETE as deleteSupplier, PATCH as patchSupplier } from '@/app/api/suppliers/[id]/route';
import { POST as supplierEntry } from '@/app/api/suppliers/[id]/entries/route';
import { POST as reverseSupplierEntry } from '@/app/api/suppliers/[id]/entries/[entryId]/reverse/route';
import { PATCH as patchProfile, GET as getProfile } from '@/app/api/vendor/profile/route';

const db = () => getFirestore();
let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const json = (url: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
    new Request(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const p = <T extends object>(v: T) => ({ params: Promise.resolve(v) });

async function vendor(opts: { tracked?: boolean } = {}) {
    const v = uid('v');
    await db().doc(`vendors/${v}`).set({ businessName: 'Shop', currency: 'INR', totalPending: 0, ...(opts.tracked ? { ledger: { state: 'LIVE' } } : {}) });
    await db().doc(`vendors/${v}/customers/c1`).set({ id: 'c1', name: 'Asha', balance: 0, ...(opts.tracked ? { ledgerTracked: true } : {}) });
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: v, phone: '0' });
    return v;
}
const balance = async (v: string) => (await db().doc(`vendors/${v}/customers/c1`).get()).get('balance');

describe('undo a customer entry (reversal)', () => {
    async function credit(v: string, amount: string) {
        const res = await postTransaction(json('http://t/api/transactions', { customerId: 'c1', type: 'CREDIT', amount }, { 'idempotency-key': uid('k') }));
        return (await res.json()).id as string;
    }
    const undo = (id: string, body: object = { customerId: 'c1' }) => reverseTx(json(`http://t/api/transactions/${id}/reverse`, body), p({ id }));

    test('posts the opposite entry, links both, restores the balance; repeat is idempotent', async () => {
        const v = await vendor();
        const id = await credit(v, '150.25');
        expect(await balance(v)).toBe(150.25);
        const res = await undo(id, { customerId: 'c1', reason: 'entered twice' });
        expect(res.status).toBe(201);
        const rev = await res.json();
        expect(rev).toMatchObject({ type: 'PAYMENT', amountMinor: '15025', reversalOf: id });
        expect(rev.description).toMatch(/Reversal of .*entered twice/);
        expect(await balance(v)).toBe(0);
        expect((await db().doc(`vendors/${v}/customers/c1/transactions/${id}`).get()).get('reversedBy')).toBe(rev.id);
        expect((await db().doc(`vendors/${v}/transactions/${rev.id}`).get()).exists).toBe(true);
        expect((await db().doc(`vendors/${v}`).get()).get('totalPending')).toBe(0);
        // Repeat → same reversal, balance unchanged.
        expect((await undo(id)).status).toBe(200);
        expect(await balance(v)).toBe(0);
    });

    test('a reversal cannot be reversed; invoices and missing entries are refused', async () => {
        const v = await vendor();
        const id = await credit(v, '10');
        const rev = await (await undo(id)).json();
        expect((await undo(rev.id)).status).toBe(409);
        await db().doc(`vendors/${v}/customers/c1/transactions/inv1`).set({ id: 'inv1', type: 'CREDIT', amount: 5, source: 'INVOICE' });
        expect((await undo('inv1')).status).toBe(409);
        expect((await undo('nope')).status).toBe(404);
        expect((await undo(id, { customerId: 'ghost' })).status).toBe(404);
    });

    test('ledger-tracked customer: the reversal also corrects the ledger via an opposite outbox event', async () => {
        const v = await vendor({ tracked: true });
        const id = await credit(v, '99');
        const rev = await (await undo(id)).json();
        const ev = (await db().doc(`vendors/${v}/ledger_outbox/${rev.id}`).get()).data()!;
        expect(ev).toMatchObject({ kind: 'KHATA', type: 'PAYMENT', amountMinor: '9900', status: 'PENDING' });
    });
});

describe('supplier khata', () => {
    test('create, purchase, pay, retry, undo, delete rules', async () => {
        const v = await vendor();
        const created = await (await createSupplier(json('http://t/api/suppliers', { name: 'Wholesale Traders', phoneNumber: '+91 98460-00000' }))).json();
        expect(created).toMatchObject({ currency: 'INR', currentPayable: 0, phoneNumber: '+919846000000' });
        const sid = created.id;
        const entry = (body: object, key = uid('k')) => supplierEntry(json(`http://t/api/suppliers/${sid}/entries`, body, { 'idempotency-key': key }), p({ id: sid }));
        const payable = async () => (await db().doc(`vendors/${v}/suppliers/${sid}`).get()).get('currentPayable');

        const key = uid('k');
        const first = await entry({ type: 'PURCHASE', amount: '5000.50', description: 'Rice 10 bags' }, key);
        expect(first.status).toBe(201);
        expect((await entry({ type: 'PURCHASE', amount: '5000.50' }, key)).status).toBe(200); // retry
        expect((await entry({ type: 'PURCHASE', amount: '1' }, key)).status).toBe(409);       // key reuse
        expect(await payable()).toBe(5000.5);
        expect((await entry({ type: 'PAYMENT', amount: '2000' })).status).toBe(201);
        expect(await payable()).toBe(3000.5);
        expect((await db().doc(`vendors/${v}`).get()).get('totalPayable')).toBe(3000.5);

        for (const bad of [{ type: 'CREDIT', amount: '1' }, { type: 'PURCHASE', amount: '-1' }, { type: 'PURCHASE', amount: '1,000' }]) {
            expect((await entry(bad)).status).toBe(400);
        }

        const detail = await (await getSupplier(new Request(`http://t/api/suppliers/${sid}?limit=10`), p({ id: sid }))).json();
        expect(detail.entries).toHaveLength(2);
        expect(detail.entries[1]).toMatchObject({ type: 'PURCHASE', amountMinor: '500050' });

        // Undo the purchase → payable goes negative (advance paid to supplier); history keeps both.
        const purchaseId = (await first.json()).id;
        const rev = await reverseSupplierEntry(json('http://t/r', {}), p({ id: sid, entryId: purchaseId }));
        expect(rev.status).toBe(201);
        expect(await payable()).toBe(-2000);

        expect((await deleteSupplier(new Request('http://t'), p({ id: sid }))).status).toBe(409);
        await entry({ type: 'PURCHASE', amount: '2000' });
        expect((await deleteSupplier(new Request('http://t'), p({ id: sid }))).status).toBe(204);
    });

    test('due date on a supplier is validated', async () => {
        await vendor();
        const sid = (await (await createSupplier(json('http://t/api/suppliers', { name: 'S' }))).json()).id;
        expect((await patchSupplier(json('http://t', { dueDate: '2026-12-05' }, {}, 'PATCH'), p({ id: sid }))).status).toBe(200);
        expect((await patchSupplier(json('http://t', { dueDate: '05/12/2026' }, {}, 'PATCH'), p({ id: sid }))).status).toBe(400);
    });
});

describe('customer due date, credit limit, history limit; business UPI ID', () => {
    test('due date and credit limit are validated and stored exactly', async () => {
        const v = await vendor();
        const patch = (body: object) => patchCustomer(json('http://t', body, {}, 'PATCH'), p({ id: 'c1' }));
        expect((await patch({ dueDate: '2026-12-01', creditLimit: '2500.50' })).status).toBe(200);
        const c = (await db().doc(`vendors/${v}/customers/c1`).get()).data()!;
        expect(c).toMatchObject({ dueDate: '2026-12-01', creditLimit: 2500.5 });
        expect((await patch({ dueDate: 'tomorrow' })).status).toBe(400);
        expect((await patch({ creditLimit: '1,000' })).status).toBe(400);
        expect((await patch({ creditLimit: -5 })).status).toBe(400);
        expect((await patch({ dueDate: null, creditLimit: null })).status).toBe(200);
        expect((await db().doc(`vendors/${v}/customers/c1`).get()).get('dueDate')).toBeNull();
    });

    test('?limit returns full history for statements', async () => {
        const v = await vendor();
        const batch = db().batch();
        for (let i = 0; i < 30; i++) {
            batch.set(db().doc(`vendors/${v}/customers/c1/transactions/t${i}`), { id: `t${i}`, type: 'CREDIT', amount: 1, date: new Date(Date.now() - i * 1000) });
        }
        await batch.commit();
        const res = await getCustomer(new Request('http://t/api/customers/c1?limit=1000'), p({ id: 'c1' }));
        expect((await res.json()).transactions).toHaveLength(30);
        const def = await getCustomer(new Request('http://t/api/customers/c1'), p({ id: 'c1' }));
        expect((await def.json()).transactions).toHaveLength(20);
    });

    test('UPI ID is validated, saved and returned by the profile', async () => {
        await vendor();
        expect((await patchProfile(json('http://t', { upiId: 'not a vpa' }, {}, 'PATCH'))).status).toBe(400);
        const ok = await patchProfile(json('http://t', { upiId: 'demokirana@okaxis' }, {}, 'PATCH'));
        expect(ok.status).toBe(200);
        const body = await ok.json();
        expect(body).toMatchObject({ upiId: 'demokirana@okaxis' });
        expect(body.password).toBeUndefined();
        expect((await (await getProfile(new Request('http://t'))).json()).upiId).toBe('demokirana@okaxis');
    });
});
