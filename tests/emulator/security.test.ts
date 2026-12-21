/**
 * Rate limiting and subscription checkout on the Firestore emulator.
 * Razorpay is mocked; everything else is the real route code.
 */
jest.mock('@/lib/auth', () => ({ ...jest.requireActual('@/lib/auth'), getJwtPayload: jest.fn() }));
jest.mock('@/lib/payments/razorpay', () => {
    const state = { orders: new Map<string, any>(), payments: new Map<string, any>(), seq: 0 };
    return {
        __state: state,
        razorpayKeyId: () => 'rzp_test_key',
        getRazorpay: () => ({
            orders: {
                create: async (o: any) => {
                    const order = { id: `order_T${++state.seq}abcdef`, entity: 'order', status: 'created', created_at: Math.floor(Date.now() / 1000), ...o };
                    state.orders.set(order.id, order);
                    return order;
                },
                fetch: async (id: string) => state.orders.get(id),
            },
            payments: { fetch: async (id: string) => state.payments.get(id) },
        }),
    };
});

import { FieldPath, getFirestore } from 'firebase-admin/firestore';
import { createHmac } from 'crypto';
import { getJwtPayload } from '@/lib/auth';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as createOrder } from '@/app/api/payments/create-order/route';
import { POST as webhook } from '@/app/api/payments/webhook/route';
import { POST as verify } from '@/app/api/payments/verify/route';
import { saveStorePurchase, storeAccountToken, type StorePurchase } from '@/lib/payments/store-payments';
import { checkRateLimit, RATE_RULES } from '@/lib/rate-limit';

const rzp = jest.requireMock('@/lib/payments/razorpay').__state;
const db = () => getFirestore();
const SECRET = 'rzp_test_secret_for_emulator';
process.env.RAZORPAY_KEY_SECRET = SECRET;
process.env.RAZORPAY_KEY_ID = 'rzp_test_key';
process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook_test_secret';
process.env.RAZORPAY_CHECKOUT_ENABLED = 'true';
let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;

describe('rate limiting', () => {
    test('allows up to the limit, then blocks; identities are independent; windows roll over', async () => {
        const rule = { name: uid('t'), limit: 3, windowSec: 60 };
        const t0 = 1_800_000_000_000;
        const results = [];
        for (let i = 0; i < 5; i++) results.push((await checkRateLimit(db(), rule, 'ip-a', t0)).allowed);
        expect(results).toEqual([true, true, true, false, false]);
        expect((await checkRateLimit(db(), rule, 'ip-b', t0)).allowed).toBe(true);
        expect((await checkRateLimit(db(), rule, 'ip-a', t0 + 60_000)).allowed).toBe(true);
    });

    test('identities are stored hashed, never raw', async () => {
        const rule = { name: uid('priv'), limit: 5, windowSec: 60 };
        await checkRateLimit(db(), rule, '9876543210');
        const ids = (await db().collection('rate_limits').where(FieldPath.documentId(), '>=', rule.name).limit(5).get()).docs.map(d => d.id);
        expect(ids.some(id => id.startsWith(rule.name))).toBe(true);
        expect(ids.every(id => !id.includes('9876543210'))).toBe(true);
    });

    test('login: repeated failures for one phone get 429 with Retry-After', async () => {
        const phone = `9${Date.now().toString().slice(-9)}`;
        const attempt = () => login(new Request('http://test/api/auth/login', {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-real-ip': `10.0.${seq % 250}.${++seq % 250}` }, // vary IP: per-phone limit must still apply
            body: JSON.stringify({ phoneNumber: phone, password: 'wrong' }),
        }));
        const statuses: number[] = [];
        for (let i = 0; i < RATE_RULES.loginPerPhone.limit + 2; i++) statuses.push((await attempt()).status);
        expect(statuses.slice(0, RATE_RULES.loginPerPhone.limit).every(s => s === 401)).toBe(true);
        const blocked = await attempt();
        expect(blocked.status).toBe(429);
        expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    });
});

