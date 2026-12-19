import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { billingAccess, webCheckoutEnabled } from '@/lib/payments/access';
import { webPlans } from '@/lib/payments/catalog';
import { getRazorpay, razorpayKeyId } from '@/lib/payments/razorpay';
import { enforceRateLimits, RATE_RULES } from '@/lib/rate-limit';
import { randomUUID } from 'node:crypto';

export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Please sign in to continue' }, { status: 401 });
        if (!webCheckoutEnabled()) return NextResponse.json({ error: 'Web checkout is currently unavailable' }, { status: 503 });

        const body = await req.json().catch(() => null);
        if (typeof body?.planId !== 'string' && typeof body?.planName !== 'string') {
            return NextResponse.json({ error: 'Choose a plan' }, { status: 400 });
        }
        const db = firebaseAdmin.firestore();
        const limited = await enforceRateLimits(db, [{ rule: RATE_RULES.checkoutPerVendor, identity: user.sub }]);
        if (limited) return limited;

        const vendor = await db.collection('vendors').doc(user.sub).get();
        if (!vendor.exists) return NextResponse.json({ error: 'Account not found' }, { status: 404 });
        const access = billingAccess(vendor.data()!);
        if (access.planType === 'LIFETIME' || access.source === 'PLAY_STORE' || access.source === 'APP_STORE') {
            return NextResponse.json({ error: 'You already have access through your current plan' }, { status: 409 });
        }
        const plans = await webPlans(db);
        const plan = plans.find((item) => item.id === body.planId ||
            (body.planId === undefined && item.legacyName === body.planName));
        if (!plan) return NextResponse.json({ error: 'This plan is unavailable' }, { status: 404 });

        const order = await getRazorpay().orders.create({
            amount: Number(plan.amountMinor),
            currency: 'INR',
            receipt: `sub_${randomUUID().replaceAll('-', '')}`,
            notes: { planId: plan.id, vendorId: user.sub },
        });
        await db.collection('payment_orders').doc(order.id).create({
            vendorId: user.sub,
            planId: plan.id,
            interval: plan.interval,
            amountMinor: plan.amountMinor,
            currency: 'INR',
            status: 'CREATED',
            createdAt: new Date(),
        });
        return NextResponse.json({
            id: order.id, amount: order.amount, currency: order.currency, keyId: razorpayKeyId(),
        });
    } catch (error) {
        console.error('Create order error:', error);
        return NextResponse.json({ error: 'Could not start checkout. Please try again.' }, { status: 502 });
    }
}
