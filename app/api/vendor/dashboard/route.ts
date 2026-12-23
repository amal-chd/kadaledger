import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { activityTotals } from '@/lib/ledger/activity';
import { businessTimeContext, getLocalDateKey, getUtcRangeForLocalDates } from '@/lib/time-context';
import { Money } from '@/lib/accounting/money';
import { partyMoney } from '@/lib/ledger/balances';
import { periodEntries, entryDate, summarizeActivity } from '@/lib/ledger/period';
import { validCollectionDate } from '@/lib/collections/overview';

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
        const timeContext = businessTimeContext(req, user.timeZone);
        const todayKey = getLocalDateKey(new Date(), timeContext);
        const { start, end } = getUtcRangeForLocalDates(todayKey, todayKey, timeContext);
        const homeOnly = new URL(req.url).searchParams.get('view') === 'home';

        const includeWeek = homeOnly && new URL(req.url).searchParams.get('week') === '1';
        const first = new Date(Date.parse(todayKey) - 6 * 86400000).toISOString().slice(0, 10);
        const from = includeWeek ? getUtcRangeForLocalDates(first, todayKey, timeContext).start : start;
        const entries = vendor.collection('transactions').select('date', 'type', 'amount', 'amountMinor', 'reversedBy', 'reversalOf');
        const [vendorDoc, customersSnapshot, all] = await Promise.all([
            vendor.get(),
            vendor.collection('customers').select('name', 'phoneNumber', 'balance', 'balanceMinor', 'currentBalance', 'creditLimit', 'dueDate').get(),
            homeOnly ? periodEntries(entries, from, end) : entries.get().then(s => s.docs.map(doc => doc.data())),
        ]);

        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const currency = String(vendorDoc.get('currency') || 'INR');
        let totalOutstanding = 0n;
        let receivable = 0n;
        let advances = 0n;
        const owing: DashboardCustomer[] = [];
        const highRiskCustomers: DashboardCustomer[] = [];

        customersSnapshot.docs.forEach(doc => {
            const customer = doc.data();
            const value = partyMoney(customer, currency);
            const balance = value.toMajor();
            totalOutstanding += value.amount;
            const creditLimit = Number(customer.creditLimit || 0);
            const isOverLimit = creditLimit > 0 && balance > creditLimit;
            const isHighBalance = balance >= 5000;
            const row = {
                id: doc.id,
                name: customer.name || null,
                phoneNumber: customer.phoneNumber || null,
                balance,
                creditLimit: creditLimit || null,
                dueDate: validCollectionDate(customer.dueDate) ? customer.dueDate : null,
            };
            if (homeOnly) {
                const minor = value.amount;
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
        const todays = activityTotals(all.filter(tx => {
            const date = entryDate(tx.date);
            return date >= start && date <= end;
        }), currency, true);
        const week = includeWeek ? Array.from({ length: 7 }, (_, i) => {
            const date = new Date(Date.parse(first) + i * 86400000).toISOString().slice(0, 10);
            const range = getUtcRangeForLocalDates(date, date, timeContext);
            const day = all.filter(tx => tx.date >= range.start && tx.date <= range.end);
            const sums = summarizeActivity(day, currency);
            return { date, count: sums.count, credit: sums.totalCredit, payment: sums.totalPayment,
                creditMinor: sums.totalCreditMinor, paymentMinor: sums.totalPaymentMinor };
        }) : undefined;

        const dashboardData = {
            vendorId: user.sub, currency, totalCustomers: customersSnapshot.size,
            totalOutstanding: new Money(totalOutstanding, currency).toMajor(),
            week,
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

        const totals = activityTotals(all, currency, true);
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