describe('subscription checkout', () => {
    async function seedVendor(subscription?: object) {
        const id = uid('vendor');
        await db().doc(`vendors/${id}`).set({ businessName: 'Shop', ...(subscription ? { subscription } : {}) });
        return id;
    }
    const as = (id: string | null) => (getJwtPayload as jest.Mock).mockResolvedValue(id ? { sub: id, phone: '0' } : null);
    const json = (url: string, body: unknown) => new Request(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

    let planName: string;
    beforeAll(async () => {
        planName = uid('Pro');
        await db().doc('plans/plan_pro').set({ id: 'plan_pro', name: planName, price: 499.99, interval: 'month', isActive: true });
    });

    /** Creates an order as `vendorId` and simulates Razorpay capturing it. */
    async function paidCheckout(vendorId: string, paymentOver: object = {}) {
        as(vendorId);
        const res = await createOrder(json('http://test/api/payments/create-order', { planName }));
        expect(res.status).toBe(200);
        const order = await res.json();
        const paymentId = `pay_T${Date.now().toString(36)}${++seq}xyz`;
        rzp.payments.set(paymentId, { id: paymentId, order_id: order.id, status: 'captured', amount: order.amount, currency: 'INR', created_at: Math.floor(Date.now() / 1000), ...paymentOver });
        const signature = createHmac('sha256', SECRET).update(`${order.id}|${paymentId}`).digest('hex');
        return { order, body: { razorpay_order_id: order.id, razorpay_payment_id: paymentId, razorpay_signature: signature } };
    }

    test('create-order needs a signed-in vendor', async () => {
        as(null);
        expect((await createOrder(json('http://test/api/payments/create-order', { planName }))).status).toBe(401);
    });

    test('order amount is exact paise and the order is bound to the vendor', async () => {
        const v = await seedVendor();
        const { order } = await paidCheckout(v);
        expect(order.amount).toBe(49999); // was 499.99 * 100 = 49998.99999…
        expect(rzp.orders.get(order.id).notes.vendorId).toBe(v);
        expect((await db().doc(`payment_orders/${order.id}`).get()).data()).toMatchObject({ vendorId: v, amountMinor: '49999', status: 'CREATED' });
    });

    test('a verified payment activates the plan once; replays are idempotent', async () => {
        const v = await seedVendor();
        const { body } = await paidCheckout(v);
        const first = await verify(json('http://test/api/payments/verify', body));
        expect(first.status).toBe(200);
        const end1 = (await first.json()).endDate;
        const replay = await verify(json('http://test/api/payments/verify', body));
        expect(replay.status).toBe(200);
        expect((await replay.json()).endDate).toBe(end1); // not extended again
        const sub = (await db().doc(`vendors/${v}`).get()).get('webBilling');
        expect(sub).toMatchObject({ status: 'ACTIVE', planType: 'MONTHLY', source: 'WEB' });
    });

    test('another vendor cannot use someone else\'s payment', async () => {
        const owner = await seedVendor();
        const thief = await seedVendor();
        const { body } = await paidCheckout(owner);
        as(thief);
        const res = await verify(json('http://test/api/payments/verify', body));
        expect(res.status).toBe(403);
        expect((await db().doc(`vendors/${thief}`).get()).get('webBilling')).toBeUndefined();
    });

    test('tampered signature, uncaptured or short payments are refused', async () => {
        const v = await seedVendor();
        const a = await paidCheckout(v);
        as(v);
        expect((await verify(json('http://test/api/payments/verify', { ...a.body, razorpay_signature: 'f'.repeat(64) }))).status).toBe(400);
        const b = await paidCheckout(v, { status: 'authorized' });
        expect((await verify(json('http://test/api/payments/verify', b.body))).status).toBe(409);
        const c = await paidCheckout(v, { amount: 100 });
        expect((await verify(json('http://test/api/payments/verify', c.body))).status).toBe(400);
        expect((await db().doc(`vendors/${v}`).get()).get('webBilling')).toBeUndefined();
    });

    test('signed webhook activates without a browser and full refund removes only web access', async () => {
        const vendor = await seedVendor();
        const { order, body } = await paidCheckout(vendor);
        const payment = rzp.payments.get(body.razorpay_payment_id);
        const push = (event: string, signature?: string) => {
            const raw = JSON.stringify({ event, payload: { payment: { entity: payment } } });
            return webhook(new Request('http://test/api/payments/webhook', {
                method: 'POST', body: raw,
                headers: { 'x-razorpay-signature': signature ??
                    createHmac('sha256', process.env.RAZORPAY_WEBHOOK_SECRET!).update(raw).digest('hex') },
            }));
        };
        expect((await push('payment.captured', 'f'.repeat(64))).status).toBe(401);
        expect((await push('payment.captured')).status).toBe(200);
        await db().doc(`vendors/${vendor}`).update({
            storeBilling: { status: 'ACTIVE', source: 'PLAY_STORE', planType: 'YEARLY', endDate: new Date(Date.now() + 86400_000) },
        });
        payment.status = 'refunded';
        payment.amount_refunded = order.amount;
        expect((await push('refund.processed')).status).toBe(200);
        const record = await db().doc(`vendors/${vendor}`).get();
        expect(record.get('webBilling.status')).toBe('EXPIRED');
        expect(record.get('storeBilling.status')).toBe('ACTIVE');
        expect((await db().doc(`payment_orders/${order.id}`).get()).get('status')).toBe('REFUNDED');
    });

    test('renewing early extends from the current end date', async () => {
        const currentEnd = new Date(Date.now() + 10 * 86400_000);
        const v = await seedVendor({ status: 'ACTIVE', planType: 'MONTHLY', endDate: currentEnd, startDate: new Date() });
        const { body } = await paidCheckout(v);
        const end = new Date((await (await verify(json('http://test/api/payments/verify', body))).json()).endDate);
        const days = (end.getTime() - currentEnd.getTime()) / 86400_000;
        expect(days).toBeGreaterThanOrEqual(28);
        expect(days).toBeLessThanOrEqual(31);
    });
});


describe('direct store purchases', () => {
    async function account() {
        const id = uid('store_vendor');
        await db().collection('vendors').doc(id).create({ businessName: 'Shop' });
        return { id, token: await storeAccountToken(db(), id) };
    }
    const purchaseFor = (token: string | null): StorePurchase => ({
        source: 'PLAY_STORE', planType: 'MONTHLY', id: uid('purchase'), accountToken: token,
        checkedAt: Date.now(), endDate: new Date(Date.now() + 86400_000), status: 'ACTIVE', autoRenews: true,
    });

    test('binds a purchase to its store-signed account and refuses transfers and unbound new purchases', async () => {
        const owner = await account();
        const other = await account();
        const purchase = purchaseFor(owner.token);
        expect(await storeAccountToken(db(), owner.id)).toBe(owner.token);
        await expect(saveStorePurchase(db(), purchase, other.id)).rejects.toThrow('cannot be restored');
        await expect(saveStorePurchase(db(), purchaseFor(null), owner.id)).rejects.toThrow('cannot be restored');
        expect((await saveStorePurchase(db(), purchase)).active).toBe(true);
        await expect(saveStorePurchase(db(), { ...purchase, accountToken: other.token }, other.id)).rejects.toThrow('cannot be restored');
        expect((await db().doc(`vendors/${other.id}`).get()).get('storeBilling')).toBeUndefined();
    });

    test('keeps the newer revoked state when a stale active response arrives later', async () => {
        const owner = await account();
        const purchase = purchaseFor(owner.token);
        await saveStorePurchase(db(), purchase, owner.id);
        await saveStorePurchase(db(), { ...purchase, checkedAt: purchase.checkedAt + 10, status: 'EXPIRED' });
        expect((await saveStorePurchase(db(), purchase, owner.id)).active).toBe(false);
        expect((await db().doc(`vendors/${owner.id}`).get()).get('storeBilling.status')).toBe('EXPIRED');
    });

    test('replacement does not reactivate the old subscription after the replacement expires', async () => {
        const owner = await account();
        const old = purchaseFor(owner.token);
        await saveStorePurchase(db(), old, owner.id);
        const next = { ...purchaseFor(null), replacedId: old.id, planType: 'YEARLY' as const };
        await saveStorePurchase(db(), next, owner.id);
        expect((await db().doc(`vendors/${owner.id}`).get()).get('storeBilling.planType')).toBe('YEARLY');
        await saveStorePurchase(db(), { ...next, checkedAt: next.checkedAt + 10, status: 'EXPIRED' });
        await saveStorePurchase(db(), { ...old, checkedAt: old.checkedAt + 20 }, owner.id);
        expect((await db().doc(`vendors/${owner.id}`).get()).get('storeBilling.status')).toBe('EXPIRED');
    });
});
