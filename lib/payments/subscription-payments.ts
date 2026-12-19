import { createHmac, timingSafeEqual } from 'crypto';

/**
 * Subscription checkout verification (SEC-06/07).
 *
 * A Razorpay (order, payment, signature) tuple proves a payment happened. It
 * does NOT say who may use it, or that it hasn't been used already. This
 * module adds those rules:
 *   - the signature is checked in constant time;
 *   - the payment must be captured, belong to the order, and match its amount and currency;
 *   - the order must belong to the calling vendor (bound at create-order);
 *   - each payment id is applied once: `subscription_payments/{paymentId}` is
 *     created in the same Firestore transaction that extends the plan.
 */

export class PaymentRejected extends Error {
    constructor(message: string, readonly status: 400 | 403 | 409) {
        super(message);
        this.name = 'PaymentRejected';
    }
}

const ORDER_ID = /^order_[A-Za-z0-9]{6,40}$/;
const PAYMENT_ID = /^pay_[A-Za-z0-9]{6,40}$/;
const SIGNATURE = /^[a-f0-9]{64}$/;

export function parseCheckoutResponse(body: unknown): { orderId: string; paymentId: string; signature: string } {
    const b = (body ?? {}) as Record<string, unknown>;
    const orderId = String(b.razorpay_order_id ?? '');
    const paymentId = String(b.razorpay_payment_id ?? '');
    const signature = String(b.razorpay_signature ?? '').toLowerCase();
    if (!ORDER_ID.test(orderId) || !PAYMENT_ID.test(paymentId) || !SIGNATURE.test(signature)) {
        throw new PaymentRejected('Invalid payment details', 400);
    }
    return { orderId, paymentId, signature };
}

export function isValidCheckoutSignature(orderId: string, paymentId: string, signature: string, secret: string): boolean {
    const expected = createHmac('sha256', secret).update(`${orderId}|${paymentId}`).digest();
    const given = Buffer.from(signature, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
}

/** Orders created before vendor binding was deployed carry no vendorId; accept those only briefly. */
export const LEGACY_ORDER_GRACE_SEC = 2 * 60 * 60;

export interface RazorpayOrderLike {
    id: string;
    amount: number | string;
    currency: string;
    created_at?: number;
    notes?: Record<string, unknown> | null;
}
export interface RazorpayPaymentLike {
    id: string;
    order_id?: string | null;
    status: string;
    amount: number | string;
    currency: string;
}

export function checkPaymentMatchesOrder(args: {
    vendorId: string;
    order: RazorpayOrderLike;
    payment: RazorpayPaymentLike;
    nowSec?: number;
}): { planId: string } {
    const { order, payment, vendorId } = args;
    if (payment.order_id !== order.id) throw new PaymentRejected('Payment does not belong to this order', 400);
    if (payment.status !== 'captured') {
        throw new PaymentRejected(`Payment is ${payment.status}, not completed. If you were charged, it will be confirmed shortly.`, 409);
    }
    if (String(payment.amount) !== String(order.amount) || payment.currency !== order.currency) {
        throw new PaymentRejected('Payment amount does not match the order', 400);
    }
    const boundVendor = order.notes?.vendorId ? String(order.notes.vendorId) : null;
    if (boundVendor) {
        if (boundVendor !== vendorId) throw new PaymentRejected('This payment belongs to a different account', 403);
    } else {
        const age = (args.nowSec ?? Date.now() / 1000) - Number(order.created_at ?? 0);
        if (!(age >= 0 && age <= LEGACY_ORDER_GRACE_SEC)) {
            throw new PaymentRejected('This order cannot be verified for your account', 403);
        }
    }
    const planId = order.notes?.planId ? String(order.notes.planId) : '';
    if (!planId) throw new PaymentRejected('Order is missing its plan', 400);
    return { planId };
}

/** New end date: extends from the current end if the plan is still running (renewing early loses nothing). */
export function nextSubscriptionEnd(plan: { name?: string; interval?: string }, currentEnd: Date | null, now: Date): Date {
    const base = currentEnd && currentEnd > now ? new Date(currentEnd) : new Date(now);
    const name = String(plan.name || '').toUpperCase();
    if (name.includes('LIFETIME') || plan.interval === 'lifetime') {
        base.setUTCFullYear(now.getUTCFullYear() + 100);
    } else if (plan.interval === 'year') {
        return addMonthsClamped(base, 12);
    } else {
        return addMonthsClamped(base, 1);
    }
    return base;
}

/** Adds months, clamping to the target month's last day (31 Jan + 1 month = 28/29 Feb, not 3 Mar). */
export function addMonthsClamped(d: Date, months: number): Date {
    const out = new Date(d);
    const day = out.getUTCDate();
    out.setUTCDate(1);
    out.setUTCMonth(out.getUTCMonth() + months);
    const lastDay = new Date(Date.UTC(out.getUTCFullYear(), out.getUTCMonth() + 1, 0)).getUTCDate();
    out.setUTCDate(Math.min(day, lastDay));
    return out;
}
