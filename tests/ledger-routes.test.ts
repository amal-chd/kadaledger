import { GET as home } from '@/app/api/vendor/dashboard/route';
import { LedgerStore } from './helpers/ledger-store';
import { NextRequest } from 'next/server';
import { POST as postEntry, GET as recent } from '@/app/api/transactions/route';
import { POST as undo } from '@/app/api/transactions/[id]/reverse/route';
import { POST as report } from '@/app/api/transactions/report/route';
import { POST as addInvoice } from '@/app/api/invoices/route';
import { POST as cancel } from '@/app/api/invoices/[id]/cancel/route';
import { POST as bill } from '@/app/api/suppliers/bills/route';
import { DELETE as remove } from '@/app/api/customers/[id]/route';
import { PATCH as bulk } from '@/app/api/admin/vendors/bulk/route';
import { reversePartyEntry } from '@/lib/ledger/party-entries';
import { closeVendor } from '@/lib/vendor-closure';
import { issueVendorToken, sessionAllowed } from '@/lib/vendor-session';
import { getJwtSecret } from '@/lib/jwt-secret';
import jwt from 'jsonwebtoken';

let mockStore: LedgerStore;
let mockUser: string | null;
jest.mock('@/lib/auth', () => ({ getJwtPayload: async () => mockUser ? { sub: mockUser } : null }));
jest.mock('@/lib/firebase-admin', () => ({
    firebaseAdmin: { firestore: () => mockStore }, isDatabaseConfigured: () => true,
}));

const v = 'vendors/shop', c = v + '/customers/c1';
const headers = { 'content-type': 'application/json', 'x-timezone': 'Asia/Kolkata' };
const req = (body: object, key?: string) => new Request('http://localhost/api', {
    method: 'POST', headers: { ...headers, ...(key && { 'idempotency-key': key }) }, body: JSON.stringify(body),
});
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const post = (key: string, amount = '0.10', more = {}) => postEntry(req({
    customerId: 'c1', type: 'CREDIT', amount, date: '2026-02-02T12:00:00Z', ...more,
}, key));
const del = () => remove(new Request('http://localhost/api', { method: 'DELETE' }), params('c1'));
const data = (path: string) => mockStore.rows.get(path);
beforeEach(() => {
    mockStore = new LedgerStore();
    mockUser = 'shop';
    mockStore.rows.set(v, { currency: 'INR', businessName: 'Demo', timezone: 'Asia/Kolkata' });
    mockStore.rows.set(c, { id: 'c1', name: 'A', balance: 0 });
    mockStore.rows.set(v + '/customers/c2', { name: 'B', balance: 0 });
});

test('a retry does not repost and a changed customer or amount cannot take the mirror', async () => {
    expect((await post('action_1')).status).toBe(201);
    expect((await post('action_1')).status).toBe(200);
    expect((await post('action_1', '1')).status).toBe(409);
    expect((await post('action_1', '0.10', { description: 'Another entry' })).status).toBe(409);
    expect((await post('action_1', '0.10', { customerId: 'c2' })).status).toBe(409);
    expect((await post('action_1', '0.10', { date: '2026-02-01' })).status).toBe(409);
    expect(data(c)).toMatchObject({ balanceMinor: '10', balance: 0.1 });
    expect(data(v + '/customers/c2')?.balance).toBe(0);
    expect(data(v + '/transactions/action_1')).toEqual(data(c + '/transactions/action_1'));
});

test('customer deletion blocks debts, advances and damaged mirrors, then preserves settled history', async () => {
    await post('credit01');
    expect((await del()).status).toBe(409);
    await post('payment1', '0.30', { type: 'PAYMENT' });
    expect((await del()).status).toBe(409);
    await post('credit02', '0.20');
    expect(data(c)?.balanceMinor).toBe('0');
    const copy = v + '/transactions/credit01';
    const original = data(copy)!;
    mockStore.rows.set(copy, { ...original, amountMinor: '20' });
    expect((await del()).status).toBe(409);
    mockStore.rows.set(copy, original);
    expect((await del()).status).toBe(204);
    expect(data(c)).toBeUndefined();
    expect(data(copy)).toMatchObject({ customer: null, customerRemoved: true, amountMinor: '10' });
    expect(data(v + '/transactions/payment1')?.amountMinor).toBe('30');
    expect(data(v + '/transactions/credit02')?.amountMinor).toBe('20');
});

