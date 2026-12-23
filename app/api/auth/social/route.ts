import { issueVendorToken, suspended } from '@/lib/vendor-session';
import { newTrial } from '@/lib/payments/access';
import { NextResponse } from 'next/server';
import { signupTimeZone } from '@/lib/time-context';
import jwt from 'jsonwebtoken';
import { AuthInputError, validateBusinessName } from '@/lib/auth-validation';
import { databaseUnavailableBody, firebaseAdmin, isDatabaseConfigured } from '@/lib/firebase-admin';
import { getJwtSecret } from '@/lib/jwt-secret';
import { clientIp, enforceRateLimits, RATE_RULES } from '@/lib/rate-limit';
import { identityRef, SocialAuthError, verifySocialToken } from '@/lib/social-auth';

export const dynamic = 'force-dynamic';

/**
 * Sign in, or sign up, with Google or Apple.
 * Body: { provider, idToken, nonce?, businessName? }.
 *
 * A known account is signed in. An unknown one needs `businessName`; without
 * it the answer is 404 `needs_business_name` and nothing is created.
 */
export async function POST(req: Request) {
    try {
        if (!isDatabaseConfigured()) return NextResponse.json(databaseUnavailableBody(), { status: 503 });
        const db = firebaseAdmin.firestore();
        const limited = await enforceRateLimits(db, [{ rule: RATE_RULES.loginPerIp, identity: clientIp(req) }]);
        if (limited) return limited;

        let body: any;
        try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }

        const { provider, subject, adminEmail } = await verifySocialToken(body);
        if (adminEmail) {
            return NextResponse.json({
                access_token: jwt.sign({ sub: 'admin', role: 'ADMIN', email: adminEmail }, getJwtSecret(), { expiresIn: '7d' }),
                role: 'ADMIN',
            });
        }
        const idRef = identityRef(db, provider, subject);
        const known = (await idRef.get()).get('vendorId');
        const existing = known ? await db.collection('vendors').doc(known).get() : null;
        if (existing?.exists) return session(existing.id, existing.data()!);

        if (body?.businessName === undefined) {
            return NextResponse.json({ error: 'No ledger uses this account yet.', code: 'needs_business_name' }, { status: 404 });
        }
        const businessName = validateBusinessName(body.businessName);
        const signupLimited = await enforceRateLimits(db, [{ rule: RATE_RULES.registerPerIp, identity: clientIp(req) }]);
        if (signupLimited) return signupLimited;

        const vendorRef = db.collection('vendors').doc();
        const now = new Date();
        const vendor = {
            id: vendorRef.id,
            businessName,
            phoneNumber: null,
            phoneSearchKey: null,
            signInProviders: { [provider]: subject },
            language: 'English',
            ...(signupTimeZone(body) ? { timezone: signupTimeZone(body) } : {}),
            createdAt: now,
            updatedAt: now,
            plan: 'FREE',
            planStatus: 'ACTIVE',
            ...newTrial(now),
            preferences: { quietMode: false, quietStart: null, quietEnd: null, enabledCategories: [] },
            totalCustomers: 0,
            totalPending: 0,
        };
        // Two taps at once must open one ledger, not two.
        const other = await db.runTransaction(async (t) => {
            const held = (await t.get(idRef)).get('vendorId');
            if (held) {
                const doc = await t.get(db.collection('vendors').doc(held));
                if (doc.exists) return doc;
            }
            t.set(idRef, { vendorId: vendorRef.id, provider, createdAt: now });
            t.create(vendorRef, vendor);
            return null;
        });
        return other ? session(other.id, other.data()!) : session(vendorRef.id, vendor, true);
    } catch (e) {
        if (e instanceof SocialAuthError) return NextResponse.json({ error: e.message }, { status: e.status });
        if (e instanceof AuthInputError) return NextResponse.json({ error: e.message, field: e.field }, { status: 400 });
        console.error('Social sign-in error:', (e as Error)?.message);
        return NextResponse.json({ error: 'Could not sign you in. Please try again.' }, { status: 500 });
    }
}

function session(id: string, vendor: FirebaseFirestore.DocumentData, created = false) {
    if (suspended(vendor)) return NextResponse.json({ error: 'This account is suspended. Contact support.' }, { status: 403 });
    return NextResponse.json({
        access_token: issueVendorToken(id, vendor),
        role: 'VENDOR',
        created,
        vendor: { id, phone: vendor.phoneNumber ?? null, businessName: vendor.businessName },
    }, { status: created ? 201 : 200 });
}
