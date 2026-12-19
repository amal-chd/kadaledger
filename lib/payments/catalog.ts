import type { Firestore } from 'firebase-admin/firestore';
import { Money } from '@/lib/accounting/money';

export const FREE_PLAN = { id: 'FREE', name: 'Free', price: 0, interval: 'free' };

export async function webPlans(db: Firestore) {
    const snapshot = await db.collection('plans').get();
    return snapshot.docs.flatMap((doc) => {
        const data = doc.data();
        const interval = data.interval;
        if (data.isActive !== true || (interval !== 'month' && interval !== 'year')) return [];
        try {
            const amountMinor = Money.parse(String(data.price), 'INR').amount;
            if (amountMinor < 100n || amountMinor > BigInt(Number.MAX_SAFE_INTEGER)) return [];
            return [{
                id: doc.id,
                name: interval === 'year' ? 'Pro yearly' : 'Pro monthly',
                legacyName: String(data.name),
                price: Number(amountMinor) / 100,
                amountMinor: String(amountMinor),
                interval: interval as 'month' | 'year',
            }];
        } catch {
            return [];
        }
    }).sort((a, b) => a.price - b.price);
}
