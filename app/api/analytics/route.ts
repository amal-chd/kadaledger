import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { businessTimeContext, getLocalDateKey, getUtcRangeForLocalDates } from '@/lib/time-context';
import { partyMoney } from '@/lib/ledger/balances';
import { periodEntries } from '@/lib/ledger/period';
import { Money } from '@/lib/accounting/money';
import { activityTotals, type ActivityEntry } from '@/lib/ledger/activity';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();
        const timeContext = businessTimeContext(req, user.timeZone);

        // Fetch all customers
        const [vendorDoc, customersSnapshot] = await Promise.all([
            db.collection('vendors').doc(vendorId).get(),
            db.collection('vendors').doc(vendorId).collection('customers').get(),
        ]);
        const vendorCurrency = vendorDoc.get('currency') || 'INR';
        const totalCustomers = customersSnapshot.size;

        let owed = 0n, advance = 0n;
        for (const doc of customersSnapshot.docs) {
            const minor = partyMoney(doc.data(), vendorCurrency).amount;
            if (minor > 0n) owed += minor;
            else advance -= minor;
        }
        const totalOutstanding = new Money(owed - advance, vendorCurrency).toMajor();
        const toCollect = new Money(owed, vendorCurrency).toMajor();
        const advances = new Money(advance, vendorCurrency).toMajor();

        const todayKey = getLocalDateKey(new Date(), timeContext);
        const first = new Date(Date.parse(todayKey) - 29 * 86400000).toISOString().slice(0, 10);
        const { start, end } = getUtcRangeForLocalDates(first, todayKey, timeContext);
        const transactions = await periodEntries(vendorDoc.ref.collection('transactions')
            .select('date', 'type', 'amount', 'amountMinor', 'reversedBy', 'reversalOf'), start, end);

        // Recent Transactions (top 5)
        const recentTransactionsSnapshot = await db.collection('vendors')
            .doc(vendorId)
            .collection('transactions')
            .orderBy('date', 'desc')
            .limit(5)
            .get();

        const customerById = new Map(customersSnapshot.docs.map(doc => [doc.id, doc.data()]));
        const recentTransactions = recentTransactionsSnapshot.docs.map(doc => {
            const tx = doc.data();
            const c = !tx.customerRemoved && tx.customerId ? customerById.get(tx.customerId) : undefined;
            return { ...tx, id: tx.id || doc.id, customer: c ? { id: tx.customerId, name: c.name, phoneNumber: c.phoneNumber } : null };
        });

        // Top Defaulters (High balance customers)
        const customers = customersSnapshot.docs
            .map(doc => ({ ...doc.data(), id: doc.data().id || doc.id }))
            .filter((c: any) => Number(c.balance || 0) > 0)
            .sort((a: any, b: any) => Number(b.balance || 0) - Number(a.balance || 0))
            .slice(0, 5)
            .map((c: any) => ({
                id: c.id,
                name: c.name,
                balance: c.balance,
                phoneNumber: c.phoneNumber
            }));

        // Chart Data - Last 30 Days in device local timezone
        const dailyStats = new Map<string, ActivityEntry[]>();

        const [todayYear, todayMonth, todayDay] = todayKey.split('-').map(Number);
        for (let i = 29; i >= 0; i--) {
            const day = new Date(Date.UTC(todayYear, todayMonth - 1, todayDay - i));
            const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, '0')}-${String(day.getUTCDate()).padStart(2, '0')}`;
            dailyStats.set(key, []);
        }

        for (const tx of transactions) dailyStats.get(getLocalDateKey(tx.date, timeContext))?.push(tx);
        const chartData = [...dailyStats].map(([date, rows]) => ({
            date,
            name: new Date(date).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
            ...activityTotals(rows, vendorCurrency, true),
        }));
        const { credit: todaysCredit, payment: todaysPayment } = chartData[chartData.length - 1];

        const analyticsData = {
            totalCustomers,
            totalOutstanding,
            toCollect,
            advances,
            currency: vendorCurrency,
            todaysCollection: todaysPayment,
            todaysCredit,
            recentTransactions: recentTransactions,
            topDefaulters: customers,
            chartData
        };

        return NextResponse.json(serializeFirestoreData(analyticsData));
    } catch (error) {
        console.error('Analytics Fetch Error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
