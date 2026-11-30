import { timingSafeEqual } from 'crypto';

/**
 * Authorises Vercel Cron / scheduler calls. Fails closed: if CRON_SECRET is
 * unset, nothing is authorised. (The previous inline check compared against
 * `Bearer ${process.env.CRON_SECRET}`, which accepted the literal header
 * "Bearer undefined" whenever the secret was missing.)
 */
export function isAuthorizedCron(req: Request): boolean {
    const secret = process.env.CRON_SECRET;
    if (!secret || secret.length < 16) return false;
    const header = req.headers.get('authorization') ?? '';
    const expected = Buffer.from(`Bearer ${secret}`);
    const actual = Buffer.from(header);
    return actual.length === expected.length && timingSafeEqual(actual, expected);
}
