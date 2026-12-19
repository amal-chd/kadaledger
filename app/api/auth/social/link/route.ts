import { NextResponse } from 'next/server';
import { FieldValue } from 'firebase-admin/firestore';
import { getJwtPayload } from '@/lib/auth';
import { databaseUnavailableBody, firebaseAdmin, isDatabaseConfigured } from '@/lib/firebase-admin';
import { enforceRateLimits, RATE_RULES } from '@/lib/rate-limit';
import { identityRef, parseProvider, signInMethods, SocialAuthError, verifySocialToken } from '@/lib/social-auth';

export const dynamic = 'force-dynamic';

/** Connect Google or Apple to the signed-in ledger. Body: { provider, idToken, nonce? }. */
export async function POST(req: Request) {
    return handle(async (vendorId, db) => {
        const { provider, subject } = await verifySocialToken(await req.json().catch(() => null));
        const idRef = identityRef(db, provider, subject);
        const vendorRef = db.collection('vendors').doc(vendorId);
        return db.runTransaction(async (t) => {
            const [identity, vendor] = await Promise.all([t.get(idRef), t.get(vendorRef)]);
            if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            const held = identity.get('vendorId');
            if (held && held !== vendorId && (await t.get(db.collection('vendors').doc(held))).exists) {
                return NextResponse.json({ error: 'That account already opens another ledger.' }, { status: 409 });
            }
            const current = vendor.get(`signInProviders.${provider}`);
            if (current && current !== subject) {
                return NextResponse.json({ error: 'Disconnect the account in use first.' }, { status: 409 });
            }
            t.set(idRef, { vendorId, provider, createdAt: new Date() });
            t.update(vendorRef, { [`signInProviders.${provider}`]: subject, updatedAt: new Date() });
            return NextResponse.json({ signInMethods: { ...signInMethods(vendor.data()!), [provider]: true } });
        });
    });
}

/** Disconnect: ?provider=google|apple. Refused when it is the only way in. */
export async function DELETE(req: Request) {
    return handle(async (vendorId, db) => {
        const provider = parseProvider(new URL(req.url).searchParams.get('provider'));
        const vendorRef = db.collection('vendors').doc(vendorId);
        return db.runTransaction(async (t) => {
            const vendor = await t.get(vendorRef);
            if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
            const left = { ...signInMethods(vendor.data()!), [provider]: false };
            if (!Object.values(left).some(Boolean)) {
                return NextResponse.json({ error: 'This is the only way to open your ledger, so it has to stay.' }, { status: 409 });
            }
            const subject = vendor.get(`signInProviders.${provider}`);
            if (subject) {
                t.delete(identityRef(db, provider, subject));
                t.update(vendorRef, { [`signInProviders.${provider}`]: FieldValue.delete(), updatedAt: new Date() });
            }
            return NextResponse.json({ signInMethods: left });
        });
    });
}

async function handle(run: (vendorId: string, db: FirebaseFirestore.Firestore) => Promise<NextResponse>) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        if (!isDatabaseConfigured()) return NextResponse.json(databaseUnavailableBody(), { status: 503 });
        const db = firebaseAdmin.firestore();
        const limited = await enforceRateLimits(db, [{ rule: RATE_RULES.loginPerPhone, identity: `link:${user.sub}` }]);
        return limited ?? (await run(user.sub, db));
    } catch (e) {
        // 400, not 401: the app's own session is still good.
        if (e instanceof SocialAuthError) return NextResponse.json({ error: e.message }, { status: e.status === 401 ? 400 : e.status });
        console.error('Account link error:', (e as Error)?.message);
        return NextResponse.json({ error: 'Could not update your sign-in. Please try again.' }, { status: 500 });
    }
}
