import { periodEntries, summarizeActivity } from '@/lib/ledger/period';
import { validCollectionDate } from '@/lib/collections/overview';
import { NextRequest, NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { businessTimeContext, getUtcRangeForLocalDates } from '@/lib/time-context';
import { billingAccess } from '@/lib/payments/access';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export async function POST(req: NextRequest) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => null) ?? {};
        const { startDate, endDate, customerId } = body;

        if (!validCollectionDate(startDate) || !validCollectionDate(endDate) || startDate > endDate ||
            (customerId != null && (typeof customerId !== 'string' || customerId.includes('/')))) {
            return NextResponse.json({ error: 'Choose valid dates with the end on or after the start and a valid customer' }, { status: 400 });
        }

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();
        const timeContext = businessTimeContext(req, user.timeZone);

        const { start, end } = getUtcRangeForLocalDates(startDate, endDate, timeContext);

        const vendor = db.collection('vendors').doc(vendorId);
        const account = (await vendor.get()).data() ?? {};
        const currency = String(account.currency || 'INR').toUpperCase();
        const read = async (from: Date, to: Date) => (await periodEntries(vendor.collection('transactions'), from, to))
            .filter(tx => !customerId || tx.customerId === customerId);
        let comparison;
        if (body.comparePrevious === true) {
            const access = billingAccess(account);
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
            comparison = { startDate: priorStart, endDate: priorEnd, ...summarizeActivity(await read(priorRange.start, priorRange.end), currency) };
        }
        const transactions = await read(start, end);

        const customerIds = [...new Set(transactions.filter(tx => !tx.customerRemoved).map(tx => tx.customerId).filter(id => typeof id === 'string' && id && !id.includes('/')))];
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
            if (tx.customerRemoved) return { ...tx, customer: null };
            const customer = customers.get(tx.customerId);
            return customer ? { ...tx, customer } : tx;
        });

        return NextResponse.json(serializeFirestoreData({
            transactions: transactionsWithCustomer,
            currency, summary: summarizeActivity(transactions, currency),
            ...(comparison ? { comparison } : {}),
        }));
    } catch (error) {
        console.error('Error fetching transaction report:', error);
        return NextResponse.json({ error: 'Failed to fetch report data' }, { status: 500 });
    }
}
