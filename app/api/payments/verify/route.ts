import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { getRazorpay } from '@/lib/payments/razorpay';
import {
    parseCheckoutResponse, isValidCheckoutSignature, checkPaymentMatchesOrder, applySubscriptionPayment,
    PaymentRejected, type RazorpayOrderLike, type RazorpayPaymentLike,
} from '@/lib/payments/subscription-payments';

export const dynamic = 'force-dynamic';

/**
 * Verifies a Razorpay checkout and activates/extends the subscription.
 * Response contract kept for the existing client: { status: 'success' } or { error }.
 */
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'User not authenticated' }, { status: 401 });
        }
        const secret = process.env.RAZORPAY_KEY_SECRET;
        if (!secret) {
            console.error('[verify] RAZORPAY_KEY_SECRET is not configured');
            return NextResponse.json({ error: 'Payments are not configured' }, { status: 500 });
        }

        let body: unknown;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
        }

        const { orderId, paymentId, signature } = parseCheckoutResponse(body);
        if (!isValidCheckoutSignature(orderId, paymentId, signature, secret)) {
            return NextResponse.json({ status: 'failure', error: 'Invalid signature', message: 'Invalid signature' }, { status: 400 });
        }

        const rzp = getRazorpay();
        const [order, payment] = await Promise.all([
            rzp.orders.fetch(orderId) as Promise<unknown> as Promise<RazorpayOrderLike>,
            rzp.payments.fetch(paymentId) as Promise<unknown> as Promise<RazorpayPaymentLike>,
        ]);

        const { planId } = checkPaymentMatchesOrder({ vendorId: user.sub, order, payment });
        const result = await applySubscriptionPayment(firebaseAdmin.firestore(), {
            vendorId: user.sub, order, payment, planId,
        });

        return NextResponse.json({
            status: 'success',
            message: result.applied ? 'Subscription activated' : 'Subscription already activated for this payment',
            endDate: result.endDate.toISOString(),
        });
    } catch (error) {
        if (error instanceof PaymentRejected) {
            return NextResponse.json({ status: 'failure', error: error.message, message: error.message }, { status: error.status });
        }
        console.error('[verify] Payment verification failed:', (error as Error)?.message);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
