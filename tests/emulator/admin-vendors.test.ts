import { getFirestore } from 'firebase-admin/firestore';
import jwt from 'jsonwebtoken';
import { GET as getVendors } from '@/app/api/admin/vendors/route';

const marker = `vendor-list-${Date.now()}`;
const collection = () => getFirestore().collection('vendors');

const fixtures = [
    { name: 'newest', year: 2026, balances: [5], transactions: 1 },
    { name: 'pending', year: 2025, balances: ['125.50', 4.5], transactions: 2 },
    { name: 'transactions', year: 2024, balances: [1], transactions: 4 },
    { name: 'customers', year: 2023, balances: [10, 3, 2], transactions: 0 },
];

beforeAll(async () => {
    const batch = getFirestore().batch();
    for (const { name, year, balances, transactions } of fixtures) {
        const ref = collection().doc(`${marker}-${name}`);
        batch.set(ref, {
            id: 'legacy-id',
            businessName: `${marker} ${name}`,
            createdAt: new Date(Date.UTC(year, 0, 1)),
            password: 'hash',
            plan: name === 'pending' ? 'BUSINESS' : 'FREE',
            planStatus: name === 'pending' ? 'SUSPENDED' : 'ACTIVE',
        });
        balances.forEach((balance, index) => batch.set(ref.collection('customers').doc(String(index)), { balance }));
        for (let index = 0; index < transactions; index++) {
            batch.set(ref.collection('transactions').doc(String(index)), { amount: 1 });
        }
    }
    await batch.commit();
});

afterAll(async () => {
    await Promise.all(fixtures.map(({ name }) => getFirestore().recursiveDelete(collection().doc(`${marker}-${name}`))));
});

async function requestVendors(filters: Record<string, string>) {
    const params = new URLSearchParams({ search: marker, limit: '1', ...filters });
    const token = jwt.sign({ role: 'ADMIN' }, process.env.JWT_SECRET!);
    const response = await getVendors(new Request(`http://test/api/admin/vendors?${params}`, {
        headers: { Authorization: `Bearer ${token}` },
    }));
    expect(response.status).toBe(200);
    return response.json();
}

test('returns the requested page with stats from the vendor document and hides the password', async () => {
    const result = await requestVendors({ page: '2' });
    expect(result.meta).toMatchObject({ total: 4, page: 2, pages: 4 });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({
        id: `${marker}-pending`,
        customerCount: 2,
        transactionCount: 2,
        totalPending: 130,
        subscription: { planType: 'YEARLY', status: 'SUSPENDED' },
    });
    expect(result.data[0]).not.toHaveProperty('password');
});

test.each([
    ['pending', 'pending', 2, 2, 130],
    ['customers', 'customers', 3, 0, 15],
    ['transactions', 'transactions', 1, 4, 1],
])('sorts across all vendors by %s before applying pagination', async (sortBy, name, customerCount, transactionCount, totalPending) => {
    const result = await requestVendors({ sortBy });
    expect(result.data).toHaveLength(1);
    expect(result.data[0]).toMatchObject({ id: `${marker}-${name}`, customerCount, transactionCount, totalPending });
});
