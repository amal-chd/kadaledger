/**
 * Free plan limits on the real route handlers: monthly invoices, items,
 * GSTR-1 and attachments answer PRO_REQUIRED; Pro and older accounts in their
 * notice period are not limited.
 */
jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { getJwtPayload } from '@/lib/auth';
import { POST as createItem } from '@/app/api/items/route';
import { POST as postInvoice } from '@/app/api/invoices/route';
import { GET as gstSummary } from '@/app/api/gst/summary/route';
import { POST as postTransaction } from '@/app/api/transactions/route';
import { POST as upload } from '@/app/api/attachments/route';
import { GET as status } from '@/app/api/payments/status/route';
import { FREE_LIMITS, invoiceUsageDoc } from '@/lib/payments/limits';
import { businessDate } from '@/lib/ledger/posting-rules';

const db = () => getFirestore();
let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const json = (url: string, body: unknown, key = uid('k')) =>
    new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': key }, body: JSON.stringify(body) });
const month = () => businessDate(new Date(), 'Asia/Kolkata').slice(0, 7);
const line = { description: 'Delivery', quantity: '1', unitPrice: '50' };

/** A shop that signed up after the limits launched and whose trial has ended. */
async function freeShop(extra: Record<string, unknown> = {}) {
    const v = uid('v');
    const now = Date.now();
    await db().doc(`vendors/${v}`).set({
        businessName: 'Free Kirana', currency: 'INR', totalPending: 0, timezone: 'Asia/Kolkata',
        createdAt: new Date(now), trialStartDate: new Date(now - 20 * 86400000), trialEndDate: new Date(now - 6 * 86400000),
        ...extra,
    });
    await db().doc(`vendors/${v}/customers/c1`).set({ id: 'c1', name: 'Asha', balance: 0 });
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: v, phone: '0' });
    return v;
}

const usage = async () => (await (await status()).json()).usage;

test('the monthly invoice allowance is counted, enforced and kept for retries', async () => {
    const v = await freeShop();
    const first = uid('inv');
    expect((await postInvoice(json('http://t/api/invoices', { customerId: 'c1', lines: [line] }, first))).status).toBe(201);
    expect(await usage()).toMatchObject({ limited: true, invoicesThisMonth: 1, invoicesPerMonth: FREE_LIMITS.invoicesPerMonth });

    await db().doc(`vendors/${v}/counters/${invoiceUsageDoc(month())}`).set({ count: FREE_LIMITS.invoicesPerMonth });
    const refused = await postInvoice(json('http://t/api/invoices', { customerId: 'c1', lines: [line] }));
    expect(refused.status).toBe(403);
    expect(await refused.json()).toMatchObject({ code: 'PRO_REQUIRED', feature: 'invoices' });
    // A retry of an invoice that was already issued still answers with it.
    expect((await postInvoice(json('http://t/api/invoices', { customerId: 'c1', lines: [line] }, first))).status).toBe(200);
});

test('items stop at the Free limit; archived items do not count', async () => {
    const v = await freeShop();
    const batch = db().batch();
    for (let i = 0; i < FREE_LIMITS.items; i++) {
        batch.set(db().doc(`vendors/${v}/items/i${i}`), { name: `Item ${i}`, archived: i === 0 });
    }
    await batch.commit();
    expect((await createItem(json('http://t/api/items', { name: 'One more', unit: 'NOS', gstRate: '0' }))).status).toBe(201);
    const refused = await createItem(json('http://t/api/items', { name: 'Too many', unit: 'NOS', gstRate: '0' }));
    expect(refused.status).toBe(403);
    expect((await refused.json()).feature).toBe('items');
});

test('GSTR-1 and bill photos need Pro', async () => {
    await freeShop({ gstin: '32ABCDE1234F1Z5' });
    const gst = await gstSummary(new Request(`http://t/api/gst/summary?month=${month()}`));
    expect(gst.status).toBe(403);
    expect((await gst.json()).feature).toBe('gstr1');

    const tx = await (await postTransaction(json('http://t/api/transactions', { customerId: 'c1', type: 'CREDIT', amount: '120' }))).json();
    const form = new FormData();
    form.set('file', new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10])], 'bill.jpg', { type: 'image/jpeg' }));
    form.set('kind', 'customer'); form.set('partyId', 'c1'); form.set('entryId', tx.id);
    const up = await upload(new Request('http://t/api/attachments', { method: 'POST', body: form }));
    expect(up.status).toBe(403);
    expect((await up.json()).feature).toBe('attachments');
});

test('Pro shops and older shops in their notice period are not limited', async () => {
    const pro = await freeShop({ plan: 'LIFETIME', planStatus: 'ACTIVE' });
    await db().doc(`vendors/${pro}/counters/${invoiceUsageDoc(month())}`).set({ count: 500 });
    expect((await postInvoice(json('http://t/api/invoices', { customerId: 'c1', lines: [line] }))).status).toBe(201);

    const older = await freeShop({ createdAt: new Date('2025-06-01T00:00Z'), trialStartDate: null, trialEndDate: null });
    await db().doc(`vendors/${older}/counters/${invoiceUsageDoc(month())}`).set({ count: 500 });
    const res = await postInvoice(json('http://t/api/invoices', { customerId: 'c1', lines: [line] }));
    // Unlimited until the notice period ends; limited after it.
    expect(res.status).toBe(Date.now() < Date.parse('2027-03-24T00:00:00+05:30') ? 201 : 403);
    expect((await usage()).unlimitedUntil === null).toBe(Date.now() >= Date.parse('2027-03-24T00:00:00+05:30'));
});
