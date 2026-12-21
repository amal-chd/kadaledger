/**
 * Export → restore round trips through the real route handlers on the Firestore emulator.
 * Only authentication is mocked.
 */
jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { getJwtPayload } from '@/lib/auth';
import { POST as postTransaction } from '@/app/api/transactions/route';
import { GET as exportData } from '@/app/api/vendor/export-data/route';
import { POST as importData } from '@/app/api/vendor/import-data/route';
import { csvCell, parseCsv } from '@/lib/backup/format';

const db = () => getFirestore();
let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const asVendor = (id: string) => (getJwtPayload as jest.Mock).mockResolvedValue({ sub: id, phone: '0' });

async function seed() {
    const v = uid('v');
    await db().doc(`vendors/${v}`).set({ businessName: 'Shop', password: 'bcrypt-hash', currency: 'INR', totalPending: 0, totalCustomers: 2 });
    await db().doc(`vendors/${v}/customers/c1`).set({ id: 'c1', name: 'Ramu', phoneNumber: '9876543210', phoneSearchKey: '9876543210', balance: 0 });
    await db().doc(`vendors/${v}/customers/c2`).set({ id: 'c2', name: 'Sita', phoneNumber: '9000000000', phoneSearchKey: '9000000000', balance: 0 });
    await db().doc(`vendors/${v}/suppliers/s1`).set({ name: 'Wholesaler', balance: 50 });
    await db().doc(`vendors/${v}/suppliers/s1/entries/e1`).set({ amount: 50, date: new Date('2024-01-01') });
    asVendor(v);
    const post = (body: unknown) => postTransaction(new Request('http://t', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
    expect((await post({ customerId: 'c1', type: 'CREDIT', amount: 100, description: 'rice, 5kg' })).status).toBe(201);
    expect((await post({ customerId: 'c1', type: 'PAYMENT', amount: 40 })).status).toBe(201);
    expect((await post({ customerId: 'c2', type: 'CREDIT', amount: 300 })).status).toBe(201);
    return v;
}

const exportAs = async (format = 'json') => exportData(new Request(`http://t/api/vendor/export-data?format=${format}`));
const restore = (body: unknown, dryRun = false) =>
    importData(new Request(`http://t/api/vendor/import-data${dryRun ? '?dryRun=1' : ''}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }));
const count = async (p: string) => (await db().collection(p).count().get()).data().count;
const vendor = async (v: string) => (await db().doc(`vendors/${v}`).get()).data()!;
const cust = async (v: string, c: string) => (await db().doc(`vendors/${v}/customers/${c}`).get()).data();

test('full backup has every record with ids and no password', async () => {
    const v = await seed();
    const res = await exportAs();
    expect(res.status).toBe(200);
    const b = await res.json();
    expect(b.vendor.data.password).toBeUndefined();
    expect(b.counts).toMatchObject({ customers: 2, 'customers/transactions': 3, transactions: 3, suppliers: 1, 'suppliers/entries': 1 });
    expect(b.collections.customers.find((c: any) => c.id === 'c1').data.balance).toBe(60);
    expect(v).toBeTruthy();
});

test('restoring into the same account changes nothing (twice)', async () => {
    const v = await seed();
    const b = await (await exportAs()).json();
    const before = { v: await vendor(v), c1: await cust(v, 'c1'), n: await count(`vendors/${v}/transactions`) };
    for (let i = 0; i < 2; i++) {
        const res = await restore(b);
        expect(res.status).toBe(200);
        expect((await res.json()).summary).toMatchObject({ customersAdded: 0, entriesAdded: 0, balanceChange: 0 });
    }
    expect((await vendor(v)).totalPending).toBe(before.v.totalPending);
    expect((await cust(v, 'c1'))!.balance).toBe(before.c1!.balance);
    expect(await count(`vendors/${v}/transactions`)).toBe(before.n);
});

test('a deleted customer and supplier come back exactly; live data is untouched', async () => {
    const v = await seed();
    const b = await (await exportAs()).json();
    // After the backup: Sita is deleted (with her entries), Ramu gets a new entry, the supplier is deleted.
    for (const d of (await db().collection(`vendors/${v}/customers/c2/transactions`).listDocuments())) await d.delete();
    await db().doc(`vendors/${v}/customers/c2`).delete();
    await db().doc(`vendors/${v}/suppliers/s1/entries/e1`).delete();
    await db().doc(`vendors/${v}/suppliers/s1`).delete();
    await db().doc(`vendors/${v}`).update({ totalCustomers: 1, totalPending: 60 });
    await postTransaction(new Request('http://t', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ customerId: 'c1', type: 'CREDIT', amount: 5 }) }));

    const preview = await (await restore(b, true)).json();
    expect(preview.summary).toMatchObject({ customersAdded: 1, customersMatched: 1, entriesAdded: 1, otherAdded: { suppliers: 1 } });
    expect(await cust(v, 'c2')).toBeUndefined(); // dry run wrote nothing

    expect((await restore(b)).status).toBe(200);
    expect((await cust(v, 'c2'))!.balance).toBe(300);
    expect((await cust(v, 'c1'))!.balance).toBe(65); // newer entry kept
    expect(await count(`vendors/${v}/customers/c1/transactions`)).toBe(3);
    expect(await count(`vendors/${v}/customers/c2/transactions`)).toBe(1);
    expect((await db().doc(`vendors/${v}/suppliers/s1/entries/e1`).get()).exists).toBe(true);
    expect(await vendor(v)).toMatchObject({ totalPending: 365, totalCustomers: 2, password: 'bcrypt-hash' });
});

test('old CSV backups restore without duplicating customers or entries', async () => {
    const v = await seed();
    const csv = await (await exportAs('transactions-csv')).text();
    // Old-format file (first six columns only), as existing Drive backups are.
    const legacy = parseCsv(csv).map((r) => r.slice(0, 6).map(csvCell).join(',')).join('\n');
    expect((await restore({ csv: legacy })).status).toBe(200);
    expect(await count(`vendors/${v}/customers`)).toBe(2);
    expect(await count(`vendors/${v}/customers/c1/transactions`)).toBe(2);
    expect((await cust(v, 'c1'))!.balance).toBe(60);
    expect((await vendor(v)).totalPending).toBe(360);
});

test('restoring into a fresh account rebuilds it and the balances agree', async () => {
    await seed();
    const b = await (await exportAs()).json();
    const fresh = uid('v');
    await db().doc(`vendors/${fresh}`).set({ businessName: 'New', currency: 'INR', totalPending: 0, totalCustomers: 0 });
    asVendor(fresh);
    expect((await restore(b)).status).toBe(200);
    expect(await vendor(fresh)).toMatchObject({ totalPending: 360, totalCustomers: 2 });
    expect((await cust(fresh, 'c1'))!).toMatchObject({ balance: 60 });
    expect(await count(`vendors/${fresh}/transactions`)).toBe(3);
    expect((await db().doc(`vendors/${fresh}/customers/c1/transactions/${b.collections.customers[0].collections.transactions[0].id}`).get()).get('vendorId')).toBe(fresh);
});

test('ledger-locked vendors cannot restore', async () => {
    const v = await seed();
    const b = await (await exportAs()).json();
    await db().doc(`vendors/${v}`).update({ ledger: { state: 'LIVE' } });
    expect((await restore(b)).status).toBe(409);
});
