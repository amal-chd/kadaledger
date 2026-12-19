import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getRazorpay } from '@/lib/payments/razorpay';
import { matchWebhookSignature, reconcileWebPayment } from '@/lib/payments/web-payments';
import { PaymentRejected } from '@/lib/payments/subscription-payments';

export async function POST(req: Request) {
    const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
    if (!secret) return NextResponse.json({ error: 'Webhook unavailable' }, { status: 503 });
    const raw = Buffer.from(await req.arrayBuffer());
    if (!matchWebhookSignature(raw, req.headers.get('x-razorpay-signature') ?? '', secret)) {
        return NextResponse.json({ error: 'Invalid signature' }, { status: 401 });
    }

    try {
        const { event, payload } = JSON.parse(raw.toString('utf8'));
        let payment = payload?.payment?.entity;
        if (event === 'refund.processed' && !payment) {
            payment = await getRazorpay().payments.fetch(payload.refund.entity.payment_id);
        } else if (event !== 'payment.captured' && event !== 'refund.processed') {
            return NextResponse.json({ received: true });
        }
        if (typeof payment?.order_id === 'string' && typeof payment.id === 'string') {
            await reconcileWebPayment(firebaseAdmin.firestore(), payment.order_id, payment.id);
        }
        return NextResponse.json({ received: true });
    } catch (error) {
        if (error instanceof PaymentRejected && error.message === 'Checkout order not found') {
            return NextResponse.json({ received: true });
        }
        return NextResponse.json({ error: 'Payment reconciliation failed' }, { status: 503 });
    }
}
