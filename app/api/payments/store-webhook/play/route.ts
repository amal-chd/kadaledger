import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { acknowledgePlayPurchase, isAuthenticatedPlayPush, validPlayToken, verifyPlayPurchase } from '@/lib/payments/google-play';
import { InvalidStorePurchase, PLAY_LIFETIME, PLAY_PACKAGE, saveStorePurchase } from '@/lib/payments/store-payments';

export async function POST(request: Request) {
    try {
        if (!await isAuthenticatedPlayPush(request)) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const body = await request.json();
        const event = JSON.parse(Buffer.from(body.message.data, 'base64').toString());
        if (event.packageName !== PLAY_PACKAGE) return NextResponse.json({ received: true });
        const single = event.oneTimeProductNotification;
        if (single && single.sku !== PLAY_LIFETIME) return NextResponse.json({ received: true });
        const lifetime = single || event.voidedPurchaseNotification?.productType === 2;
        const token = single?.purchaseToken ?? event.subscriptionNotification?.purchaseToken ??
            event.voidedPurchaseNotification?.purchaseToken;
        if (!validPlayToken(token)) return NextResponse.json({ received: true });
        const verified = await verifyPlayPurchase(token, lifetime ? PLAY_LIFETIME : undefined);
        if (verified) {
            const saved = await saveStorePurchase(firebaseAdmin.firestore(), verified.purchase);
            if (saved.active && verified.shouldAcknowledge) await acknowledgePlayPurchase(token, verified.productId);
        }
        return NextResponse.json({ received: true });
    } catch (error) {
        if (error instanceof InvalidStorePurchase) return NextResponse.json({ received: true });
        return NextResponse.json({ error: 'Play notification could not be processed' }, { status: 503 });
    }
}
