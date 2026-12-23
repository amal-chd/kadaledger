const API_URL = '/api/auth';

/** Session key that carries a phone number from sign-up to sign-in, so it never sits in a URL. */
export const REGISTER_PHONE = 'kada:register-phone';

export class AuthRequestError extends Error {
    constructor(message: string, readonly status: number) { super(message); }
}

/** Turns any auth response into data or a readable Error (never "Unexpected token <"). */
async function handle(res: Response, fallback: string) {
    let data: any = null;
    try {
        data = await res.json();
    } catch {
        /* non-JSON (e.g. a proxy error page) */
    }
    if (res.ok && data && typeof data === 'object') return data;
    if (res.ok) throw new Error('The server did not confirm your request. Try again.');
    if (res.status === 429) throw new Error('Too many attempts. Please wait a few minutes and try again.');
    if (res.status === 503) {
        // In development the server explains what is misconfigured.
        throw new Error(data?.detail ? `Service unavailable: ${data.detail}` : (data?.error || 'Service temporarily unavailable. Please try again shortly.'));
    }
    throw new AuthRequestError(data?.error || (res.status >= 500 ? 'Something went wrong on our side. Please try again.' : fallback), res.status);
}

async function post(path: string, body: unknown, token?: string) {
    try {
        return await fetch(`${API_URL}${path}`, {
            method: 'POST', signal: AbortSignal.timeout(30000),
            headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
            body: JSON.stringify(body),
        });
    } catch {
        throw new Error('Could not reach the server. Check your connection and try again.');
    }
}

export const PASSWORD_MIN = 8;

/** Sent at sign-up so the ledger's business day matches where the shop is. */
function browserTimeZone(): string | undefined {
    try { return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined; } catch { return undefined; }
}

type SocialBody = { provider: 'google' | 'apple'; idToken: string; nonce: string };

export const authApi = {
    login: async (credentials: { phoneNumber: string; password?: string }) =>
        handle(await post('/login', credentials), 'Login failed'),

    register: async (credentials: { businessName: string; phoneNumber: string; password?: string }) =>
        handle(await post('/register', { ...credentials, timezone: browserTimeZone() }), 'Registration failed'),

    /** Throws an AuthRequestError with status 404 when no ledger uses the account and no name was given. */
    social: async (body: SocialBody & { businessName?: string }) =>
        handle(await post('/social', { ...body, timezone: browserTimeZone() }), 'Sign-in failed'),

    connectSocial: async (token: string, body: SocialBody) =>
        handle(await post('/social/link', body, token), 'Could not connect the account'),

    changePassword: async (token: string, currentPassword: string, newPassword: string) =>
        handle(await post('/change-password', { currentPassword, newPassword }, token), 'Could not change password'),
};
