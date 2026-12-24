import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { billingAccess, billingDate, storeCheckoutEnabled } from '@/lib/payments/access';
import { invoiceUsageDoc, planLimits } from '@/lib/payments/limits';
import { businessDate } from '@/lib/ledger/posting-rules';

const HEADERS = { 'Cache-Control': 'private, no-store' };

export async function GET() {
    const user = await getJwtPayload();
    if (!user) return NextResponse.json({ error: 'Please sign in' }, { status: 401 });
    try {
        const db = firebaseAdmin.firestore();
        const [vendor, payments] = await Promise.all([
            db.collection('vendors').doc(user.sub).get(),
            db.collection('subscription_payments').where('vendorId', '==', user.sub).get(),
        ]);
        if (!vendor.exists) return NextResponse.json({ error: 'Account not found' }, { status: 404 });
        const data = vendor.data()!;
        const vendorRef = db.collection('vendors').doc(user.sub);
        const month = businessDate(new Date(), data.timezone || 'Asia/Kolkata').slice(0, 7);
        const [invoiceUsage, activeItems] = await Promise.all([
            vendorRef.collection('counters').doc(invoiceUsageDoc(month)).get(),
            vendorRef.collection('items').where('archived', '==', false).count().get(),
        ]);
        const usage = { ...planLimits(data), invoicesThisMonth: Number(invoiceUsage.get('count') ?? 0), activeItems: activeItems.data().count };
        const history = payments.docs.map((doc) => {
            const row = doc.data();
            return {
                paymentId: doc.id,
                interval: row.interval ?? null,
                amountMinor: row.amountMinor,
                amountRefundedMinor: row.amountRefundedMinor ?? '0',
                currency: row.currency,
                paidAt: billingDate(row.paidAt ?? row.appliedAt),
                status: row.status ?? 'PAID',
            };
        }).sort((a, b) => (b.paidAt?.getTime() ?? 0) - (a.paidAt?.getTime() ?? 0));
        return NextResponse.json({
            access: billingAccess(data),
            usage,
            storeAvailable: storeCheckoutEnabled(),
            storeMembership: data.storeBilling?.status === 'ACTIVE' ? {
                source: data.storeBilling.source,
                endDate: billingDate(data.storeBilling.endDate),
                autoRenews: data.storeBilling.autoRenews,
            } : null,
            webHistory: history,
        }, { headers: HEADERS });
    } catch {
        return NextResponse.json({ error: 'Could not load billing' }, { status: 503, headers: HEADERS });
    }
}
