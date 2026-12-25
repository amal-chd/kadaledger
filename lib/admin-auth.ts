import { NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { getJwtSecret } from '@/lib/jwt-secret';

/** Checks the admin bearer token. Returns a response to send back when it is missing or wrong. */
export function adminGuard(req: Request): NextResponse | null {
    const header = req.headers.get('Authorization');
    if (!header?.startsWith('Bearer ')) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    try {
        const payload = jwt.verify(header.slice(7), getJwtSecret());
        if (typeof payload !== 'object' || payload.role !== 'ADMIN') return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
        return null;
    } catch {
        return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
    }
}

/** Firestore timestamps, Dates, epoch numbers and ISO strings, as a Date or null. */
export function toDate(value: unknown): Date | null {
    if (value == null || value === '') return null;
    if (value instanceof Date) return Number.isNaN(+value) ? null : value;
    if (typeof value === 'object' && 'toDate' in value && typeof (value as { toDate: unknown }).toDate === 'function') {
        return (value as { toDate: () => Date }).toDate();
    }
    const date = new Date(typeof value === 'string' || typeof value === 'number' ? value : NaN);
    return Number.isNaN(+date) ? null : date;
}
