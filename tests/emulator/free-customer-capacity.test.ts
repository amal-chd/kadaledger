jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { GET as getCustomers, POST as addCustomer } from '@/app/api/customers/route';
import { GET as getDashboard } from '@/app/api/vendor/dashboard/route';
import { GET as getCollections } from '@/app/api/collections/route';
import { POST as addEntry } from '@/app/api/transactions/route';
import { getJwtPayload } from '@/lib/auth';

async function json(response: Response, status = 200) {
    expect(response.status).toBe(status);
    return response.json();
}

const post = (path: string, body: object) => new Request(`http://test${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
});

test('a Free merchant can add and use the 1,000th customer', async () => {
    const db = getFirestore();
    const vendor = db.collection('vendors').doc();
    const customers = vendor.collection('customers');
    const transactions = vendor.collection('transactions');
    const now = new Date();
    const older = new Date(now.getTime() - 86_400_000 * 10);
    const oldDay = older.toISOString().slice(0, 10);
    await vendor.set({ plan: 'FREE', currency: 'INR', totalCustomers: 999, totalPending: 90 });
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: vendor.id, phone: '0' });

    try {
        for (let start = 1; start <= 999; start += 400) {
            const batch = db.batch();
            for (let i = start; i < Math.min(start + 400, 1000); i++) {
                const ref = customers.doc(`customer-${i}`);
                batch.set(ref, {
                    ...(i === 1 ? { createdAt: older } : { id: ref.id, updatedAt: older }),
                    vendorId: vendor.id,
                    name: `Customer ${i}`,
                    balance: i === 2 ? '100.25' : i === 3 ? -10.25 : 0,
                    ...(i === 2 ? { dueDate: oldDay } : {}),
                });
            }
            await batch.commit();
        }

        const added = await json(await addCustomer(post('/api/customers', { name: 'Customer 1000' })));
        await json(await addEntry(post('/api/transactions', {
            customerId: added.id, type: 'CREDIT', amount: '50.25', date: now.toISOString(),
        })), 201);
        const batch = db.batch();
        batch.set(transactions.doc('legacy-iso'), { date: now.toISOString(), type: 'PAYMENT', amount: 10 });
        batch.set(transactions.doc('legacy-ms'), { date: now.getTime(), type: 'DEBIT', amount: 5 });
        batch.set(transactions.doc('historic'), { date: older, type: 'CREDIT', amount: 1000 });
        batch.set(transactions.doc('reversed'), { date: now, type: 'CREDIT', amount: 900, reversedBy: 'undo' });
        batch.set(transactions.doc('undo'), { date: now, type: 'PAYMENT', amount: 900, reversalOf: 'reversed' });
        await batch.commit();

        const list = await json(await getCustomers(new Request('http://test/api/customers')));
        expect(list).toHaveLength(1000);
        expect(list).toEqual(expect.arrayContaining([
            expect.objectContaining({ id: 'customer-1', name: 'Customer 1' }),
            expect.objectContaining({ id: added.id, name: 'Customer 1000', balance: 50.25 }),
        ]));

        const home = await json(await getDashboard(new Request('http://test/api/vendor/dashboard?view=home')));
        expect(home).toMatchObject({
            totalCustomers: 1000,
            totalOutstanding: 140.25,
            todaysActivity: { credits: 50.25, payments: 15, count: 3 },
            customerSummary: {
                receivableMinor: '15050',
                advancesMinor: '1025',
                owingCount: 2,
                overdueCount: 1,
                topOwing: [expect.objectContaining({ id: 'customer-2' }), expect.objectContaining({ id: added.id })],
            },
        });
        expect(home).not.toHaveProperty('totalCredit');

        const legacy = await json(await getDashboard(new Request('http://test/api/vendor/dashboard')));
        expect(legacy).toMatchObject({ totalCredit: 1050.25, totalTransactions: 6, todaysActivity: home.todaysActivity });

        const collections = await json(await getCollections(new Request('http://test/api/collections')));
        expect(collections).toMatchObject({
            isPro: false, outstanding: { amountMinor: '15050', count: 2 }, overdue: { amountMinor: '10025', count: 1 },
        });

        await json(await addCustomer(post('/api/customers', { name: 'Customer 1001' })));
        expect((await vendor.get()).get('totalCustomers')).toBe(1001);
    } finally {
        await db.recursiveDelete(vendor);
    }
});
