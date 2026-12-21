/** Google and Apple sign-in — real routes on the Firestore emulator, tokens signed by a test key. */
jest.mock('@/lib/auth', () => ({ ...jest.requireActual('@/lib/auth'), getJwtPayload: jest.fn() }));

import { createHash, generateKeyPairSync, randomUUID } from 'crypto';
import { getFirestore } from 'firebase-admin/firestore';
import jwt from 'jsonwebtoken';
import { getJwtPayload, verifyVendorToken } from '@/lib/auth';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as social } from '@/app/api/auth/social/route';
import { POST as appleCallback } from '@/app/api/auth/apple/callback/route';
import { DELETE as unlink, POST as link } from '@/app/api/auth/social/link/route';

const real = generateKeyPairSync('rsa', { modulusLength: 2048 });
const forged = generateKeyPairSync('rsa', { modulusLength: 2048 });
const realFetch = global.fetch;
let n = 0;

beforeAll(() => {
    process.env.GOOGLE_SIGN_IN_CLIENT_IDS = 'web-client, ios-client';
    process.env.APPLE_SIGN_IN_CLIENT_IDS = 'in.thekada.kadaLedger';
    global.fetch = (async (url: any, init: any) => /googleapis\.com\/oauth2|appleid\.apple\.com/.test(String(url))
        ? new Response(JSON.stringify({ keys: [{ ...real.publicKey.export({ format: 'jwk' }), kid: 'k1' }] }))
        : realFetch(url, init)) as typeof fetch;
});
afterAll(() => { global.fetch = realFetch; });

const google = (sub: string, claims: object = {}, key = real) => jwt.sign(
    { sub, iss: 'https://accounts.google.com', aud: 'ios-client', exp: Math.floor(Date.now() / 1000) + 600, ...claims },
    key.privateKey, { algorithm: 'RS256', keyid: 'k1' });
const apple = (sub: string, nonce: string) => google(sub, {
    iss: 'https://appleid.apple.com', aud: 'in.thekada.kadaLedger', nonce: createHash('sha256').update(nonce).digest('hex'),
});
const post = (body: unknown) => new Request('http://t', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-real-ip': `10.7.${n++ % 250}.9` }, body: JSON.stringify(body),
});
const as = (sub: string) => (getJwtPayload as jest.Mock).mockResolvedValue({ sub, phone: '' });

test('a new Google account is asked for a business name, then opens one ledger', async () => {
    const idToken = google(randomUUID());
    const first = await social(post({ provider: 'google', idToken }));
    expect(first.status).toBe(404);
    expect((await first.json()).code).toBe('needs_business_name');
    const blank = await social(post({ provider: 'google', idToken, businessName: '  ' }));
    expect(blank.status).toBe(400);

    const tries = await Promise.all([0, 1, 2].map(() => social(post({ provider: 'google', idToken, businessName: 'Asha Stores' }))));
    const bodies = await Promise.all(tries.map((r) => r.json()));
    expect(tries.filter((r) => r.status === 201)).toHaveLength(1);
    expect(new Set(bodies.map((b) => b.vendor.id)).size).toBe(1);
    expect(verifyVendorToken(bodies[0].access_token)).toMatchObject({ sub: bodies[0].vendor.id, role: 'VENDOR' });

    const again = await social(post({ provider: 'google', idToken }));
    expect(again.status).toBe(200);
    expect((await again.json()).vendor.id).toBe(bodies[0].vendor.id);
});

test('forged, expired, foreign and unsigned tokens are refused', async () => {
    const sub = randomUUID();
    const unsigned = jwt.sign({ sub, iss: 'https://accounts.google.com', aud: 'ios-client' }, '', { algorithm: 'none', keyid: 'k1' });
    for (const idToken of [
        google(sub, {}, forged),
        google(sub, { exp: Math.floor(Date.now() / 1000) - 60 }),
        google(sub, { aud: 'someone-elses-app' }),
        google(sub, { iss: 'https://evil.example' }),
        unsigned,
        'not-a-token',
    ]) {
        expect((await social(post({ provider: 'google', idToken, businessName: 'X' }))).status).toBe(401);
    }
    expect((await social(post({ provider: 'facebook', idToken: 'x' }))).status).toBe(400);
});

test('Apple needs the nonce the app made', async () => {
    const idToken = apple(randomUUID(), 'right');
    expect((await social(post({ provider: 'apple', idToken, businessName: 'A' }))).status).toBe(401);
    expect((await social(post({ provider: 'apple', idToken, nonce: 'wrong', businessName: 'A' }))).status).toBe(401);
    expect((await social(post({ provider: 'apple', idToken, nonce: 'right', businessName: 'A' }))).status).toBe(201);
});

