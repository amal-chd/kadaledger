import { sessionAllowed } from './vendor-session';
import { headers } from 'next/headers';
import { getJwtSecret } from '@/lib/jwt-secret';
import jwt from 'jsonwebtoken';

export interface UserPayload {
    sub: string;
    phone: string;
    role?: 'VENDOR';
    sessionVersion?: number;
    /** The shop's own time zone, when it has one; it decides the business day. */
    timeZone?: string;
}

/**
 * Verifies a VENDOR bearer token. Admin tokens are refused (SEC-08): they
 * share the signing secret, and vendor routes treat `sub` as a vendor id, so
 * an admin token used to read/write `vendors/admin/…`.
 *
 * Tokens issued before roles existed carry no `role`; they are still vendor
 * tokens and keep working until they expire.
 */
export function verifyVendorToken(token: string): UserPayload | null {
    try {
        const decoded = jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as jwt.JwtPayload;
        if (!decoded || typeof decoded.sub !== 'string' || !decoded.sub) return null;
        if (decoded.role !== undefined && decoded.role !== 'VENDOR') return null;
        if (decoded.sub === 'admin' || decoded.sub.includes('/')) return null;
        return { sub: decoded.sub, phone: String(decoded.phone ?? ''), role: 'VENDOR', sessionVersion: decoded.sessionVersion ?? 0 };
    } catch {
        return null;
    }
}

export function bearerToken(authHeader: string | null | undefined): string | null {
    if (!authHeader?.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token || null;
}

export async function activeVendor(authHeader: string | null) {
    const token = bearerToken(authHeader);
    const user = token && verifyVendorToken(token);
    if (!user) return null;
    // A signed token alone must never grant access after closure or suspension.
    const { firebaseAdmin } = await import('./firebase-admin');
    const ref = firebaseAdmin.firestore().collection('vendors').doc(user.sub);
    const [account] = await ref.firestore.getAll(ref, { fieldMask: ['sessionVersion', 'accessSuspended', 'planStatus', 'subscription.status', 'timezone', 'timeZone'] });
    if (!sessionAllowed(account.data(), user.sessionVersion)) return null;
    const zone = account.get('timezone') || account.get('timeZone');
    return typeof zone === 'string' && zone ? { ...user, timeZone: zone } : user;
}

export async function getJwtPayload(): Promise<UserPayload | null> {
    try {
        const headersList = await headers();
        return activeVendor(headersList.get('authorization'));
    } catch {
        return null;
    }
}
