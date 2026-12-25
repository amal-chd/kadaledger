import { Money } from '@/lib/accounting/money';
import { partyMoney } from '@/lib/ledger/balances';
import { periodEntries } from '@/lib/ledger/period';
import { activityMinor } from '@/lib/ledger/activity';
import { NextResponse } from 'next/server';
import { databaseUnavailableBody, firebaseAdmin, isDatabaseConfigured, isUsingFirestoreEmulator } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { getClientTimeContext, getLocalDateKey, getUtcRangeForLocalDates } from '@/lib/time-context';
import { billingAccess, billingDate } from '@/lib/payments/access';
import { planLimits, invoiceUsageDoc, FREE_LIMITS } from '@/lib/payments/limits';
import { businessDate } from '@/lib/ledger/posting-rules';
import { PLAN_DEFAULTS } from '@/lib/admin-plans';
import { suspended } from '@/lib/vendor-session';
import { adminGuard, toDate } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

const DAY = 86400000;
type PlanType = 'FREE' | 'TRIAL' | 'MONTHLY' | 'YEARLY' | 'LIFETIME';

export async function GET(req: Request) {
    const denied = adminGuard(req);
    if (denied) return denied;
    if (!isDatabaseConfigured()) return NextResponse.json(databaseUnavailableBody(), { status: 503 });

    try {
        const db = firebaseAdmin.firestore();
        const timeContext = getClientTimeContext(req);
        const now = new Date();
        const todayKey = getLocalDateKey(now, timeContext);
        const weekStartKey = getLocalDateKey(new Date(+now - 6 * DAY), timeContext);
        const today = getUtcRangeForLocalDates(todayKey, todayKey, timeContext);
        const week = getUtcRangeForLocalDates(weekStartKey, todayKey, timeContext);

        const [vendorsSnapshot, savedPlans, paymentsSnapshot, auditSnapshot, campaignsSnapshot, devicesCount] = await Promise.all([
            db.collection('vendors').get(),
            db.collection('plans').get(),
            db.collection('subscription_payments').where('paidAt', '>=', new Date(+now - 30 * DAY)).get(),
            db.collection('admin_audit').orderBy('createdAt', 'desc').limit(8).get(),
            db.collection('campaigns').orderBy('createdAt', 'desc').limit(50).get(),
            db.collection('devices').count().get(),
        ]);
        const vendors = vendorsSnapshot.docs;
        const names = new Map(vendors.map(doc => [doc.id, String(doc.get('businessName') || 'Unnamed shop')]));

        // Plan mix, signups and accounts that need a look, from the account documents alone.
        const planMix: Record<PlanType, number> = { FREE: 0, TRIAL: 0, MONTHLY: 0, YEARLY: 0, LIFETIME: 0 };
        const signupsByDay = new Map<string, number>();
        for (let i = 29; i >= 0; i--) signupsByDay.set(getLocalDateKey(new Date(+now - i * DAY), timeContext), 0);
        let newVendors = 0, newPrevWeek = 0, suspendedCount = 0, converted = 0;
        const trialsEnding: { id: string; businessName: string; phoneNumber: string; endDate: Date }[] = [];
        const paidExpiring: { id: string; businessName: string; phoneNumber: string; endDate: Date; planType: string }[] = [];
        const limitedFree: typeof vendors = [];
        const plans = Object.fromEntries(PLAN_DEFAULTS.map(p => [p.id, { ...p, ...savedPlans.docs.find(d => d.id === p.id)?.data() }]));
        let mrr = 0;

        for (const doc of vendors) {
            const v = doc.data();
            const access = billingAccess(v, now);
            const planType = access.planType as PlanType;
            planMix[planType] = (planMix[planType] ?? 0) + 1;
            if (suspended(v)) suspendedCount++;
            const createdAt = billingDate(v.createdAt);
            if (createdAt && createdAt <= now) {
                const age = +now - +createdAt;
                if (age < 7 * DAY) newVendors++;
                else if (age < 14 * DAY) newPrevWeek++;
                const key = getLocalDateKey(createdAt, timeContext);
                if (signupsByDay.has(key)) signupsByDay.set(key, signupsByDay.get(key)! + 1);
            }
            const endDate = toDate(access.endDate);
            const row = { id: doc.id, businessName: names.get(doc.id)!, phoneNumber: String(v.phoneNumber || '') };
            if (planType === 'TRIAL' && endDate && +endDate - +now < 3 * DAY) trialsEnding.push({ ...row, endDate });
            if ((planType === 'MONTHLY' || planType === 'YEARLY') && endDate && +endDate - +now < 7 * DAY) paidExpiring.push({ ...row, endDate, planType });
            if (planType === 'MONTHLY') mrr += Number(plans.MONTHLY?.price ?? 0);
            if (planType === 'YEARLY') mrr += Number(plans.YEARLY?.price ?? 0) / 12;
            if (planType !== 'FREE' && planType !== 'TRIAL' && v.trialStartDate) converted++;
            if (planType === 'FREE' && planLimits(v, now).limited) limitedFree.push(doc);
        }

        // Balances and ledger activity need each shop's records, read a few shops at a time.
        let totalCustomers = 0, withCustomers = 0, entriesToday = 0, activeToday = 0, activeWeek = 0;
        const totals = new Map<string, { pending: bigint; volume: bigint; weekVolume: bigint }>();
        for (let offset = 0; offset < vendors.length; offset += 12) {
            await Promise.all(vendors.slice(offset, offset + 12).map(async doc => {
                const currency = String(doc.get('currency') || 'INR').toUpperCase();
                const [customers, entries] = await Promise.all([
                    doc.ref.collection('customers').select('balance', 'balanceMinor', 'currentBalance').get(),
                    periodEntries(doc.ref.collection('transactions').select('date', 'type', 'amount', 'amountMinor', 'reversedBy', 'reversalOf'), week.start, week.end),
                ]);
                totalCustomers += customers.size;
                if (customers.size) withCustomers++;
                const sums = totals.get(currency) ?? { pending: 0n, volume: 0n, weekVolume: 0n };
                for (const row of customers.docs) sums.pending += partyMoney(row.data(), currency).amount;
                const weekActivity = activityMinor(entries, currency, false);
                const todayActivity = activityMinor(entries.filter(e => e.date >= today.start && e.date <= today.end), currency, false);
                if (weekActivity.count) activeWeek++;
                if (todayActivity.count) activeToday++;
                entriesToday += todayActivity.count;
                sums.volume += todayActivity.credit + todayActivity.payment;
                sums.weekVolume += weekActivity.credit + weekActivity.payment;
                totals.set(currency, sums);
            }));
        }
        const byCurrency = [...totals].sort(([a], [b]) => a.localeCompare(b)).map(([currency, sums]) => ({
            currency,
            totalPending: new Money(sums.pending, currency).toMajor(),
            todaysVolume: new Money(sums.volume, currency).toMajor(),
            weekVolume: new Money(sums.weekVolume, currency).toMajor(),
        }));

        // Free shops that used every invoice this month.
        let freeAtLimit = 0;
        for (let offset = 0; offset < limitedFree.length; offset += 30) {
            const refs = limitedFree.slice(offset, offset + 30).map(doc =>
                doc.ref.collection('counters').doc(invoiceUsageDoc(businessDate(now, doc.get('timezone') || 'Asia/Kolkata').slice(0, 7))));
            if (!refs.length) continue;
            const counters = await db.getAll(...refs);
            freeAtLimit += counters.filter(c => Number(c.get('count') ?? 0) >= FREE_LIMITS.invoicesPerMonth).length;
        }

        const revenue = new Map<string, bigint>();
        let paymentsCount = 0;
        for (const doc of paymentsSnapshot.docs) {
            if (doc.get('status') !== 'PAID') continue;
            const currency = String(doc.get('currency') || 'INR').toUpperCase();
            revenue.set(currency, (revenue.get(currency) ?? 0n) + BigInt(doc.get('amountMinor') ?? 0));
            paymentsCount++;
        }

        const campaigns = campaignsSnapshot.docs.map(doc => doc.data());
        const paid = planMix.MONTHLY + planMix.YEARLY + planMix.LIFETIME;
        return NextResponse.json(serializeFirestoreData({
            dataSource: isUsingFirestoreEmulator() ? 'emulator' : 'firestore',
            generatedAt: now,
            overview: {
                totalVendors: vendors.length, newVendors, newPrevWeek, totalCustomers, withCustomers,
                activeToday, activeWeek, entriesToday, byCurrency,
                activePaid: paid, activeTrials: planMix.TRIAL, activeFree: planMix.FREE, converted,
                suspended: suspendedCount, freeAtLimit, limitedFree: limitedFree.length,
                // Kept for older clients of this endpoint.
                activeLedgersToday: activeToday, todaysCount: entriesToday,
                totalPending: byCurrency.length > 1 ? null : byCurrency[0]?.totalPending ?? 0,
                todaysVolume: byCurrency.length > 1 ? null : byCurrency[0]?.todaysVolume ?? 0,
            },
            planMix,
            revenue: {
                mrr: Math.round(mrr), arr: Math.round(mrr * 12), currency: 'INR', paymentsLast30: paymentsCount,
                last30: [...revenue].map(([currency, minor]) => ({ currency, amount: new Money(minor, currency).toMajor() })),
            },
            signupsByDay: [...signupsByDay].map(([date, count]) => ({ date, count })),
            attention: {
                trialsEnding: trialsEnding.sort((a, b) => +a.endDate - +b.endDate).slice(0, 8), trialsEndingCount: trialsEnding.length,
                paidExpiring: paidExpiring.sort((a, b) => +a.endDate - +b.endDate).slice(0, 8), paidExpiringCount: paidExpiring.length,
            },
            push: {
                totalCampaigns: campaignsSnapshot.size,
                sentCount: campaigns.reduce((sum, c) => sum + Number(c.sentCount || 0), 0),
                failedCount: campaigns.reduce((sum, c) => sum + Number(c.failureCount || 0), 0),
                activeDevices: devicesCount.data().count,
            },
            recentVendors: vendors
                .map(doc => ({ id: doc.id, businessName: names.get(doc.id), phoneNumber: doc.get('phoneNumber') ?? null,
                    createdAt: billingDate(doc.get('createdAt')), planType: billingAccess(doc.data(), now).planType }))
                .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)).slice(0, 6),
            recentAudit: auditSnapshot.docs.map(doc => {
                const a = doc.data();
                return { id: doc.id, ...a, vendorName: a.vendorId ? names.get(a.vendorId) ?? null : null,
                    vendorNames: Array.isArray(a.vendorIds) ? a.vendorIds.slice(0, 3).map((id: string) => names.get(id) ?? 'Deleted shop') : null };
            }),
        }));
    } catch (error) {
        console.error('Admin stats error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
