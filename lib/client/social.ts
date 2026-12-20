/**
 * Google and Apple sign-in in the browser.
 *
 * The button leaves for the provider's own page, which comes back to
 * /auth/callback with a signed token in the URL fragment (never sent to a
 * server log). The server checks the token; nothing here trusts it.
 */
export type SocialProvider = 'google' | 'apple';
export const SOCIAL_NAMES: Record<SocialProvider, string> = { apple: 'Apple', google: 'Google' };

/** What to do with the token on return. */
export type SocialIntent = { from: 'login' | 'register' | 'settings'; businessName?: string; search: string };
type Pending = SocialIntent & { provider: SocialProvider; state: string; nonce: string };
export type SocialReturn = Pending & { idToken: string | null };

export const CALLBACK_PATH = '/auth/callback';
const PENDING = 'kada:social';

// Public identifiers, not secrets. Next.js only inlines them when written out in full.
const CLIENT_IDS: Record<SocialProvider, string> = {
    apple: process.env.NEXT_PUBLIC_APPLE_SERVICES_ID?.trim() ?? '',
    google: process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID?.trim() ?? '',
};

/** Providers that can be used here. Development shows both, so the screens can be worked on. */
export const socialOffered = (['apple', 'google'] as const).filter((p) => CLIENT_IDS[p] || process.env.NODE_ENV === 'development');

const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));

/** The provider's sign-in page. No name or email is asked for: the ledger doesn't need them. */
export function providerUrl(provider: SocialProvider, { clientId, origin, state, nonceHash }: { clientId: string; origin: string; state: string; nonceHash: string }) {
    const url = new URL(provider === 'google' ? 'https://accounts.google.com/o/oauth2/v2/auth' : 'https://appleid.apple.com/auth/authorize');
    url.search = new URLSearchParams({
        client_id: clientId,
        redirect_uri: origin + CALLBACK_PATH,
        response_mode: 'fragment',
        state,
        nonce: nonceHash,
        ...(provider === 'google' ? { response_type: 'id_token', scope: 'openid', prompt: 'select_account' } : { response_type: 'code id_token' }),
    }).toString();
    return url.toString();
}

export async function startSocial(provider: SocialProvider, intent: SocialIntent) {
    const clientId = CLIENT_IDS[provider];
    if (!clientId) throw new Error(`${SOCIAL_NAMES[provider]} sign-in isn't set up here yet.`);
    const pending: Pending = { ...intent, provider, state: random(), nonce: random() };
    const nonceHash = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(pending.nonce))));
    sessionStorage.setItem(PENDING, JSON.stringify(pending));
    window.location.assign(providerUrl(provider, { clientId, origin: window.location.origin, state: pending.state, nonceHash }));
}

/**
 * Reads the provider's answer, once. Null when this tab did not ask for it:
 * a link someone else made must not sign anyone in. `idToken` is null when the
 * person cancelled.
 */
export function takeSocialReturn(hash: string): SocialReturn | null {
    const stored = sessionStorage.getItem(PENDING);
    sessionStorage.removeItem(PENDING);
    if (!stored) return null;
    const pending = JSON.parse(stored) as Pending;
    const answer = new URLSearchParams(hash.replace(/^#/, ''));
    if (answer.get('state') !== pending.state) return null;
    const idToken = answer.get('id_token');
    if (!idToken && !answer.get('error')) return null;
    return { ...pending, idToken };
}
