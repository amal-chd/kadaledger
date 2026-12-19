import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { activityTotals } from '@/lib/ledger/activity';
import { getClientTimeContext, getLocalDateKey, getUtcRangeForLocalDates } from '@/lib/time-context';
import { customerBalanceMinor, validCollectionDate } from '@/lib/collections/overview';

type DashboardCustomer = {
    id: string;
    name: string | null;
    phoneNumber: string | null;
    balance: number;
    creditLimit: number | null;
    dueDate: string | null;
};

export type DashboardCustomerSummary = {
    receivableMinor: string;
    advancesMinor: string;
    owingCount: number;
    overdueCount: number;
    topOwing: DashboardCustomer[];
    overdueByBalance: DashboardCustomer[];
    oldestOverdue: DashboardCustomer[];
};

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vendor = firebaseAdmin.firestore().collection('vendors').doc(user.sub);
        const timeContext = getClientTimeContext(req);
        const todayKey = getLocalDateKey(new Date(), timeContext);
        const { start, end } = getUtcRangeForLocalDates(todayKey, todayKey, timeContext);
        const homeOnly = new URL(req.url).searchParams.get('view') === 'home';

        const entries = vendor.collection('transactions').select('date', 'type', 'amount', 'reversedBy', 'reversalOf');
        const range = (from: Date | number | string, to: Date | number | string) =>
            entries.where('date', '>=', from).where('date', '<=', to).get();
        // Legacy entries can use epoch milliseconds or ISO date strings with an offset.
        const dayMs = 86_400_000;
        const [vendorDoc, customersSnapshot, transactionSnapshots] = await Promise.all([
            vendor.get(),
            vendor.collection('customers').select('id', 'name', 'phoneNumber', 'balance', 'currentBalance', 'creditLimit', 'dueDate').get(),
            homeOnly ? Promise.all([
                range(start, end),
                range(start.getTime(), end.getTime()),
                range(new Date(start.getTime() - dayMs).toISOString().slice(0, 10),
                    new Date(end.getTime() + dayMs).toISOString().slice(0, 10) + '\uf8ff'),
            ]) : Promise.all([entries.get()]),
        ]);

        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const currency = String(vendorDoc.get('currency') || 'INR');
        let totalOutstanding = 0;
        let receivable = 0n;
        let advances = 0n;
        const owing: DashboardCustomer[] = [];
        const highRiskCustomers: DashboardCustomer[] = [];

        customersSnapshot.docs.forEach(doc => {
            const customer = doc.data();
            const rawBalance = customer.balance ?? customer.currentBalance;
            const balance = Number(rawBalance || 0);
            totalOutstanding += balance;
            const creditLimit = Number(customer.creditLimit || 0);
            const isOverLimit = creditLimit > 0 && balance > creditLimit;
            const isHighBalance = balance >= 5000;
            const row = {
                id: customer.id || doc.id,
                name: customer.name || null,
                phoneNumber: customer.phoneNumber || null,
                balance,
                creditLimit: creditLimit || null,
                dueDate: validCollectionDate(customer.dueDate) ? customer.dueDate : null,
            };
            if (homeOnly) {
                const minor = customerBalanceMinor(rawBalance, currency);
                if (minor > 0n) {
                    receivable += minor;
                    owing.push(row);
                } else {
                    advances -= minor;
                }
            }
            if (balance > 0 && (isOverLimit || isHighBalance)) {
                highRiskCustomers.push({ ...row, name: row.name || 'Unknown' });
            }
        });

        highRiskCustomers.sort((a, b) => b.balance - a.balance);
        const all = transactionSnapshots.flatMap((snapshot) => snapshot.docs.map(doc => doc.data()));
        const todays = activityTotals(all.filter((tx) => {
            const txDate = tx.date?.toDate ? tx.date.toDate() : new Date(tx.date);
            return txDate >= start && txDate <= end;
        }));

        const dashboardData = {
            totalCustomers: customersSnapshot.size,
            totalOutstanding,
            todaysActivity: { credits: todays.credit, payments: todays.payment, count: todays.count },
            highRiskCustomers: highRiskCustomers.slice(0, 10),
        };

        if (homeOnly) {
            owing.sort((a, b) => b.balance - a.balance);
            const overdue = owing.filter((customer) => customer.dueDate && customer.dueDate < todayKey);
            const summary: DashboardCustomerSummary = {
                receivableMinor: receivable.toString(),
                advancesMinor: advances.toString(),
                owingCount: owing.length,
                overdueCount: overdue.length,
                topOwing: owing.slice(0, 5),
                overdueByBalance: overdue.slice(0, 5),
                oldestOverdue: overdue.sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)).slice(0, 5),
            };
            return NextResponse.json({ ...dashboardData, customerSummary: summary });
        }

        const totals = activityTotals(all);
        return NextResponse.json(serializeFirestoreData({
            ...dashboardData,
            totalTransactions: all.length,
            totalCredit: totals.credit,
            totalPayment: totals.payment,
        }));

    } catch (error) {
        console.error('Dashboard fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
