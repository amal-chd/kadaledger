import { newTrial } from '@/lib/payments/access';
import { NextResponse } from 'next/server';
import { issueVendorToken, suspended } from '@/lib/vendor-session';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { normalizePhone } from '@/lib/phone';
import { clientIp, enforceRateLimits, RATE_RULES } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';



export async function POST(req: Request) {
    try {
        const { phoneNumber, otp } = await req.json().catch(() => null) ?? {};

        if (typeof phoneNumber !== 'string' || typeof otp !== 'string' || !phoneNumber || !otp || phoneNumber.includes('/')) {
            return NextResponse.json({ error: 'Phone number and OTP are required' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        // A short code can be guessed, so count tries per address and per phone number.
        const limited = await enforceRateLimits(db, [
            { rule: RATE_RULES.loginPerIp, identity: clientIp(req) },
            { rule: RATE_RULES.otpPerPhone, identity: phoneNumber },
        ]);
        if (limited) return limited;

        const searchKey = normalizePhone(phoneNumber);
        if (!searchKey) return NextResponse.json({ error: 'Invalid phone' }, { status: 400 });
        const otpRef = db.collection('otps').doc(phoneNumber);
        const indexRef = db.collection('phone_index').doc(searchKey);
        const vendors = db.collection('vendors');
        const result = await db.runTransaction(async tx => {
            const code = await tx.get(otpRef);
            const end = code.get('expiresAt');
            const until = end?.toMillis?.() ?? Date.parse(end);
            if (!code.exists || code.get('code') !== otp || !Number.isFinite(until) || until <= Date.now()) return null;
            const index = await tx.get(indexRef);
            const known = index.get('vendorId');
            const existing = known ? await tx.get(vendors.doc(known)) :
                (await tx.get(vendors.where('phoneNumber', '==', phoneNumber).limit(1))).docs[0];
            const now = new Date();
            if (existing?.exists) {
                const vendor = existing.data()!;
                // A suffix match alone is not proof of ownership of an international number.
                if (String(vendor.phoneNumber).replace(/\D/g, '') !== phoneNumber.replace(/\D/g, '')) return null;
                tx.delete(otpRef);
                return { id: existing.id, vendor };
            }
            if (known || !(await tx.get(vendors.where('phoneSearchKey', '==', searchKey).limit(1))).empty) return null;
            const ref = vendors.doc();
            const vendor = { id: ref.id, phoneNumber, phoneSearchKey: searchKey, businessName: null,
                createdAt: now, updatedAt: now, plan: 'FREE', planStatus: 'ACTIVE', ...newTrial(now), totalCustomers: 0, totalPending: 0 };
            tx.create(ref, vendor);
            tx.create(indexRef, { vendorId: ref.id, createdAt: now });
            tx.delete(otpRef);
            return { id: ref.id, vendor };
        });
        if (!result) return NextResponse.json({ error: 'Invalid or expired code' }, { status: 401 });
        const { id, vendor } = result;
        if (suspended(vendor)) return NextResponse.json({ error: 'This account is suspended. Contact support.' }, { status: 403 });
        return NextResponse.json({
            access_token: issueVendorToken(id, vendor),
            vendor: { id, phone: vendor.phoneNumber, businessName: vendor.businessName },
        });

    } catch (error) {
        console.error('Verify error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
