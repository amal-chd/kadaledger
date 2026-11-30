import { randomBytes } from 'crypto';

/**
 * Single source of the JWT signing secret.
 *
 * Previously 18 route files each declared
 *   `process.env.JWT_SECRET || 'super-secret-key'`
 * which meant that if the env var was ever missing, anyone could forge
 * vendor *and* ADMIN tokens with a publicly known string.
 *
 * Rules:
 * - production: JWT_SECRET must be set, otherwise every sign/verify throws
 *   (callers are inside try/catch and answer 401/500 — no token is ever
 *   issued or accepted with a guessable key).
 * - non-production: if unset, a random per-process secret is used, so there
 *   is still no well-known key. Tokens then do not survive a restart.
 *
 * Resolved lazily (not at import time) so `next build` does not need secrets.
 */
let devFallback: string | null = null;
let warnedShort = false;

export function getJwtSecret(): string {
    const secret = process.env.JWT_SECRET;

    if (secret && secret.length > 0) {
        if (secret.length < 32 && process.env.NODE_ENV === 'production' && !warnedShort) {
            warnedShort = true;
            console.warn('[security] JWT_SECRET is shorter than 32 characters; rotate it to a longer random value.');
        }
        return secret;
    }

    if (process.env.NODE_ENV === 'production') {
        throw new Error('JWT_SECRET is not configured. Refusing to sign or verify tokens.');
    }

    if (!devFallback) {
        devFallback = randomBytes(48).toString('hex');
        console.warn('[security] JWT_SECRET not set; using a random per-process secret (development only).');
    }
    return devFallback;
}
