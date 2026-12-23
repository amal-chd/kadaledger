/** Currency and time zone settings, real routes on the Firestore emulator. */
jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { getJwtPayload } from '@/lib/auth';
import { PATCH as patchProfile } from '@/app/api/vendor/profile/route';
import { POST as postTransaction } from '@/app/api/transactions/route';

const db = () => getFirestore();
let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const patch = (body: unknown) => patchProfile(new Request('http://t/api/vendor/profile', {
    method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}));

async function newShop() {
    const id = uid('v');
    await db().doc(`vendors/${id}`).set({ businessName: 'Region test', totalPending: 0, totalCustomers: 0 });
    await db().doc(`vendors/${id}/customers/c1`).set({ name: 'C', balance: 0 });
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: id, phone: '0' });
    return id;
}

test('a new shop can pick its currency and time zone', async () => {
    const id = await newShop();
    expect((await patch({ currency: 'kwd', timezone: 'Asia/Kuwait' })).status).toBe(200);
    const shop = (await db().doc(`vendors/${id}`).get()).data()!;
    expect(shop).toMatchObject({ currency: 'KWD', timezone: 'Asia/Kuwait' });
});

test('unknown currencies and time zones are refused', async () => {
    await newShop();
    expect((await patch({ currency: 'XYZ' })).status).toBe(400);
    expect((await patch({ timezone: 'Mars/Olympus' })).status).toBe(400);
});

test('the currency is locked once anything is recorded, so amounts are never restated', async () => {
    const id = await newShop();
    const res = await postTransaction(new Request('http://t/api/transactions', {
        method: 'POST', headers: { 'content-type': 'application/json', 'idempotency-key': uid('k') },
        body: JSON.stringify({ customerId: 'c1', type: 'CREDIT', amount: '10.00' }),
    }));
    expect(res.status).toBe(201);
    const refused = await patch({ currency: 'AED' });
    expect(refused.status).toBe(409);
    expect((await db().doc(`vendors/${id}`).get()).get('currency') ?? 'INR').toBe('INR');
    // The time zone can still change: it only decides which day new entries fall on.
    expect((await patch({ timezone: 'Asia/Dubai' })).status).toBe(200);
});
