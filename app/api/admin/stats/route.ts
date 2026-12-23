import { Money } from '@/lib/accounting/money';
import { partyMoney } from '@/lib/ledger/balances';
import { periodEntries } from '@/lib/ledger/period';
import { activityMinor } from '@/lib/ledger/activity';
import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/jwt-secret';
import { databaseUnavailableBody, firebaseAdmin, isDatabaseConfigured, isUsingFirestoreEmulator } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import jwt from 'jsonwebtoken';
import { getClientTimeContext, getLocalDateKey, getUtcRangeForLocalDates } from '@/lib/time-context';
import { billingAccess, billingDate } from '@/lib/payments/access';

export const dynamic = 'force-dynamic';


export async function GET(req: Request) {
    try {
        // Basic Auth Check
        const authHeader = req.headers.get('Authorization');
        if (!authHeader?.startsWith('Bearer ')) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const token = authHeader.split(' ')[1];
        try {
            const payload: any = jwt.verify(token, getJwtSecret());
            if (payload.role !== 'ADMIN') {
                return NextResponse.json({ error: 'Forbidden' }, { status: 403 });
            }
        } catch (e) {
            return NextResponse.json({ error: 'Invalid token' }, { status: 401 });
        }

        if (!isDatabaseConfigured()) {
            return NextResponse.json(databaseUnavailableBody(), { status: 503 });
        }

        const db = firebaseAdmin.firestore();
        const timeContext = getClientTimeContext(req);

        // Fetch Stats
        const vendorsSnapshot = await db.collection('vendors').get();
        const totalVendors = vendorsSnapshot.size;

        const now = new Date();
        const todayKey = getLocalDateKey(now, timeContext);
        const { start, end } = getUtcRangeForLocalDates(todayKey, todayKey, timeContext);
        let totalCustomers = 0, todaysCount = 0, withCustomers = 0, activeLedgersToday = 0;
        const totals = new Map<string, { pending: bigint; volume: bigint }>();
        let activeTrials = 0, activePaid = 0, activeFree = 0, newVendors = 0, converted = 0;
        const vendors = vendorsSnapshot.docs;
        for (let offset = 0; offset < vendors.length; offset += 12) {
            await Promise.all(vendors.slice(offset, offset + 12).map(async doc => {
                const currency = String(doc.get('currency') || 'INR').toUpperCase();
                const [customers, transactions] = await Promise.all([
                    doc.ref.collection('customers').select('balance', 'balanceMinor', 'currentBalance').get(),
                    periodEntries(doc.ref.collection('transactions').select('date', 'type', 'amount', 'amountMinor', 'reversedBy', 'reversalOf'), start, end),
                ]);
                totalCustomers += customers.size;
                if (customers.size) withCustomers++;
                const sums = totals.get(currency) ?? { pending: 0n, volume: 0n };
                for (const row of customers.docs) sums.pending += partyMoney(row.data(), currency).amount;
                const activity = activityMinor(transactions, currency);
                todaysCount += activity.count;
                if (activity.count) activeLedgersToday++;
                sums.volume += activity.credit + activity.payment;
                totals.set(currency, sums);
            }));
        }
        const byCurrency = [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, sums]) => ({
            currency,
            totalPending: new Money(sums.pending, currency).toMajor(),
            todaysVolume: new Money(sums.volume, currency).toMajor(),
        }));
        const totalPending = byCurrency.length > 1 ? null : byCurrency[0]?.totalPending ?? 0;
        const todaysVolume = byCurrency.length > 1 ? null : byCurrency[0]?.todaysVolume ?? 0;
        const recentVendors = vendors.map(doc => {
            const v = doc.data();
            const createdAt = billingDate(v.createdAt);
            const planType = billingAccess(v, now).planType;
            if (createdAt && createdAt <= now && +now - +createdAt < 7 * 86400000) newVendors++;
            if (planType === 'TRIAL') activeTrials++;
            else if (planType === 'FREE') activeFree++;
            else {
                activePaid++;
                if (v.trialStartDate && v.trialEndDate) converted++;
            }
            return { id: doc.id, businessName: v.businessName, phoneNumber: v.phoneNumber, createdAt,
                subscription: { planType, status: v.subscription?.status || v.planStatus || null } };
        }).sort((a,b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)).slice(0, 5);

        const campaignsSnapshot = await db.collection('campaigns')
            .orderBy('createdAt', 'desc')
            .limit(50)
            .get();
        const devicesSnapshot = await db.collection('devices').count().get();
        const campaigns = campaignsSnapshot.docs.map((doc) => doc.data() as any);
        const pushSent = campaigns.reduce((sum: number, c: any) => sum + Number(c.sentCount || 0), 0);
        const pushFailed = campaigns.reduce((sum: number, c: any) => sum + Number(c.failureCount || 0), 0);

        return NextResponse.json(serializeFirestoreData({
            dataSource: isUsingFirestoreEmulator() ? 'emulator' : 'firestore',
            overview: {
                totalVendors,
                totalCustomers,
                withCustomers, activeLedgersToday, byCurrency, totalPending,
                todaysVolume,
                todaysCount,
                activeTrials, activeFree, newVendors, converted,
                activePaid
            },
            push: {
                totalCampaigns: campaignsSnapshot.size,
                sentCount: pushSent,
                failedCount: pushFailed,
                activeDevices: devicesSnapshot.data().count
            },
            recentVendors,
        }));

    } catch (error) {
        console.error('Admin stats error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
