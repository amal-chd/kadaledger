import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/jwt-secret';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import jwt from 'jsonwebtoken';

export const dynamic = 'force-dynamic';


export async function GET(req: Request) {
    try {
        // Auth Check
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

        const { searchParams } = new URL(req.url);
        const page = Math.max(1, parseInt(searchParams.get('page') || '1') || 1);
        const limit = Math.min(100, Math.max(1, parseInt(searchParams.get('limit') || '10') || 10));
        const skip = (page - 1) * limit;
        const type = String(searchParams.get('type') || 'ALL').toUpperCase();
        const db = firebaseAdmin.firestore();
        const vendors = await db.collection('vendors').select('businessName', 'currency').get();
        // Read only dates to merge legacy ISO dates and Firestore timestamps.
        // Nested customer copies of transactions must not be counted twice.
        const rows: { ref: FirebaseFirestore.DocumentReference; time: number; vendor: FirebaseFirestore.DocumentData }[] = [];
        for (let offset = 0; offset < vendors.size; offset += 12) {
            await Promise.all(vendors.docs.slice(offset, offset + 12).map(async vendor => {
                const dates = await vendor.ref.collection('transactions').select('date', 'type').get();
                for (const doc of dates.docs) {
                    const kind = doc.get('type');
                    if (type === 'CREDIT' && kind !== 'CREDIT') continue;
                    if (type === 'PAYMENT' && kind !== 'PAYMENT' && kind !== 'DEBIT') continue;
                    const date = doc.get('date');
                    rows.push({ ref: doc.ref, time: typeof date === 'number' ? date : date?.toMillis?.() ?? (Date.parse(date) || 0), vendor: { ...vendor.data(), id: vendor.id } });
                }
            }));
        }
        rows.sort((a,b) => b.time - a.time || a.ref.path.localeCompare(b.ref.path));
        const total = rows.length;
        const transactions = await Promise.all(rows.slice(skip, skip + limit).map(async ({ref, vendor}) => {
            const tx = (await ref.get()).data();
            const id = tx?.customerId;
            const customer = !tx?.customerRemoved && typeof id === 'string' && id && !id.includes('/')
                ? (await ref.parent.parent!.collection('customers').doc(id).get()).data() : null;
            return { ...tx, id: ref.id, vendor, customer: customer ? { name: customer.name, phoneNumber: customer.phoneNumber } : null };
        }));

        return NextResponse.json(serializeFirestoreData({
            data: transactions,
            meta: {
                total,
                page,
                limit,
                pages: Math.ceil(total / limit)
            }
        }));

    } catch (error) {
        console.error('Fetch transactions error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
