import { createHash } from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { FieldValue } from 'firebase-admin/firestore';

/**
 * Fixed-window rate limiting backed by Firestore (SEC-03).
 *
 * Serverless instances share no memory, so counters live in
 * `rate_limits/{rule}_{hash(identity)}_{window}`. Identities (IP, phone) are
 * stored only as a salted SHA-256 prefix — never raw. Each doc carries
 * `expireAt`; enable a Firestore TTL policy on that field to delete old
 * counters automatically.
 *
 * Increment-then-read (no transaction) so a flood on one key degrades into a
 * few extra allowed requests rather than transaction contention. If Firestore
 * itself errors, the request is allowed (fail-open) and logged: rate limiting
 * must not take login down.
 */

export interface RateRule {
    name: string;
    limit: number;
    windowSec: number;
}

export const RATE_RULES = {
    loginPerIp: { name: 'login_ip', limit: 20, windowSec: 15 * 60 },
    loginPerPhone: { name: 'login_phone', limit: 8, windowSec: 15 * 60 },
    otpPerPhone: { name: 'otp_phone', limit: 5, windowSec: 15 * 60 },
    adminLoginPerIp: { name: 'admin_login_ip', limit: 5, windowSec: 15 * 60 },
    // Across every address, in case one is faked or rotated.
    adminLoginTotal: { name: 'admin_login_total', limit: 50, windowSec: 15 * 60 },
    registerPerIp: { name: 'register_ip', limit: 10, windowSec: 60 * 60 },
    publicCustomerPerIp: { name: 'public_customer_ip', limit: 120, windowSec: 10 * 60 },
    reminderPerVendor: { name: 'reminder_vendor', limit: 100, windowSec: 60 * 60 },
    storeVerificationPerVendor: { name: 'store_verification_vendor', limit: 35, windowSec: 60 },
    checkoutPerVendor: { name: 'checkout_vendor', limit: 20, windowSec: 60 * 60 },
} satisfies Record<string, RateRule>;

export interface RateDecision {
    allowed: boolean;
    retryAfterSec: number;
    rule: string;
}

function hashIdentity(identity: string): string {
    const salt = process.env.RATE_LIMIT_SALT || process.env.JWT_SECRET || 'kada-rate-limit';
    return createHash('sha256').update(`${salt}:${identity}`).digest('hex').slice(0, 32);
}

export async function checkRateLimit(db: Firestore, rule: RateRule, identity: string, nowMs = Date.now()): Promise<RateDecision> {
    const window = Math.floor(nowMs / (rule.windowSec * 1000));
    const windowEndMs = (window + 1) * rule.windowSec * 1000;
    const retryAfterSec = Math.max(1, Math.ceil((windowEndMs - nowMs) / 1000));
    const ref = db.collection('rate_limits').doc(`${rule.name}_${hashIdentity(identity)}_${window}`);
    try {
        await ref.set({ count: FieldValue.increment(1), expireAt: new Date(windowEndMs + 24 * 3600 * 1000) }, { merge: true });
        const count = Number((await ref.get()).get('count') || 0);
        return { allowed: count <= rule.limit, retryAfterSec, rule: rule.name };
    } catch (err) {
        console.error('[rate-limit] check failed, allowing request', { rule: rule.name, error: (err as Error).message });
        return { allowed: true, retryAfterSec: 0, rule: rule.name };
    }
}

/**
 * Client IP as seen by the platform.
 *
 * On Vercel, `x-real-ip` and the first `x-forwarded-for` entry are set by the
 * edge and cannot be spoofed. On Cloud Run a caller can send both, and each
 * proxy only appends the address it saw, so count from the right instead:
 * TRUSTED_PROXY_HOPS is 1 for Cloud Run alone, 2 with Firebase Hosting in front.
 */
export function clientIp(req: Request): string {
    const forwarded = (req.headers.get('x-forwarded-for') || '').split(',').map((s) => s.trim()).filter(Boolean);
    const hops = Number(process.env.TRUSTED_PROXY_HOPS) || (process.env.K_SERVICE ? 1 : 0);
    if (hops > 0) return forwarded[Math.max(0, forwarded.length - hops)] || 'unknown';
    return req.headers.get('x-real-ip')?.trim() || forwarded[0] || 'unknown';
}

/** Checks every rule; returns a 429 Response if any is exceeded, else null. */
export async function enforceRateLimits(
    db: Firestore,
    checks: { rule: RateRule; identity: string | null | undefined }[]
): Promise<Response | null> {
    for (const { rule, identity } of checks) {
        if (!identity) continue;
        const d = await checkRateLimit(db, rule, identity);
        if (!d.allowed) {
            return new Response(JSON.stringify({ error: 'Too many attempts. Please wait and try again.' }), {
                status: 429,
                headers: { 'content-type': 'application/json', 'retry-after': String(d.retryAfterSec) },
            });
        }
    }
    return null;
}
