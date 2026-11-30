import jwt from 'jsonwebtoken';
import { createHmac } from 'crypto';
import { verifyVendorToken, bearerToken } from '@/lib/auth';
import {
    isValidCheckoutSignature, parseCheckoutResponse, checkPaymentMatchesOrder, nextSubscriptionEnd, addMonthsClamped,
    PaymentRejected, LEGACY_ORDER_GRACE_SEC,
} from '@/lib/payments/subscription-payments';

jest.mock('next/headers', () => ({ headers: jest.fn() }));

const SECRET = process.env.JWT_SECRET!;

describe('vendor token verification (SEC-08)', () => {
    test('accepts vendor tokens, including legacy ones without a role', () => {
        expect(verifyVendorToken(jwt.sign({ sub: 'v1', phone: '9', role: 'VENDOR' }, SECRET))).toMatchObject({ sub: 'v1' });
        expect(verifyVendorToken(jwt.sign({ sub: 'v2', phone: '9' }, SECRET))).toMatchObject({ sub: 'v2' });
    });
    test('refuses admin tokens on vendor routes', () => {
        expect(verifyVendorToken(jwt.sign({ sub: 'admin', role: 'ADMIN' }, SECRET))).toBeNull();
        expect(verifyVendorToken(jwt.sign({ sub: 'someone', role: 'ADMIN' }, SECRET))).toBeNull();
        expect(verifyVendorToken(jwt.sign({ sub: 'admin' }, SECRET))).toBeNull();
    });
    test('refuses forged, expired, unsigned and other-algorithm tokens', () => {
        expect(verifyVendorToken(jwt.sign({ sub: 'v1' }, 'wrong-secret-wrong-secret-wrong-secret'))).toBeNull();
        expect(verifyVendorToken(jwt.sign({ sub: 'v1', exp: Math.floor(Date.now() / 1000) - 10 }, SECRET))).toBeNull();
        const unsigned = `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${Buffer.from('{"sub":"v1"}').toString('base64url')}.`;
        expect(verifyVendorToken(unsigned)).toBeNull();
        expect(verifyVendorToken(jwt.sign({ sub: 'v1' }, SECRET, { algorithm: 'HS512' }))).toBeNull();
        expect(verifyVendorToken(jwt.sign({ sub: '' }, SECRET))).toBeNull();
    });
    test('bearer parsing', () => {
        expect(bearerToken('Bearer abc')).toBe('abc');
        expect(bearerToken('Basic abc')).toBeNull();
        expect(bearerToken('Bearer ')).toBeNull();
        expect(bearerToken(null)).toBeNull();
    });
});

describe('checkout verification rules (SEC-06/07)', () => {
    const secret = 'rzp_test_secret';
    const sign = (o: string, p: string) => createHmac('sha256', secret).update(`${o}|${p}`).digest('hex');
    const order = { id: 'order_ABC123', amount: 49999, currency: 'INR', created_at: 1_000_000, notes: { vendorId: 'v1', planId: 'pro' } };
    const payment = { id: 'pay_XYZ789', order_id: 'order_ABC123', status: 'captured', amount: 49999, currency: 'INR' };

    test('signature: constant-time check, exact match only', () => {
        expect(isValidCheckoutSignature('order_ABC123', 'pay_XYZ789', sign('order_ABC123', 'pay_XYZ789'), secret)).toBe(true);
        expect(isValidCheckoutSignature('order_ABC123', 'pay_OTHER1', sign('order_ABC123', 'pay_XYZ789'), secret)).toBe(false);
        expect(isValidCheckoutSignature('order_ABC123', 'pay_XYZ789', 'ab', secret)).toBe(false);
    });
    test('malformed checkout payloads are rejected before any API call', () => {
        expect(() => parseCheckoutResponse({ razorpay_order_id: 'x', razorpay_payment_id: 'pay_1234567', razorpay_signature: 'a'.repeat(64) })).toThrow(PaymentRejected);
        expect(parseCheckoutResponse({ razorpay_order_id: 'order_ABC123', razorpay_payment_id: 'pay_XYZ789', razorpay_signature: 'A'.repeat(64) }).signature).toBe('a'.repeat(64));
    });
    test('payment must be captured, match the order, and belong to the caller', () => {
        expect(checkPaymentMatchesOrder({ vendorId: 'v1', order, payment })).toEqual({ planId: 'pro' });
        const reject = (over: object, vendorId = 'v1', o: object = order) => {
            try { checkPaymentMatchesOrder({ vendorId, order: o as any, payment: { ...payment, ...over } as any }); return null; }
            catch (e) { return (e as PaymentRejected).status; }
        };
        expect(reject({ status: 'authorized' })).toBe(409);
        expect(reject({ amount: 100 })).toBe(400);
        expect(reject({ currency: 'USD' })).toBe(400);
        expect(reject({ order_id: 'order_OTHER1' })).toBe(400);
        expect(reject({}, 'v2')).toBe(403); // another vendor presenting v1's payment
    });
    test('legacy unbound orders are accepted only within the grace window', () => {
        const legacy = { ...order, notes: { planId: 'pro' } };
        expect(checkPaymentMatchesOrder({ vendorId: 'v9', order: legacy, payment, nowSec: legacy.created_at + 60 })).toEqual({ planId: 'pro' });
        expect(() => checkPaymentMatchesOrder({ vendorId: 'v9', order: legacy, payment, nowSec: legacy.created_at + LEGACY_ORDER_GRACE_SEC + 1 })).toThrow(PaymentRejected);
    });
    test('renewal extends from the current end and clamps month ends', () => {
        const now = new Date('2026-11-22T00:00:00Z');
        expect(nextSubscriptionEnd({ interval: 'month' }, new Date('2026-12-10T00:00:00Z'), now).toISOString()).toBe('2027-01-10T00:00:00.000Z');
        expect(nextSubscriptionEnd({ interval: 'month' }, new Date('2026-01-01T00:00:00Z'), now).toISOString()).toBe('2026-12-22T00:00:00.000Z'); // expired → from now
        expect(nextSubscriptionEnd({ interval: 'year' }, null, now).toISOString()).toBe('2027-11-22T00:00:00.000Z');
        expect(addMonthsClamped(new Date('2027-01-31T10:00:00Z'), 1).toISOString()).toBe('2027-02-28T10:00:00.000Z');
        expect(addMonthsClamped(new Date('2028-01-31T10:00:00Z'), 1).toISOString()).toBe('2028-02-29T10:00:00.000Z');
        expect(addMonthsClamped(new Date('2028-02-29T10:00:00Z'), 12).toISOString()).toBe('2029-02-28T10:00:00.000Z');
    });
});
