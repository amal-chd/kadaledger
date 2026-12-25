import { NextResponse } from 'next/server';
import { Money } from '@/lib/accounting/money';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { billingAccess } from '@/lib/payments/access';
import { PLAN_DEFAULTS } from '@/lib/admin-plans';
import { adminGuard, toDate } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

const DAY = 86400000;

/** Subscription money: web payments, store subscriptions and the paid plans they hold up. */
export async function GET(req: Request) {
    const denied = adminGuard(req);
    if (denied) return denied;
    try {
        const db = firebaseAdmin.firestore();
        const now = new Date();
        const [vendors, payments, purchases, savedPlans] = await Promise.all([
            db.collection('vendors').select('businessName', 'phoneNumber', 'plan', 'planStatus', 'subscription', 'subscriptionEndDate',
                'trialEndDate', 'trialStartDate', 'createdAt', 'accessSuspended', 'storeBilling', 'webBilling').get(),
            db.collection('subscription_payments').get(),
            db.collection('store_purchases').get(),
            db.collection('plans').get(),
        ]);
        const names = new Map(vendors.docs.map(doc => [doc.id, String(doc.get('businessName') || 'Unnamed shop')]));
        const plans = Object.fromEntries(PLAN_DEFAULTS.map(p => [p.id, { ...p, ...savedPlans.docs.find(d => d.id === p.id)?.data() }]));

        // Monthly totals for the last six months, per currency.
        const months: string[] = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
            months.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
        }
        const monthly = new Map<string, Map<string, bigint>>();
        const refunds = new Map<string, bigint>();
        const rows = payments.docs.map(doc => {
            const p = doc.data();
            const paidAt = toDate(p.paidAt);
            const currency = String(p.currency || 'INR').toUpperCase();
            const amount = BigInt(p.amountMinor ?? 0);
            const refunded = BigInt(p.amountRefundedMinor ?? 0);
            if (p.status === 'PAID' && paidAt) {
                const key = `${paidAt.getFullYear()}-${String(paidAt.getMonth() + 1).padStart(2, '0')}`;
                if (months.includes(key)) {
                    const byCurrency = monthly.get(key) ?? new Map();
                    byCurrency.set(currency, (byCurrency.get(currency) ?? 0n) + amount - refunded);
                    monthly.set(key, byCurrency);
                }
            }
            if (refunded > 0n) refunds.set(currency, (refunds.get(currency) ?? 0n) + refunded);
            return {
                id: doc.id, vendorId: p.vendorId, vendorName: names.get(p.vendorId) ?? 'Deleted shop', planId: p.planId ?? null,
                interval: p.interval ?? null, status: p.status ?? null, paidAt, currency,
                amount: new Money(amount, currency).toMajor(), refunded: new Money(refunded, currency).toMajor(), source: 'WEB',
            };
        }).sort((a, b) => (b.paidAt?.getTime() ?? 0) - (a.paidAt?.getTime() ?? 0));

        const store = purchases.docs.map(doc => {
            const p = doc.data();
            return { id: doc.id, vendorId: p.vendorId ?? null, vendorName: p.vendorId ? names.get(p.vendorId) ?? 'Deleted shop' : 'Not linked',
                source: p.source ?? null, planType: p.planType ?? null, status: p.status ?? null, endDate: toDate(p.endDate),
                autoRenews: p.autoRenews ?? null, checkedAt: toDate(typeof p.checkedAt === 'number' ? p.checkedAt : p.checkedAt), superseded: p.superseded === true };
        }).sort((a, b) => (b.checkedAt?.getTime() ?? 0) - (a.checkedAt?.getTime() ?? 0));

        // Paid plans held right now, and the ones that end soon.
        const active = { MONTHLY: 0, YEARLY: 0, LIFETIME: 0 };
        const renewals: { id: string; businessName: string; planType: string; endDate: Date | null }[] = [];
        for (const doc of vendors.docs) {
            const access = billingAccess(doc.data(), now);
            if (access.planType !== 'MONTHLY' && access.planType !== 'YEARLY' && access.planType !== 'LIFETIME') continue;
            active[access.planType]++;
            const end = toDate(access.endDate);
            if (access.planType !== 'LIFETIME' && end && +end - +now < 30 * DAY) {
                renewals.push({ id: doc.id, businessName: names.get(doc.id)!, planType: access.planType, endDate: end });
            }
        }
        const mrr = active.MONTHLY * Number(plans.MONTHLY.price) + active.YEARLY * Number(plans.YEARLY.price) / 12;

        return NextResponse.json(serializeFirestoreData({
            summary: {
                mrr: Math.round(mrr), arr: Math.round(mrr * 12), currency: 'INR', active,
                lifetimeValue: active.LIFETIME * Number(plans.LIFETIME.price),
                prices: { MONTHLY: plans.MONTHLY.price, YEARLY: plans.YEARLY.price, LIFETIME: plans.LIFETIME.price },
                refunds: [...refunds].map(([currency, minor]) => ({ currency, amount: new Money(minor, currency).toMajor() })),
            },
            monthly: months.map(month => ({
                month,
                totals: [...(monthly.get(month) ?? new Map())].map(([currency, minor]) => ({ currency, amount: new Money(minor, currency).toMajor() })),
            })),
            renewals: renewals.sort((a, b) => (a.endDate?.getTime() ?? 0) - (b.endDate?.getTime() ?? 0)),
            payments: rows.slice(0, 200),
            storePurchases: store.slice(0, 200),
        }));
    } catch (error) {
        console.error('Admin revenue error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
