import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { enforceRateLimits, RATE_RULES } from '@/lib/rate-limit';
import { storeCheckoutEnabled } from '@/lib/payments/access';
import { acknowledgePlayPurchase, validPlayToken, verifyPlayPurchase } from '@/lib/payments/google-play';
import { validAppleJws, verifyApplePurchase } from '@/lib/payments/apple-store';
import {
    ForeignStorePurchase, InvalidStorePurchase, saveStorePurchase, storeAccountToken,
} from '@/lib/payments/store-payments';

export async function GET(request: Request) {
    const user = await getJwtPayload();
    if (!user) return NextResponse.json({ error: 'Please sign in' }, { status: 401 });
    const store = new URL(request.url).searchParams.get('source');
    if (store !== 'PLAY_STORE' && store !== 'APP_STORE') {
        return NextResponse.json({ error: 'Unsupported store' }, { status: 400 });
    }
    const headers = { 'Cache-Control': 'private, no-store' };
    if (!storeCheckoutEnabled(store, user.sub)) return NextResponse.json({ available: false }, { headers });
    try {
        const accountToken = await storeAccountToken(firebaseAdmin.firestore(), user.sub);
        return NextResponse.json({ available: true, accountToken }, { headers });
    } catch {
        return NextResponse.json({ error: 'Store purchases are temporarily unavailable' }, { status: 503, headers });
    }
}

export async function POST(request: Request) {
    const user = await getJwtPayload();
    if (!user) return NextResponse.json({ error: 'Please sign in' }, { status: 401 });
    const body = await request.json().catch(() => null);
    const google = body?.source === 'PLAY_STORE';
    const apple = body?.source === 'APP_STORE';
    const proof: unknown = body?.proof;
    if ((!google && !apple) || (google ? !validPlayToken(proof) : !validAppleJws(proof))) {
        return NextResponse.json({ error: 'Invalid purchase details' }, { status: 400 });
    }
    try {
        const db = firebaseAdmin.firestore();
        const limited = await enforceRateLimits(db, [{ rule: RATE_RULES.storeVerificationPerVendor, identity: user.sub }]);
        if (limited) return limited;
        if (google) {
            const verified = await verifyPlayPurchase(proof as string, body.productId);
            if (!verified) return NextResponse.json({ pending: true }, { status: 202 });
            const saved = await saveStorePurchase(db, verified.purchase, user.sub);
            if (saved.active && verified.shouldAcknowledge) await acknowledgePlayPurchase(proof as string, verified.productId);
            return NextResponse.json({ active: saved.active });
        }
        const purchase = await verifyApplePurchase(proof as string, user.sub);
        const saved = await saveStorePurchase(db, purchase, user.sub);
        return NextResponse.json({ active: saved.active });
    } catch (error) {
        if (error instanceof ForeignStorePurchase) return NextResponse.json({ error: error.message }, { status: 403 });
        if (error instanceof InvalidStorePurchase) return NextResponse.json({ error: error.message }, { status: 422 });
        const status = (error as { response?: { status?: number }; httpStatusCode?: number } | null);
        console.warn('Store purchase confirmation will retry', { source: body.source, upstreamStatus: status?.response?.status ?? status?.httpStatusCode });
        return NextResponse.json({ error: 'Store confirmation is temporarily unavailable' }, { status: 503 });
    }
}