test('Google is refused until its client ids are set', async () => {
    const ids = process.env.GOOGLE_SIGN_IN_CLIENT_IDS;
    process.env.GOOGLE_SIGN_IN_CLIENT_IDS = '';
    expect((await social(post({ provider: 'google', idToken: google('a') }))).status).toBe(503);
    process.env.GOOGLE_SIGN_IN_CLIENT_IDS = ids;
});

test('a phone account can connect Google, sign in with it, and disconnect', async () => {
    const reg = await (await register(post({ businessName: 'Phone Shop', phoneNumber: `8${String(Date.now()).slice(-9)}`, password: 'a-good-password' }))).json();
    as(reg.vendor.id);
    const idToken = google(randomUUID());
    const linked = await link(post({ provider: 'google', idToken }));
    expect(linked.status).toBe(200);
    expect((await linked.json()).signInMethods).toEqual({ password: true, google: true, apple: false });
    expect((await (await social(post({ provider: 'google', idToken }))).json()).vendor.id).toBe(reg.vendor.id);
    expect((await link(post({ provider: 'google', idToken: google(randomUUID()) }))).status).toBe(409);

    expect((await unlink(new Request('http://t?provider=google', { method: 'DELETE' }))).status).toBe(200);
    expect((await social(post({ provider: 'google', idToken }))).status).toBe(404);
});

test('an account cannot be moved between ledgers, nor its only way in removed', async () => {
    const idToken = google(randomUUID());
    const mine = await (await social(post({ provider: 'google', idToken, businessName: 'Mine' }))).json();
    const other = await (await social(post({ provider: 'google', idToken: google(randomUUID()), businessName: 'Other' }))).json();
    as(mine.vendor.id);
    expect((await unlink(new Request('http://t?provider=google', { method: 'DELETE' }))).status).toBe(409);
    await unlink(new Request('http://t?provider=apple', { method: 'DELETE' }));
    expect((await getFirestore().doc(`vendors/${mine.vendor.id}`).get()).get('signInProviders.google')).toBeTruthy();
    as(other.vendor.id);
    expect((await link(post({ provider: 'google', idToken }))).status).toBe(409);
});

test('a web Google token needs its nonce; the Services ID is accepted for Apple', async () => {
    process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID = 'site';
    process.env.NEXT_PUBLIC_APPLE_SERVICES_ID = 'in.thekada.web';
    const hash = createHash('sha256').update('right').digest('hex');
    const web = google(randomUUID(), { aud: 'site', azp: 'site', nonce: hash });
    expect((await social(post({ provider: 'google', idToken: web, businessName: 'A' }))).status).toBe(401);
    expect((await social(post({ provider: 'google', idToken: web, nonce: 'wrong', businessName: 'A' }))).status).toBe(401);
    expect((await social(post({ provider: 'google', idToken: web, nonce: 'right', businessName: 'A' }))).status).toBe(201);
    // The apps' tokens are made for the site's id too, but by the app.
    const app = google(randomUUID(), { aud: 'site', azp: 'android-client' });
    expect((await social(post({ provider: 'google', idToken: app, businessName: 'A' }))).status).toBe(201);

    // One person, two Apple ids of ours: the same ledger.
    const sub = randomUUID();
    const onPhone = await (await social(post({ provider: 'apple', idToken: apple(sub, 'right'), nonce: 'right', businessName: 'A' }))).json();
    const onWeb = google(sub, { iss: 'https://appleid.apple.com', aud: 'in.thekada.web', nonce: hash });
    const back = await social(post({ provider: 'apple', idToken: onWeb, nonce: 'right' }));
    expect(back.status).toBe(200);
    expect((await back.json()).vendor.id).toBe(onPhone.vendor.id);
    delete process.env.NEXT_PUBLIC_GOOGLE_CLIENT_ID;
    delete process.env.NEXT_PUBLIC_APPLE_SERVICES_ID;
});

test("Apple's answer goes back to our Android app and nowhere else", async () => {
    const res = await appleCallback(new Request('http://t', {
        method: 'POST', body: new URLSearchParams({ code: 'c', id_token: 'a.b-c', state: '#Intent;package=evil;end', user: '{}' }).toString(),
    }));
    expect(res.status).toBe(303);
    expect(res.headers.get('location')).toBe(
        'intent://callback?code=c&id_token=a.b-c&state=%23Intent%3Bpackage%3Devil%3Bend#Intent;package=com.thekadaledger.app;scheme=signinwithapple;end');
});
