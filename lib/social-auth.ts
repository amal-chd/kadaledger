import { createHash, createPublicKey, type JsonWebKey, type KeyObject } from 'crypto';
import type { Firestore } from 'firebase-admin/firestore';
import jwt from 'jsonwebtoken';

/**
 * Sign in with Google and Apple.
 *
 * The app sends the provider's ID token. It is accepted only when the
 * provider's published key signed it, for this app, and it hasn't expired.
 * The account is found by the provider's permanent user id (`sub`) and never
 * by email or phone, so nobody can reach a ledger by matching an address.
 */

export type SocialProvider = 'google' | 'apple';

export class SocialAuthError extends Error {
    constructor(message: string, readonly status: 400 | 401 | 503) {
        super(message);
        this.name = 'SocialAuthError';
    }
}

const PROVIDERS = {
    google: {
        name: 'Google',
        keys: 'https://www.googleapis.com/oauth2/v3/certs',
        issuer: ['https://accounts.google.com', 'accounts.google.com'] as [string, ...string[]],
        // The web client id, which the apps' tokens are also made for, and any others.
        audience: () => [...list(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID), ...list(process.env.GOOGLE_SIGN_IN_CLIENT_IDS)],
    },
    apple: {
        name: 'Apple',
        keys: 'https://appleid.apple.com/auth/keys',
        issuer: ['https://appleid.apple.com'] as [string, ...string[]],
        // The iPhone app's bundle id, and the Services ID used on the web and Android.
        audience: () => [...list(process.env.NEXT_PUBLIC_APPLE_SERVICES_ID), ...list(process.env.APPLE_SIGN_IN_CLIENT_IDS || process.env.APPLE_BUNDLE_ID || 'in.thekada.kadaLedger')],
    },
};

export const ANDROID_PACKAGE = 'com.thekadaledger.app';

function list(value: string | undefined): string[] {
    return (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);
}

const KEYS_TTL_MS = 60 * 60 * 1000;
const REFETCH_GAP_MS = 30 * 1000;
const cache = new Map<SocialProvider, { at: number; keys: Map<string, KeyObject> }>();

async function signingKey(provider: SocialProvider, kid: string): Promise<KeyObject | undefined> {
    const held = cache.get(provider);
    const age = held ? Date.now() - held.at : Infinity;
    // An unknown key id means the provider rotated its keys; the gap stops
    // made-up key ids from turning into a stream of requests.
    if (held && age < KEYS_TTL_MS && (held.keys.has(kid) || age < REFETCH_GAP_MS)) return held.keys.get(kid);
    try {
        const res = await fetch(PROVIDERS[provider].keys, { signal: AbortSignal.timeout(8000), cache: 'no-store' });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { keys: (JsonWebKey & { kid: string })[] };
        const keys = new Map(body.keys.map((k) => [k.kid, createPublicKey({ key: k, format: 'jwk' })]));
        cache.set(provider, { at: Date.now(), keys });
        return keys.get(kid);
    } catch (e) {
        if (held?.keys.has(kid)) return held.keys.get(kid);
        console.error(`[social-auth] could not load ${provider} keys:`, (e as Error).message);
        throw new SocialAuthError(`${PROVIDERS[provider].name} can't be reached right now. Please try again.`, 503);
    }
}

export function parseProvider(value: unknown): SocialProvider {
    if (value === 'google' || value === 'apple') return value;
    throw new SocialAuthError('Choose Google or Apple', 400);
}

/** Verifies the token in a request body and returns who it belongs to. */
export async function verifySocialToken(body: any): Promise<{ provider: SocialProvider; subject: string; adminEmail?: string }> {
    const provider = parseProvider(body?.provider);
    const { name, audience, issuer } = PROVIDERS[provider];
    const idToken = body?.idToken;
    if (typeof idToken !== 'string' || !idToken || idToken.length > 8192) {
        throw new SocialAuthError(`${name} sign-in did not finish. Please try again.`, 400);
    }
    const accepted = audience();
    if (!accepted.length) throw new SocialAuthError(`${name} sign-in isn't available yet.`, 503);

    const failed = new SocialAuthError(`${name} sign-in has expired. Please try again.`, 401);
    const kid = jwt.decode(idToken, { complete: true })?.header.kid;
    const key = kid ? await signingKey(provider, kid) : undefined;
    if (!key) throw failed;
    let claims: jwt.JwtPayload;
    try {
        claims = jwt.verify(idToken, key, {
            algorithms: ['RS256'],
            issuer,
            audience: accepted as [string, ...string[]],
        }) as jwt.JwtPayload;
    } catch {
        throw failed;
    }
    if (typeof claims.sub !== 'string' || !claims.sub) throw failed;
    // Ties the token to the request that was made, so a captured one is no use.
    // Google's app SDKs don't take a nonce from us; its web page does.
    const googleWeb = provider === 'google' && list(process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID).includes(claims.azp);
    const nonce = typeof body?.nonce === 'string' ? body.nonce : '';
    if (provider === 'apple' || googleWeb || nonce) {
        if (!nonce || claims.nonce !== createHash('sha256').update(nonce).digest('hex')) throw failed;
    }
    // Only a nonce-bound web login can open the admin panel. Vendor identities
    // continue to use the permanent provider subject, never a submitted email.
    const admin = process.env.ADMIN_GOOGLE_EMAIL?.trim().toLowerCase();
    if (provider === 'google' && nonce && admin?.endsWith('@gmail.com') &&
        claims.aud === process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() &&
        (!claims.azp || claims.azp === claims.aud) && typeof claims.exp === 'number' &&
        claims.email_verified === true && typeof claims.email === 'string' &&
        claims.email.toLowerCase() === admin) {
        return { provider, subject: claims.sub, adminEmail: admin };
    }
    return { provider, subject: claims.sub };
}

/** One document per Google or Apple account; it names the ledger it opens. */
export function identityRef(db: Firestore, provider: SocialProvider, subject: string) {
    const id = createHash('sha256').update(subject).digest('hex');
    return db.collection('auth_identities').doc(`${provider}_${id}`);
}

/** How this account can be signed in to. */
export function signInMethods(vendor: FirebaseFirestore.DocumentData) {
    return {
        password: Boolean(vendor.password && vendor.phoneNumber),
        google: Boolean(vendor.signInProviders?.google),
        apple: Boolean(vendor.signInProviders?.apple),
    };
}
