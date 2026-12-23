import { NextResponse } from 'next/server';
import { enforceRateLimits, clientIp, RATE_RULES } from '@/lib/rate-limit';
import { firebaseAdmin, isDatabaseConfigured, databaseUnavailableBody } from '@/lib/firebase-admin';
import bcrypt from 'bcryptjs';
import { issueVendorToken, suspended } from '@/lib/vendor-session';
import { normalizePhone } from '@/lib/phone';

export const dynamic = 'force-dynamic';


export async function POST(req: Request) {
    try {
        const body = await req.json().catch(() => null) ?? {};
        const { phoneNumber, password } = body;

        if (typeof phoneNumber !== 'string' || typeof password !== 'string' || !phoneNumber || !password) {
            return NextResponse.json({ error: 'Phone number and password are required' }, { status: 400 });
        }
        if (!isDatabaseConfigured()) {
            return corsResponse(NextResponse.json(databaseUnavailableBody(), { status: 503 }));
        }

        // Brute-force protection: per client IP and per account (SEC-03).
        const limited = await enforceRateLimits(firebaseAdmin.firestore(), [
            { rule: RATE_RULES.loginPerIp, identity: clientIp(req) },
            { rule: RATE_RULES.loginPerPhone, identity: normalizePhone(String(phoneNumber)) || String(phoneNumber) },
        ]);
        if (limited) return corsResponse(limited as NextResponse);

        // Admins sign in at /api/admin/login, which has its own stricter limits.
        // Find Vendor in Firestore (supports formatted phone variants)
        const db = firebaseAdmin.firestore();
        const vendorDoc = await findVendorByPhone(db, phoneNumber);

        const vendor = vendorDoc?.data();
        if (!vendorDoc || !vendor) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const vendorId = vendorDoc.id;

        // Verify Password
        if (!vendor.password) {
            return corsResponse(NextResponse.json({ error: 'This account has no password set. Please contact support to set one.' }, { status: 400 }));
        }

        const isValid = await bcrypt.compare(password, vendor.password);

        if (!isValid) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        if (suspended(vendor)) return NextResponse.json({ error: 'This account is suspended. Contact support.' }, { status: 403 });
        const token = issueVendorToken(vendorId, vendor);

        return corsResponse(NextResponse.json({
            access_token: token,
            role: 'VENDOR',
            vendor: {
                id: vendorId,
                phone: vendor.phoneNumber,
                businessName: vendor.businessName,
            }
        }));

    } catch (error) {
        console.error('Login error:', error);
        return corsResponse(NextResponse.json({ error: 'Internal server error' }, { status: 500 }));
    }
}

export async function OPTIONS() {
    return handleOptions();
}

function corsResponse(res: NextResponse) {
    res.headers.set('Access-Control-Allow-Origin', '*');
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS, PATCH');
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    return res;
}

function handleOptions() {
    return new NextResponse(null, {
        status: 204,
        headers: {
            'Access-Control-Allow-Origin': '*',
            'Access-Control-Allow-Methods': 'GET, POST, OPTIONS, PATCH',
            'Access-Control-Allow-Headers': 'Content-Type, Authorization',
        },
    });
}

async function findVendorByPhone(
    db: FirebaseFirestore.Firestore,
    inputPhone: string
) {
    const input = String(inputPhone ?? '').trim();
    const normalizedInput = normalizePhone(input);

    if (normalizedInput) {
        const bySearchKey = await db
            .collection('vendors')
            .where('phoneSearchKey', '==', normalizedInput)
            .limit(1)
            .get();
        if (!bySearchKey.empty) {
            return bySearchKey.docs[0];
        }
    }

    const candidates = buildPhoneCandidates(input);

    for (const candidate of candidates.stringCandidates) {
        const snapshot = await db
            .collection('vendors')
            .where('phoneNumber', '==', candidate)
            .limit(1)
            .get();
        if (!snapshot.empty) {
            return snapshot.docs[0];
        }
    }

    for (const candidate of candidates.numberCandidates) {
        const snapshot = await db
            .collection('vendors')
            .where('phoneNumber', '==', candidate)
            .limit(1)
            .get();
        if (!snapshot.empty) {
            return snapshot.docs[0];
        }
    }

    // Fallback for legacy mixed formats in existing data. It reads every account's
    // phone field, so turn it off with DISABLE_LEGACY_PHONE_SCAN=true once
    // scripts/firestore-bootstrap.js has backfilled phoneSearchKey everywhere.
    if (!normalizedInput || process.env.DISABLE_LEGACY_PHONE_SCAN === 'true') {
        return null;
    }

    const vendorsSnapshot = await db.collection('vendors').select('phoneNumber').get();
    const match = vendorsSnapshot.docs.find((doc) => {
            const phone = doc.data()?.phoneNumber;
            const normalizedStored = normalizePhone(String(phone ?? ''));
            return normalizedStored !== '' && normalizedStored === normalizedInput;
        });
    // The scan read only the phone field; load the whole account for the password check.
    return match ? await match.ref.get() : null;
}

function buildPhoneCandidates(input: string) {
    const normalized = normalizePhone(input);
    const set = new Set<string>();

    if (input) {
        set.add(input);
    }
    if (normalized) {
        set.add(normalized);
        set.add(`+${normalized}`);
        set.add(`+91${normalized}`);
        set.add(`91${normalized}`);
        set.add(`0${normalized}`);
    }

    const numberCandidates = [...set]
        .map((value) => Number(value))
        .filter((value) => Number.isFinite(value) && value > 0);

    return {
        stringCandidates: [...set],
        numberCandidates,
    };
}

