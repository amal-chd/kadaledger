import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { isValidCheckoutSignature, parseCheckoutResponse, PaymentRejected } from '@/lib/payments/subscription-payments';
import { reconcileWebPayment } from '@/lib/payments/web-payments';

export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Please sign in' }, { status: 401 });
        const secret = process.env.RAZORPAY_KEY_SECRET;
        if (!secret) return NextResponse.json({ error: 'Payments are unavailable' }, { status: 503 });
        const { orderId, paymentId, signature } = parseCheckoutResponse(await req.json().catch(() => null));
        if (!isValidCheckoutSignature(orderId, paymentId, signature, secret)) {
            return NextResponse.json({ error: 'Invalid payment signature' }, { status: 400 });
        }
        const result = await reconcileWebPayment(firebaseAdmin.firestore(), orderId, paymentId, user.sub);
        return NextResponse.json({ status: result.status === 'PAID' ? 'success' : 'refunded', endDate: result.endDate ?? null });
    } catch (error) {
        if (error instanceof PaymentRejected) return NextResponse.json({ error: error.message }, { status: error.status });
        return NextResponse.json({ error: 'Confirmation is temporarily unavailable' }, { status: 502 });
    }
}
