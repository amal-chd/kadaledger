import { headers } from 'next/headers';
import { getJwtSecret } from '@/lib/jwt-secret';
import jwt from 'jsonwebtoken';

export interface UserPayload {
    sub: string;
    phone: string;
    role?: 'VENDOR';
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
        if (decoded.sub === 'admin') return null;
        return { sub: decoded.sub, phone: String(decoded.phone ?? ''), role: 'VENDOR' };
    } catch {
        return null;
    }
}

export function bearerToken(authHeader: string | null | undefined): string | null {
    if (!authHeader?.startsWith('Bearer ')) return null;
    const token = authHeader.slice(7).trim();
    return token || null;
}

export async function getJwtPayload(): Promise<UserPayload | null> {
    try {
        const headersList = await headers();
        const token = bearerToken(headersList.get('authorization'));
        return token ? verifyVendorToken(token) : null;
    } catch {
        return null;
    }
}
