import { issueVendorToken } from '@/lib/vendor-session';
import { NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { firebaseAdmin, isDatabaseConfigured, databaseUnavailableBody } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { AuthInputError, validatePassword } from '@/lib/auth-validation';
import { enforceRateLimits, RATE_RULES } from '@/lib/rate-limit';

export const dynamic = 'force-dynamic';

/** Change password: requires the current password. Body: { currentPassword, newPassword }. */
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        if (!isDatabaseConfigured()) return NextResponse.json(databaseUnavailableBody(), { status: 503 });
        const db = firebaseAdmin.firestore();
        // Same budget as login per account: guessing the current password here is guessing a login.
        const limited = await enforceRateLimits(db, [{ rule: RATE_RULES.loginPerPhone, identity: `pw:${user.sub}` }]);
        if (limited) return limited;

        let body: any;
        try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid request' }, { status: 400 }); }
        const current = typeof body?.currentPassword === 'string' ? body.currentPassword : '';
        const ref = db.collection('vendors').doc(user.sub);
        const vendor = await ref.get();
        if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const hash = vendor.get('password');
        if (!hash || !(await bcrypt.compare(current, hash))) {
            return NextResponse.json({ error: 'Your current password is incorrect', field: 'currentPassword' }, { status: 400 });
        }
        let next: string;
        try {
            next = validatePassword(body?.newPassword, { phone: vendor.get('phoneNumber') });
        } catch (e) {
            if (e instanceof AuthInputError) return NextResponse.json({ error: e.message, field: 'newPassword' }, { status: 400 });
            throw e;
        }
        if (await bcrypt.compare(next, hash)) {
            return NextResponse.json({ error: 'Choose a password different from your current one', field: 'newPassword' }, { status: 400 });
        }
        const sessionVersion = (vendor.get('sessionVersion') ?? 0) + 1;
        const password = await bcrypt.hash(next, 12);
        const saved = await db.runTransaction(async tx => {
            const current = await tx.get(ref);
            if (!current.exists || current.get('password') !== hash || (current.get('sessionVersion') ?? 0) !== (user.sessionVersion ?? 0)) return false;
            tx.update(ref, { password, sessionVersion, passwordChangedAt: new Date(), updatedAt: new Date() });
            return true;
        });
        if (!saved) return NextResponse.json({ error: 'Your account changed. Sign in again.' }, { status: 409 });
        return NextResponse.json({ success: true, access_token: issueVendorToken(user.sub, { phoneNumber: user.phone, sessionVersion }) });
    } catch (error) {
        console.error('Change password error:', (error as Error)?.message);
        return NextResponse.json({ error: 'Could not change your password. Please try again.' }, { status: 500 });
    }
}
