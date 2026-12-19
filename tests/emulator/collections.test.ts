jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { PATCH, GET } from '@/app/api/collections/route';
import { POST as report } from '@/app/api/transactions/report/route';
import { getJwtPayload } from '@/lib/auth';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { NextRequest } from 'next/server';

const nextDate = '2026-12-04';
const asVendor = (id: string | null) => (getJwtPayload as jest.Mock).mockResolvedValue(id ? { sub: id, phone: '0' } : null);
const write = (body: object) => PATCH(new Request('http://test/api/collections', { method: 'PATCH', body: JSON.stringify(body) }));
const overview = () => GET(new Request('http://test/api/collections', { headers: { 'X-Timezone': 'America/Los_Angeles' } }));

test('limits writes to paid owners, detects stale edits, keeps retries safe and leaves the ledger intact', async () => {
    const db = firebaseAdmin.firestore();
    const owner = db.collection('vendors').doc();
    const stranger = db.collection('vendors').doc();
    const customer = owner.collection('customers').doc('client');
    await owner.set({ businessName: 'Shop', currency: 'INR', timezone: 'Asia/Kolkata' });
    await stranger.set({ businessName: 'Other shop', subscription: { planType: 'LIFETIME', status: 'ACTIVE' } });
    await customer.set({ name: 'Customer', balance: 120.25, dueDate: nextDate });
    const first = { customerId: customer.id, nextDate, note: '  Call after delivery  ', revision: null };

    asVendor(null);
    expect((await overview()).status).toBe(401);
    expect((await write(first)).status).toBe(401);

    asVendor(owner.id);
    const free = await overview();
    expect(free.headers.get('cache-control')).toBe('private, no-store');
    expect(await free.json()).toMatchObject({ isPro: false, aging: null, outstanding: { amountMinor: '12025', count: 1 } });
    expect((await write(first)).status).toBe(403);

    asVendor(stranger.id);
    expect(await (await overview()).json()).toMatchObject({ customers: [] });
    expect((await write(first)).status).toBe(404);

    asVendor(owner.id);
    await owner.update({ webBilling: { planType: 'MONTHLY', status: 'ACTIVE', endDate: new Date(Date.now() + 86_400_000) } });
    expect((await write({ ...first, nextDate: '2026-11-31' })).status).toBe(400);
    const saved = await write(first);
    expect(saved.status).toBe(200);
    const body = await saved.json();
    expect(body.followUp).toMatchObject({ note: 'Call after delivery', nextDate });
    expect(await (await write(first)).json()).toEqual(body);
    expect((await write({ ...first, note: 'Stale change' })).status).toBe(409);
    expect(await (await overview()).json()).toMatchObject({ isPro: true, customers: [{ id: customer.id, followUp: body.followUp }] });

    const cleared = await write({ ...first, nextDate: null, note: '', revision: body.followUp.revision });
    expect(await cleared.json()).toEqual({ followUp: null });
    expect((await customer.get()).data()).toEqual({ name: 'Customer', balance: 120.25, dueDate: nextDate });
    await customer.update({ balance: 0 });
    expect((await write(first)).status).toBe(409);
    expect(await (await overview()).json()).toMatchObject({ customers: [] });
});

test('enriches repeated report entries with their customer and retains entries with missing customers', async () => {
    const vendor = firebaseAdmin.firestore().collection('vendors').doc();
    await vendor.collection('customers').doc('known').set({ name: 'Asha', phoneNumber: '123', balance: 1 });
    for (const [id, customerId] of [['1', 'known'], ['2', 'known'], ['3', 'missing']]) {
        await vendor.collection('transactions').doc(id).set({ id, customerId, type: 'CREDIT', amount: 1, date: new Date('2026-12-04T10:00:00Z') });
    }
    asVendor(vendor.id);
    const result = await report(new NextRequest('http://test/api/transactions/report', {
        method: 'POST', body: JSON.stringify({ startDate: nextDate, endDate: nextDate }),
    }));
    expect(result.status).toBe(200);
    const payload = await result.json();
    expect(payload.summary).toMatchObject({ count: 3, totalCredit: 3 });
    expect(payload.transactions.filter((tx: { customerId: string }) => tx.customerId === 'known')).toEqual([
        expect.objectContaining({ customer: { name: 'Asha', phoneNumber: '123' } }),
        expect.objectContaining({ customer: { name: 'Asha', phoneNumber: '123' } }),
    ]);
    expect(payload.transactions.find((tx: { customerId: string }) => tx.customerId === 'missing').customer).toBeUndefined();
});
