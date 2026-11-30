import { NextResponse } from 'next/server';
import { enforceRateLimits, clientIp, RATE_RULES } from '@/lib/rate-limit';
import { getJwtSecret } from '@/lib/jwt-secret';
import { firebaseAdmin, isDatabaseConfigured, databaseUnavailableBody } from '@/lib/firebase-admin';
import { AuthInputError, validateBusinessName, validatePassword, validatePhone } from '@/lib/auth-validation';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

export const dynamic = 'force-dynamic';


/**
 * Create a merchant account.
 * Phone uniqueness is enforced atomically by `phone_index/{searchKey}`
 * (created in the same transaction as the account), plus a lookup for
 * accounts that predate the index.
 */
export async function POST(req: Request) {
    try {
        if (!isDatabaseConfigured()) {
            return corsResponse(NextResponse.json(databaseUnavailableBody(), { status: 503 }));
        }
        const db = firebaseAdmin.firestore();
        const limited = await enforceRateLimits(db, [
            { rule: RATE_RULES.registerPerIp, identity: clientIp(req) },
        ]);
        if (limited) return corsResponse(limited as NextResponse);

        let body: any;
        try {
            body = await req.json();
        } catch {
            return corsResponse(NextResponse.json({ error: 'Invalid request' }, { status: 400 }));
        }

        let businessName: string, phoneNumber: string, searchKey: string, password: string;
        try {
            businessName = validateBusinessName(body?.businessName);
            ({ phoneNumber, searchKey } = validatePhone(body?.phoneNumber));
            password = validatePassword(body?.password, { phone: phoneNumber });
        } catch (e) {
            if (e instanceof AuthInputError) {
                return corsResponse(NextResponse.json({ error: e.message, field: e.field }, { status: 400 }));
            }
            throw e;
        }

        // Accounts created before the phone index existed.
        const [byRaw, byKey] = await Promise.all([
            db.collection('vendors').where('phoneNumber', '==', phoneNumber).limit(1).get(),
            db.collection('vendors').where('phoneSearchKey', '==', searchKey).limit(1).get(),
        ]);
        if (!byRaw.empty || !byKey.empty) {
            return corsResponse(NextResponse.json({ error: 'This phone number is already registered. Sign in instead.', field: 'phoneNumber' }, { status: 409 }));
        }

        const hashedPassword = await bcrypt.hash(password, 12);
        const vendorRef = db.collection('vendors').doc();
        const indexRef = db.collection('phone_index').doc(searchKey);
        const now = new Date();

        const created = await db.runTransaction(async (t) => {
            if ((await t.get(indexRef)).exists) return false;
            t.create(indexRef, { vendorId: vendorRef.id, createdAt: now });
            t.create(vendorRef, {
                id: vendorRef.id,
                businessName,
                phoneNumber,
                phoneSearchKey: searchKey,
                password: hashedPassword,
                language: 'English',
                createdAt: now,
                updatedAt: now,
                plan: 'LIFETIME',
                planStatus: 'ACTIVE',
                trialStartDate: now,
                subscriptionEndDate: new Date('2100-01-01'),
                preferences: { quietMode: false, quietStart: null, quietEnd: null, enabledCategories: [] },
                totalCustomers: 0,
                totalPending: 0,
            });
            return true;
        });
        if (!created) {
            return corsResponse(NextResponse.json({ error: 'This phone number is already registered. Sign in instead.', field: 'phoneNumber' }, { status: 409 }));
        }

        const token = jwt.sign({ sub: vendorRef.id, phone: phoneNumber, role: 'VENDOR' }, getJwtSecret(), { expiresIn: '7d' });
        return corsResponse(NextResponse.json({
            access_token: token,
            role: 'VENDOR',
            vendor: { id: vendorRef.id, phone: phoneNumber, businessName },
        }, { status: 201 }));
    } catch (error) {
        console.error('Register error:', (error as Error)?.message);
        return corsResponse(NextResponse.json({ error: 'Could not create your account. Please try again.' }, { status: 500 }));
    }
}

function normalizePhone(input: string) {
    const digits = String(input ?? '').replace(/\D/g, '');
    if (!digits) return '';
    return digits.length > 10 ? digits.slice(-10) : digits;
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
