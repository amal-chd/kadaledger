import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { validAppleJws, verifyAppleNotification } from '@/lib/payments/apple-store';
import { InvalidStorePurchase, saveStorePurchase } from '@/lib/payments/store-payments';

export async function POST(request: Request) {
    const body = await request.json().catch(() => null);
    if (!validAppleJws(body?.signedPayload)) return NextResponse.json({ error: 'Invalid notification' }, { status: 400 });
    try {
        const purchase = await verifyAppleNotification(body.signedPayload);
        if (purchase) await saveStorePurchase(firebaseAdmin.firestore(), purchase);
        return NextResponse.json({ received: true });
    } catch (error) {
        if (error instanceof InvalidStorePurchase) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ error: 'Apple notification could not be processed' }, { status: 503 });
    }
}