test('invalid dates, invalid limits and access to a different shop fail before writing', async () => {
    expect((await post('action_1', '1', { date: '2026-02-29' })).status).toBe(400);
    expect((await recent(new Request('http://localhost/api?limit=0'))).status).toBe(400);
    mockStore.rows.set('vendors/elsewhere', { currency: 'JPY' });
    mockUser = 'elsewhere';
    expect((await post('action_1', '1')).status).toBe(404);
    mockUser = null;
    expect((await post('action_1')).status).toBe(401);
    expect(data(c)?.balance).toBe(0);
});

test('undo is idempotent and a later reversal restates the prior period with history intact', async () => {
    await post('action_1');
    const reverse = () => undo(req({ customerId: 'c1' }), params('action_1'));
    expect((await reverse()).status).toBe(201);
    expect((await reverse()).status).toBe(200);
    expect((await undo(req({ customerId: 'c1' }), params('rev_action_1'))).status).toBe(409);
    expect(data(c)?.balanceMinor).toBe('0');
    const run = (more = {}) => report(new NextRequest('http://localhost/api', { method: 'POST', headers,
        body: JSON.stringify({ startDate: '2026-02-02', endDate: '2026-02-02', ...more }) }));
    const res = await run();
    expect(res.status).toBe(200);
    expect((await res.json()).summary).toMatchObject({ count: 0, rowCount: 1, totalCreditMinor: '0', totalPaymentMinor: '0' });
    expect((await run({ comparePrevious: true })).status).toBe(403);
    expect((await run({ startDate: '2026-02-03' })).status).toBe(400);
});

test('bills deduplicate, reject changes and reverse the payable and journal exactly once', async () => {
    const supplier = v + '/suppliers/s1';
    mockStore.rows.set(supplier, { currentPayable: 0 });
    const save = (amount = '4500.50') => bill(req({ supplierId: 's1', billNumber: 'B-1', amount, billDate: '2026-02-02' }));
    const first = await save();
    expect(first.status).toBe(201);
    const { id, journalEntryId } = await first.json();
    expect((await save()).status).toBe(200);
    expect((await save('4501')).status).toBe(409);
    expect(data(supplier)?.currentPayableMinor).toBe('450050');
    const reverse = () => reversePartyEntry({ db: mockStore as any, vendorRef: mockStore.doc(v) as any,
        kind: 'supplier', partyId: 's1', entryId: id, currency: 'INR' });
    expect((await reverse()).status).toBe(201);
    expect((await reverse()).status).toBe(200);
    expect(data(supplier)?.currentPayableMinor).toBe('0');
    expect(data(v + '/supplier_bills/' + id)?.status).toBe('CANCELLED');
    const lines = data(v + '/journal_entries/' + journalEntryId)?.lines;
    const reversal = data(v + '/journal_entries/rev_' + journalEntryId)?.lines;
    expect(reversal).toEqual(lines.map((line: any) => ({ ...line, debit: line.credit, credit: line.debit })));
});

test('mixed inventory and service invoice cancellation restores only the original stock movement', async () => {
    mockStore.rows.set(v + '/items/product', { name: 'Product', trackStock: true, stockMilli: 3000 });
    mockStore.rows.set(v + '/items/service', { name: 'Service', trackStock: false, stockMilli: 0 });
    const save = (description = 'Work') => addInvoice(req({
        customerId: 'c1', issueDate: '2026-02-02', lines: [
            { itemId: 'product', description: 'Goods', quantity: '2', unitPrice: '1.50' },
            { itemId: 'service', description, quantity: '1', unitPrice: '5' },
        ],
    }, 'invoice1'));
    const res = await save();
    expect(res.status).toBe(201);
    const { id } = await res.json();
    expect((await save()).status).toBe(200);
    expect((await save('Different service')).status).toBe(409);
    expect(data(c)?.balanceMinor).toBe('800');
    expect(data(v + '/items/product')?.stockMilli).toBe(1000);
    const revoke = () => cancel(req({ reason: 'Wrong order' }), params(id));
    const movementPath = v + '/stock_movements/' + id + '_L0';
    const movement = data(movementPath)!;
    mockStore.rows.delete(movementPath);
    expect((await revoke()).status).toBe(409);
    expect(data(c)?.balanceMinor).toBe('800');
    mockStore.rows.set(movementPath, movement);
    expect((await revoke()).status).toBe(201);
    expect((await revoke()).status).toBe(200);
    expect(data(v + '/items/product')?.stockMilli).toBe(3000);
    expect(data(v + '/items/service')?.stockMilli).toBe(0);
    expect(data(c)?.balanceMinor).toBe('0');
});

