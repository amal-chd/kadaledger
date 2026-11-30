import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { Money } from '@/lib/accounting/money';
import { getRazorpay, razorpayKeyId } from '@/lib/payments/razorpay';
import { enforceRateLimits, RATE_RULES } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/**
 * Creates a Razorpay order for a subscription plan.
 * The order is bound to the calling vendor (notes.vendorId + payment_orders
 * record) so its payment can only activate that vendor's plan (SEC-06/07).
 */
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Please sign in to subscribe' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const limited = await enforceRateLimits(db, [{ rule: RATE_RULES.checkoutPerVendor, identity: user.sub }]);
        if (limited) return limited;

        let body: any;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
        }
        const planName = typeof body?.planName === 'string' ? body.planName.trim() : '';
        if (!planName) {
            return NextResponse.json({ error: 'Plan Name is required' }, { status: 400 });
        }

        const plansSnapshot = await db.collection('plans').where('name', '==', planName).limit(1).get();
        if (plansSnapshot.empty) {
            return NextResponse.json({ error: 'Invalid Plan' }, { status: 404 });
        }
        const planDoc = plansSnapshot.docs[0];
        const plan = planDoc.data();
        if (!plan.isActive) {
            return NextResponse.json({ error: 'This plan is currently unavailable' }, { status: 400 });
        }

        // Exact paise (was `price * 100` in floats: ₹499.99 → 49998.99999…).
        let amountMinor: bigint;
        try {
            amountMinor = Money.parse(String(plan.price), 'INR').amount;
        } catch {
            console.error('[create-order] plan has an invalid price', { planId: planDoc.id });
            return NextResponse.json({ error: 'This plan is misconfigured' }, { status: 500 });
        }
        if (amountMinor <= 0n) {
            return NextResponse.json({ error: 'This plan does not require payment' }, { status: 400 });
        }

        const order = await getRazorpay().orders.create({
            amount: Number(amountMinor),
            currency: 'INR',
            receipt: `sub_${Date.now().toString(36)}_${user.sub.slice(0, 12)}`.slice(0, 40),
            notes: { planId: planDoc.id, planName: plan.name, vendorId: user.sub },
        });

        await db.collection('payment_orders').doc(order.id).set({
            vendorId: user.sub,
            planId: planDoc.id,
            amountMinor: amountMinor.toString(),
            currency: 'INR',
            status: 'CREATED',
            createdAt: new Date(),
        });

        return NextResponse.json({
            ...order,
            keyId: razorpayKeyId(),
            planName: plan.name,
            price: plan.price,
        });
    } catch (error) {
        console.error('Razorpay Order Error:', error);
        return NextResponse.json({ error: 'Failed to create order' }, { status: 500 });
    }
}
