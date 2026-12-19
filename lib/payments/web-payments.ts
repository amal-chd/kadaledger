import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { billingAccess, billingDate } from './access';
import { getRazorpay } from './razorpay';
import { checkPaymentMatchesOrder, nextSubscriptionEnd, PaymentRejected } from './subscription-payments';

export function matchWebhookSignature(raw: Buffer, signature: string, secret: string) {
    return /^[a-f0-9]{64}$/i.test(signature) &&
        timingSafeEqual(Buffer.from(signature, 'hex'), createHmac('sha256', secret).update(raw).digest());
}

export async function reconcileWebPayment(db: Firestore, orderId: string, paymentId: string, expectedVendor?: string) {
    const orderRef = db.collection('payment_orders').doc(orderId);
    const saved = await orderRef.get();
    if (!saved.exists) throw new PaymentRejected('Checkout order not found', 400);
    const vendorId = String(saved.get('vendorId'));
    if (expectedVendor && expectedVendor !== vendorId) throw new PaymentRejected('Order belongs to another account', 403);
    const rzp = getRazorpay();
    const [gatewayOrder, payment] = await Promise.all([rzp.orders.fetch(orderId), rzp.payments.fetch(paymentId)]);
    const refunded = payment.status === 'refunded' || Number(payment.amount_refunded) >= Number(payment.amount);
    const order = { ...gatewayOrder, notes: gatewayOrder.notes as Record<string, unknown> };
    const { planId } = checkPaymentMatchesOrder({ vendorId, order, payment: { ...payment, status: refunded ? 'captured' : payment.status } });
    if (order.id !== orderId || payment.id !== paymentId || payment.currency !== saved.get('currency') ||
        String(payment.amount) !== saved.get('amountMinor') || planId !== saved.get('planId')) {
        throw new PaymentRejected('Payment does not match the saved checkout', 400);
    }

    const interval = saved.get('interval');
    const legacyDetails = interval ? null : await db.collection('plans').doc(planId).get();
    const duration = interval ?? legacyDetails?.get('interval');
    if (duration !== 'month' && duration !== 'year' && duration !== 'lifetime') {
        throw new PaymentRejected('Payment is missing its plan duration', 400);
    }
    const vendorRef = db.collection('vendors').doc(vendorId);
    const paymentRef = db.collection('subscription_payments').doc(paymentId);
    const payments = db.collection('subscription_payments').where('vendorId', '==', vendorId);
    const paidAt = new Date(Number(payment.created_at) * 1000);
    if (!Number.isFinite(paidAt.getTime())) throw new PaymentRejected('Payment date is unavailable', 400);

    return db.runTransaction(async (transaction) => {
        const [vendor, latestOrder, existing, history] = await Promise.all([
            transaction.get(vendorRef), transaction.get(orderRef), transaction.get(paymentRef), transaction.get(payments),
        ]);
        if (!vendor.exists) throw new PaymentRejected('Account not found', 403);
        if ((existing.exists && existing.get('vendorId') !== vendorId) ||
            (latestOrder.get('paymentId') && latestOrder.get('paymentId') !== paymentId)) {
            throw new PaymentRejected('This checkout has already been used', 409);
        }
        if (existing.exists && !existing.get('interval')) {
            if (refunded) {
                transaction.update(paymentRef, { status: 'REFUNDED' });
                transaction.update(orderRef, { status: 'REFUNDED' });
                if (vendor.get('subscription.lastPaymentId') === paymentId) {
                    transaction.update(vendorRef, { 'subscription.status': 'EXPIRED' });
                }
            }
            return { status: refunded || existing.get('status') === 'REFUNDED' ? 'REFUNDED' : 'PAID' };
        }
        const status = refunded || existing.get('status') === 'REFUNDED' ? 'REFUNDED' : 'PAID';
        const record = { vendorId, orderId, planId, interval: duration, paidAt, status,
            amountMinor: String(payment.amount), currency: payment.currency,
            amountRefundedMinor: String(Math.max(Number(existing.get('amountRefundedMinor') ?? 0), Number(payment.amount_refunded ?? 0))),
        };
        const active = [...history.docs.filter(doc => doc.id !== paymentId).map(doc => doc.data()), record]
            .filter(item => item.status === 'PAID' && billingDate(item.paidAt))
            .sort((a, b) => billingDate(a.paidAt)!.getTime() - billingDate(b.paidAt)!.getTime() || a.orderId.localeCompare(b.orderId));

        const legacy = billingAccess({ subscription: vendor.get('subscription'), plan: vendor.get('plan'),
            planStatus: vendor.get('planStatus'), subscriptionEndDate: vendor.get('subscriptionEndDate') },
            active.length ? billingDate(active[0].paidAt)! : paidAt);
        let endDate = active.length ? legacy.endDate : null;
        let planType = 'FREE';
        for (const item of active) {
            if (item.interval === 'lifetime') {
                planType = 'LIFETIME';
                endDate = nextSubscriptionEnd({ interval: 'lifetime' }, null, billingDate(item.paidAt)!);
                break;
            }
            planType = item.interval === 'year' ? 'YEARLY' : 'MONTHLY';
            endDate = nextSubscriptionEnd({ interval: item.interval }, endDate, billingDate(item.paidAt)!);
        }
        transaction.set(paymentRef, record, { merge: true });
        transaction.update(orderRef, { status, paymentId, paidAt });
        transaction.update(vendorRef, { webBilling: { source: 'WEB', planType, status: endDate ? 'ACTIVE' : 'EXPIRED', endDate } });
        return { status, endDate };
    });
}
