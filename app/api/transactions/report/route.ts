import { activityTotals, type ActivityEntry } from '@/lib/ledger/activity';
import { NextRequest, NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { getClientTimeContext, getUtcRangeForLocalDates } from '@/lib/time-context';
import { billingAccess } from '@/lib/payments/access';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export async function POST(req: NextRequest) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { startDate, endDate, customerId } = body;

        if (!startDate || !endDate) {
            return NextResponse.json({ error: 'Start date and end date are required' }, { status: 400 });
        }

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();
        const timeContext = getClientTimeContext(req);

        const { start, end } = getUtcRangeForLocalDates(startDate, endDate, timeContext);

        const vendor = db.collection('vendors').doc(vendorId);
        const query = (from: Date, to: Date) => vendor.collection('transactions')
            .where('date', '>=', from).where('date', '<=', to).orderBy('date', 'desc');
        const read = async (from: Date, to: Date) => (await query(from, to).get()).docs
            .map(doc => doc.data()).filter(tx => !customerId || tx.customerId === customerId);

        let comparison;
        if (body.comparePrevious === true) {
            const access = billingAccess((await vendor.get()).data() ?? {});
            if (access.planType === 'FREE') {
                return NextResponse.json({ error: 'Previous-period comparison requires Kada Ledger Pro' }, { status: 403 });
            }
            const dayMs = 86400000;
            const first = Date.parse(`${startDate}T00:00:00Z`);
            const last = Date.parse(`${endDate}T00:00:00Z`);
            const days = (last - first) / dayMs + 1;
            if (!Number.isInteger(days) || days < 1 || days > 366) {
                return NextResponse.json({ error: 'Choose a date range of 1 to 366 days to compare' }, { status: 400 });
            }
            const priorStart = new Date(first - days * dayMs).toISOString().slice(0, 10);
            const priorEnd = new Date(first - dayMs).toISOString().slice(0, 10);
            const priorRange = getUtcRangeForLocalDates(priorStart, priorEnd, timeContext);
            comparison = { startDate: priorStart, endDate: priorEnd, ...summarize(await read(priorRange.start, priorRange.end)) };
        }
        const transactions = await read(start, end);

        const customerIds = [...new Set(transactions.map(tx => tx.customerId).filter(Boolean))];
        const customers = new Map<string, { name?: string; phoneNumber?: string }>();
        const batchSize = 250;
        for (let start = 0; start < customerIds.length; start += batchSize) {
            const refs = customerIds.slice(start, start + batchSize).map(id => vendor.collection('customers').doc(id));
            const docs = await db.getAll(...refs, { fieldMask: ['name', 'phoneNumber'] });
            for (const doc of docs) {
                if (doc.exists) customers.set(doc.id, { name: doc.get('name'), phoneNumber: doc.get('phoneNumber') });
            }
        }
        const transactionsWithCustomer = transactions.map(tx => {
            const customer = customers.get(tx.customerId);
            return customer ? { ...tx, customer } : tx;
        });

        return NextResponse.json(serializeFirestoreData({
            transactions: transactionsWithCustomer,
            summary: summarize(transactions),
            ...(comparison ? { comparison } : {}),
        }));
    } catch (error) {
        console.error('Error fetching transaction report:', error);
        return NextResponse.json({ error: 'Failed to fetch report data' }, { status: 500 });
    }
}


function summarize(transactions: ActivityEntry[]) {
    const t = activityTotals(transactions);
    return { totalCredit: t.credit, totalPayment: t.payment, netBalance: Math.round((t.credit - t.payment) * 100) / 100, count: transactions.length };
}