test('bulk controls require admin, reject bad input and keep suspensions across grants', async () => {
    const admin = jwt.sign({ sub: 'admin', role: 'ADMIN' }, getJwtSecret());
    const change = (value: string, action = 'SET_STATUS', vendorIds = ['shop'], token = admin) =>
        bulk(new Request('http://localhost/api', { method: 'PATCH',
            headers: { ...headers, authorization: 'Bearer ' + token }, body: JSON.stringify({ vendorIds, action, value }) }));
    expect((await change('ACTIVE', 'SET_STATUS', ['shop'], issueVendorToken('shop', {}))).status).toBe(401);
    expect((await change('typo')).status).toBe(400);
    expect((await change('SUSPENDED', 'SET_STATUS', ['shop', 'shop'])).status).toBe(400);
    expect((await change('SUSPENDED')).status).toBe(200);
    expect((await change('MONTHLY', 'SET_PLAN')).status).toBe(200);
    expect(data(v)?.planStatus).toBe('SUSPENDED');
    expect(sessionAllowed(data(v), 1)).toBe(false);
    expect((await change('ACTIVE')).status).toBe(200);
    expect(sessionAllowed(data(v), 0)).toBe(false);
    expect(sessionAllowed(data(v), 1)).toBe(true);
    expect([...mockStore.rows.keys()].filter(k => k.startsWith('admin_audit/'))).toHaveLength(3);
});

test('account closure removes owned links and revokes access without silently purging finance data', async () => {
    mockStore.rows.set(v, { phoneSearchKey: '9000000000', sessionVersion: 2 });
    mockStore.rows.set('phone_index/9000000000', { vendorId: 'other' });
    mockStore.rows.set('devices/token', { vendorId: 'shop' });
    mockStore.rows.set('auth_identities/link', { vendorId: 'shop' });
    expect(await closeVendor(mockStore as any, 'shop', 'VENDOR', 1)).toBe(401);
    expect(await closeVendor(mockStore as any, 'shop', 'VENDOR', 2)).toBe(202);
    expect(sessionAllowed(data(v))).toBe(false);
    expect(data('devices/token')).toBeUndefined();
    expect(data('auth_identities/link')).toBeUndefined();
    expect(data('phone_index/9000000000')?.vendorId).toBe('other');
    expect(data('account_closures/shop')?.status).toBe('PENDING_RETENTION_REVIEW');
    expect(data(c)).toBeDefined();
});

test('settled supplier removal keeps entries in the backup tree and blocks later bills', async () => {
    const { DELETE } = await import('@/app/api/suppliers/[id]/route');
    const path = v + '/suppliers/old';
    mockStore.rows.set(path, { name: 'Old', phoneNumber: '9000000000', currentPayable: 0, currency: 'INR' });
    mockStore.rows.set(path + '/entries/item', { amount: 1, type: 'PAYMENT' });
    expect((await DELETE(req({}), params('old'))).status).toBe(204);
    expect(data(path)).toMatchObject({ name: 'Removed supplier', archived: true });
    expect(data(path)?.phoneNumber).toBeUndefined();
    expect(data(path + '/entries/item')?.amount).toBe(1);
    expect((await bill(req({ supplierId: 'old', billNumber: 'B-2', amount: '15' }))).status).toBe(404);
});

test('home groups seven calendar days and separates customer advances from money to collect', async () => {
    const row = { date: new Date(), type: 'CREDIT', amountMinor: '250', amount: 2.5 };
    mockStore.rows.set(v + '/transactions/one', row);
    mockStore.rows.set(v + '/transactions/other', { ...row, reversedBy: 'rev_other' });
    mockStore.rows.set(c, { balanceMinor: '250', balance: 2.5 });
    mockStore.rows.set(v + '/customers/c2', { balanceMinor: '-100', balance: -1 });
    const response = await home(new Request('http://localhost/api/vendor/dashboard?view=home&week=1', { headers }));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.customerSummary).toMatchObject({ owingCount: 1, receivableMinor: '250', advancesMinor: '100' });
    expect(body.totalOutstanding).toBe(1.5);
    expect(body.week).toHaveLength(7);
    expect(body.week[6]).toMatchObject({ creditMinor: '250', paymentMinor: '0', count: 1 });
});
