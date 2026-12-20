import { createHash, generateKeyPairSync } from 'crypto';
import jwt from 'jsonwebtoken';
import { POST } from '@/app/api/auth/social/route';
import { openSession } from '@/lib/client/session';

jest.mock('@/lib/firebase-admin', () => ({
    isDatabaseConfigured: () => true,
    firebaseAdmin: { firestore: () => ({
        collection: () => ({ doc: () => ({ get: async () => ({ get: () => undefined }) }) }),
    }) },
}));
jest.mock('@/lib/rate-limit', () => ({
    clientIp: () => 'test', enforceRateLimits: async () => null, RATE_RULES: {},
}));

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const email = 'example-admin@gmail.com';
const nonce = 'test-challenge';
beforeAll(() => {
    process.env.ADMIN_GOOGLE_EMAIL = email;
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'web';
    process.env.GOOGLE_SIGN_IN_CLIENT_IDS = 'mobile';
    jest.spyOn(global, 'fetch').mockResolvedValue(Response.json({
        keys: [{ ...publicKey.export({ format: 'jwk' }), kid: 'test' }],
    }));
});
afterAll(() => jest.restoreAllMocks());

function login(overrides: object, challenge = nonce) {
    const idToken = jwt.sign({
        iss: 'https://accounts.google.com', sub: 'google-subject', aud: 'web', azp: 'web',
        nonce: createHash('sha256').update(nonce).digest('hex'), email, email_verified: true, ...overrides,
    }, privateKey, { algorithm: 'RS256', keyid: 'test', expiresIn: '5m' });
    return POST(new Request('https://example.org/api/auth/social', {
        method: 'POST', body: JSON.stringify({ provider: 'google', idToken, nonce: challenge, email, role: 'ADMIN' }),
    }));
}

test('verified Google admin opens the panel before vendor onboarding', async () => {
    const response = await login({});
    expect(response.status).toBe(200);
    const session = await response.json();
    expect(jwt.verify(session.access_token, process.env.JWT_SECRET!)).toMatchObject({ sub: 'admin', role: 'ADMIN', email });
    const storage = { setItem: jest.fn(), removeItem: jest.fn() };
    Object.defineProperty(global, 'localStorage', { value: storage, configurable: true });
    expect(openSession(session, '?billing=1')).toBe('/admin');
    expect(storage.setItem).toHaveBeenCalledWith('admin_token', session.access_token);
    expect(storage.removeItem).toHaveBeenCalledWith('token');
});
test.each([{ email: 'someone@gmail.com' }, { email_verified: false }, { email_verified: 'true' },
    { aud: 'mobile', azp: 'mobile' }, { email: undefined }])('keeps vendor flow for %j', async (claims) => {
    expect((await login(claims)).status).toBe(404);
});
test('rejects a different sign-in challenge', async () => {
    expect((await login({}, 'wrong')).status).toBe(401);
});
