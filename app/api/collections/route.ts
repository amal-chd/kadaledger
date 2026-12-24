import { randomUUID } from 'node:crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';
import { partyMoney } from '@/lib/ledger/balances';
import { collectionsOverview, followUpNoteLimit, readFollowUp, validCollectionDate } from '@/lib/collections/overview';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { billingAccess } from '@/lib/payments/access';
import { proRequiredBody } from '@/lib/payments/limits';
import { getClientTimeContext, getLocalDateKey, isValidTimeZone } from '@/lib/time-context';

const privateResponse = { headers: { 'Cache-Control': 'private, no-store' } };

export async function GET(req: Request) {
    const user = await getJwtPayload();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    try {
        const vendor = firebaseAdmin.firestore().collection('vendors').doc(user.sub);
        const data = (await vendor.get()).data();
        if (!data) return NextResponse.json({ error: 'Business not found' }, { status: 404 });
        const customers = await vendor.collection('customers').select('name', 'balance', 'balanceMinor', 'currentBalance', 'dueDate', 'collectionFollowUp').get();
        const time = getClientTimeContext(req);
        const timezone = data.timezone || data.timeZone;
        const now = new Date();
        const today = getLocalDateKey(now, typeof timezone === 'string' && isValidTimeZone(timezone) ? { ...time, timeZone: timezone } : time);
        const currency = String(data.currency || 'INR').trim().toUpperCase();
        const rows = customers.docs.map(doc => ({ ...doc.data(), id: doc.id }));

        return NextResponse.json(collectionsOverview(rows, currency, today, billingAccess(data, now).planType !== 'FREE'), privateResponse);
    } catch (error) {
        console.error('Fetch collections overview error:', error);
        return NextResponse.json({ error: 'Could not load collections' }, { status: 500 });
    }
}

export async function PATCH(req: Request) {
    const user = await getJwtPayload();
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => null);
    const { customerId, nextDate, note, revision } = body ?? {};
    if (typeof customerId !== 'string' || !customerId || customerId.length > 700 || customerId.includes('/') || customerId === '.' || customerId === '..') {
        return NextResponse.json({ error: 'Choose a customer' }, { status: 400 });
    }
    if (nextDate !== null && !validCollectionDate(nextDate)) {
        return NextResponse.json({ error: 'Choose a valid follow-up date' }, { status: 400 });
    }
    if (typeof note !== 'string' || note.trim().length > followUpNoteLimit || (revision !== null && typeof revision !== 'string')) {
        return NextResponse.json({ error: 'Enter a note of 300 characters or fewer and try again' }, { status: 400 });
    }

    try {
        const db = firebaseAdmin.firestore();
        const vendor = db.collection('vendors').doc(user.sub);
        const customer = vendor.collection('customers').doc(customerId);
        const trimmedNote = note.trim();
        const followUp = nextDate || trimmedNote ? { nextDate, note: trimmedNote, revision: randomUUID() } : null;
        const result = await db.runTransaction(async tx => {
            const vendorData = (await tx.get(vendor)).data();
            if (!vendorData) return { status: 404, body: { error: 'Business not found' } };
            if (billingAccess(vendorData).planType === 'FREE') return { status: 403, body: proRequiredBody('followUps') };
            const data = (await tx.get(customer)).data();
            if (!data) return { status: 404, body: { error: 'Customer not found' } };
            if (partyMoney(data, vendorData.currency || 'INR').amount <= 0n) {
                return { status: 409, body: { error: 'This customer no longer has an outstanding balance. Refresh collections to continue.' } };
            }
            const current = readFollowUp(data.collectionFollowUp);
            if ((current?.nextDate ?? null) === nextDate && (current?.note ?? '') === trimmedNote) {
                return { status: 200, body: { followUp: current } };
            }
            if ((current?.revision ?? null) !== revision) return { status: 409, body: { error: 'This follow-up has changed. Refresh collections before editing it again.' } };
            tx.update(customer, { collectionFollowUp: followUp ?? FieldValue.delete() });
            return { status: 200, body: { followUp } };
        });

        return NextResponse.json(result.body, { status: result.status, ...privateResponse });
    } catch (error) {
        console.error('Save collection follow-up error:', error);
        return NextResponse.json({ error: 'Could not save the follow-up' }, { status: 500 });
    }
}
