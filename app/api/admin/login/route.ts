import { NextResponse } from 'next/server';
import { enforceRateLimits, clientIp, RATE_RULES } from '@/lib/rate-limit';
import { firebaseAdmin, isUsingFirestoreEmulator } from '@/lib/firebase-admin';
import { getJwtSecret } from '@/lib/jwt-secret';
import jwt from 'jsonwebtoken';


export const dynamic = 'force-dynamic';

export async function POST(req: Request) {
    try {
        const limited = await enforceRateLimits(firebaseAdmin.firestore(), [
            { rule: RATE_RULES.adminLoginPerIp, identity: clientIp(req) },
            { rule: RATE_RULES.adminLoginTotal, identity: 'all' },
        ]);
        if (limited) return limited;

        const body = await req.json();
        const email = String(body?.email ?? '').trim();
        const password = String(body?.password ?? '');

        const envAdminPassword = process.env.ADMIN_PASSWORD || (isUsingFirestoreEmulator() ? 'admin123' : null);
        const isDefaultAdmin = (email === 'admin' || email === 'admin@kadaledger.com') && envAdminPassword && password === envAdminPassword;
        if (!isDefaultAdmin) {
            return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
        }

        const accessToken = jwt.sign(
            { sub: 'admin', role: 'ADMIN', email: email || 'admin@kadaledger.com' },
            getJwtSecret(),
            { expiresIn: '7d' }
        );

        return NextResponse.json({
            access_token: accessToken,
            role: 'ADMIN',
            message: 'Admin login successful',
        });
    } catch (error) {
        console.error('Admin login error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
