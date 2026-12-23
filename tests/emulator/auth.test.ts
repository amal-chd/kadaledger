/** Register, login and change password — real routes on the Firestore emulator. */
jest.mock('@/lib/auth', () => ({ ...jest.requireActual('@/lib/auth'), getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { getJwtPayload, verifyVendorToken } from '@/lib/auth';
import { POST as register } from '@/app/api/auth/register/route';
import { POST as login } from '@/app/api/auth/login/route';
import { POST as changePassword } from '@/app/api/auth/change-password/route';
import { POST as verifyOtp } from '@/app/api/auth/verify/route';

let n = 0;
const phone = () => `9${String(Date.now()).slice(-7)}${(n++ % 90) + 10}`;
const ip = () => ({ 'x-real-ip': `10.9.${n % 250}.${(n * 7) % 250}` });
const json = (url: string, body: unknown, headers: Record<string, string> = {}) =>
    new Request(url, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });

test('register → 201 with a vendor token; the password is stored hashed', async () => {
    const p = phone();
    const res = await register(json('http://t', { businessName: ' New  Shop ', phoneNumber: p, password: 'a-good-password' }, ip()));
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(verifyVendorToken(body.access_token)).toMatchObject({ sub: body.vendor.id, role: 'VENDOR' });
    const v = (await getFirestore().doc(`vendors/${body.vendor.id}`).get()).data()!;
    expect(v.businessName).toBe('New Shop');
    expect(v.password).toMatch(/^\$2[aby]\$12\$/);
    expect((await getFirestore().doc(`phone_index/${p}`).get()).get('vendorId')).toBe(body.vendor.id);
});

test('weak password, bad phone or missing name → 400 with the field', async () => {
    const cases: [object, string][] = [
        [{ businessName: 'S', phoneNumber: phone(), password: 'short' }, 'password'],
        [{ businessName: 'S', phoneNumber: '12', password: 'a-good-password' }, 'phoneNumber'],
        [{ businessName: '', phoneNumber: phone(), password: 'a-good-password' }, 'businessName'],
    ];
    for (const [body, field] of cases) {
        const res = await register(json('http://t', body, ip()));
        expect(res.status).toBe(400);
        expect((await res.json()).field).toBe(field);
    }
});

test('the same phone registered twice at once → exactly one account, one 409', async () => {
    const p = phone();
    const results = await Promise.all([0, 1, 2].map(() =>
        register(json('http://t', { businessName: 'Race', phoneNumber: p, password: 'a-good-password' }, ip()))));
    const statuses = results.map(r => r.status).sort();
    expect(statuses.filter(s => s === 201)).toHaveLength(1);
    expect(statuses.filter(s => s === 409)).toHaveLength(2);
    const accounts = await getFirestore().collection('vendors').where('phoneSearchKey', '==', p).get();
    expect(accounts.size).toBe(1);
});

test('change password: wrong current refused; new one works for login, old one no longer does', async () => {
    const p = phone();
    const reg = await (await register(json('http://t', { businessName: 'Pw', phoneNumber: p, password: 'first-password' }, ip()))).json();
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: reg.vendor.id, phone: p });

    const wrong = await changePassword(json('http://t', { currentPassword: 'nope-nope', newPassword: 'second-password' }));
    expect(wrong.status).toBe(400);
    expect((await wrong.json()).field).toBe('currentPassword');
    expect((await changePassword(json('http://t', { currentPassword: 'first-password', newPassword: 'short' }))).status).toBe(400);
    expect((await changePassword(json('http://t', { currentPassword: 'first-password', newPassword: 'first-password' }))).status).toBe(400);
    expect((await changePassword(json('http://t', { currentPassword: 'first-password', newPassword: 'second-password' }))).status).toBe(200);

    expect((await login(json('http://t', { phoneNumber: p, password: 'first-password' }, ip()))).status).toBe(401);
    const ok = await login(json('http://t', { phoneNumber: p, password: 'second-password' }, ip()));
    expect(ok.status).toBe(200);
    expect((await ok.json()).role).toBe('VENDOR');
});

test('one-time codes: malformed input refused, guessing one number is cut off after five tries', async () => {
    expect((await verifyOtp(json('http://t', { phoneNumber: 'a/b', otp: '1' }, ip()))).status).toBe(400);
    expect((await verifyOtp(json('http://t', { phoneNumber: phone(), otp: { a: 1 } }, ip()))).status).toBe(400);

    const p = phone();
    await getFirestore().doc(`otps/${p}`).set({ code: '482913', expiresAt: new Date(Date.now() + 600000) });
    for (let i = 0; i < 5; i++) {
        n++;
        expect((await verifyOtp(json('http://t', { phoneNumber: p, otp: `00000${i}` }, ip()))).status).toBe(401);
    }
    n++;
    expect((await verifyOtp(json('http://t', { phoneNumber: p, otp: '482913' }, ip()))).status).toBe(429);
});

test('vendor sign-in never opens the admin panel, even with the admin password', async () => {
    process.env.ADMIN_PASSWORD = 'admin-only-password';
    try {
        const res = await login(json('http://t', { phoneNumber: 'admin', password: 'admin-only-password' }, ip()));
        expect(res.status).toBeGreaterThanOrEqual(400);
        expect((await res.json()).role).toBeUndefined();
    } finally {
        delete process.env.ADMIN_PASSWORD;
    }
});

test('a UK number and an Indian number with the same last ten digits are separate shops', async () => {
    const local = phone();
    const uk = `+44 ${local}`;
    const reg = (p: string, tz?: string) => register(json('http://t', { businessName: 'Intl', phoneNumber: p, password: 'a-good-password', timezone: tz }, ip()));
    const a = await reg(uk, 'Europe/London');
    const b = await reg(local);
    expect([a.status, b.status]).toEqual([201, 201]);
    const [ukShop, inShop] = [(await a.json()).vendor.id, (await b.json()).vendor.id];
    expect(ukShop).not.toBe(inShop);
    expect((await getFirestore().doc(`vendors/${ukShop}`).get()).get('timezone')).toBe('Europe/London');

    const signIn = async (p: string) => (await (await login(json('http://t', { phoneNumber: p, password: 'a-good-password' }, ip()))).json()).vendor?.id;
    expect(await signIn(uk)).toBe(ukShop);
    expect(await signIn(`0044${local}`)).toBe(ukShop);
    expect(await signIn(local)).toBe(inShop);
    expect(await signIn(`+91 ${local}`)).toBe(inShop);
});
