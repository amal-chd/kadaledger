import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { webCheckoutEnabled } from '@/lib/payments/access';
import { FREE_PLAN, webPlans } from '@/lib/payments/catalog';

export const dynamic = 'force-dynamic';

export async function GET() {
    try {
        const plans = webCheckoutEnabled() ? await webPlans(firebaseAdmin.firestore()) : [];
        return NextResponse.json([FREE_PLAN, ...plans.map(({ id, name, price, interval }) => ({ id, name, price, interval }))]);
    } catch {
        return NextResponse.json({ error: 'Plans could not be loaded' }, { status: 503 });
    }
}
