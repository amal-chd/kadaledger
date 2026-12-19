import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { getClientTimeContext, getLocalDateKey } from '@/lib/time-context';
import { activityTotals, isUndonePair } from '@/lib/ledger/activity';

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
        const timeContext = getClientTimeContext(req);

        // Fetch all customers
        const [vendorDoc, customersSnapshot] = await Promise.all([
            db.collection('vendors').doc(vendorId).get(),
            db.collection('vendors').doc(vendorId).collection('customers').get(),
        ]);
        const vendorCurrency = vendorDoc.get('currency') || 'INR';
        const totalCustomers = customersSnapshot.size;

        // Calculate total outstanding
        // Paise-exact: what customers owe (positive balances) and advances they've paid (negative).
        let owedCents = 0;
        let advanceCents = 0;
        customersSnapshot.docs.forEach(doc => {
            const c = Math.round(Number(doc.data().balance || 0) * 100) || 0;
            if (c > 0) owedCents += c; else advanceCents -= c;
        });
        const totalOutstanding = (owedCents - advanceCents) / 100;
        const toCollect = owedCents / 100;
        const advances = advanceCents / 100;

        // Fetch all transactions
        // Calculate date range for chart (last 30 days) + buffer for timezone differences
        const today = new Date();
        const thirtyTwoDaysAgo = new Date(today);
        thirtyTwoDaysAgo.setDate(today.getDate() - 32);

        // Fetch ONLY recent transactions for chart & today's stats
        const transactionsSnapshot = await db.collection('vendors')
            .doc(vendorId)
            .collection('transactions')
            .where('date', '>=', thirtyTwoDaysAgo)
            .get();

        // Today's stats in device local timezone
        const todayKey = getLocalDateKey(new Date(), timeContext);

        const todays = activityTotals(transactionsSnapshot.docs.map(doc => doc.data()).filter(tx => {
            const txDate = tx.date?.toDate ? tx.date.toDate() : new Date(tx.date);
            return getLocalDateKey(txDate, timeContext) === todayKey;
        }));
        const todaysCredit = todays.credit;
        const todaysPayment = todays.payment;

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
            const c = tx.customerId ? customerById.get(tx.customerId) : undefined;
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
        const dailyStats = new Map<string, { credit: number, payment: number }>();

        const [todayYear, todayMonth, todayDay] = todayKey.split('-').map(Number);
        for (let i = 29; i >= 0; i--) {
            const day = new Date(Date.UTC(todayYear, todayMonth - 1, todayDay - i));
            const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, '0')}-${String(day.getUTCDate()).padStart(2, '0')}`;
            dailyStats.set(key, { credit: 0, payment: 0 });
        }

        // Aggregate transactions
        transactionsSnapshot.docs.forEach(doc => {
            const tx = doc.data();
            if (isUndonePair(tx)) return;
            const txDate = tx.date?.toDate ? tx.date.toDate() : new Date(tx.date);
            const dateKey = getLocalDateKey(txDate, timeContext);
            if (dailyStats.has(dateKey)) {
                const entry = dailyStats.get(dateKey)!;
                if (tx.type === 'CREDIT') {
                    entry.credit = Math.round((entry.credit + Number(tx.amount || 0)) * 100) / 100;
                } else if (tx.type === 'PAYMENT' || tx.type === 'DEBIT') {
                    entry.payment = Math.round((entry.payment + Number(tx.amount || 0)) * 100) / 100;
                }
            }
        });

        const chartData = Array.from(dailyStats.entries())
            .map(([date, stats]) => ({
                date,
                name: new Date(`${date}T00:00:00Z`).toLocaleDateString('en-US', {
                    day: 'numeric',
                    month: 'short',
                    timeZone: 'UTC'
                }),
                credit: stats.credit,
                payment: stats.payment
            }))
            .sort((a, b) => a.date.localeCompare(b.date));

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
