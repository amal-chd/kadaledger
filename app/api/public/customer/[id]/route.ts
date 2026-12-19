import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export async function GET(
    _req: Request,
    { params }: { params: Promise<{ id: string }> },
) {
    const user = await getJwtPayload();
    if (!user) return NextResponse.json({ error: 'Please sign in' }, { status: 401 });
    try {
        const { id } = await params;
        const vendor = firebaseAdmin.firestore().collection('vendors').doc(user.sub);
        const customer = vendor.collection('customers').doc(id);
        const [vendorDoc, customerDoc] = await Promise.all([vendor.get(), customer.get()]);
        if (!vendorDoc.exists || !customerDoc.exists) {
            return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
        }
        const activity = await customer.collection('transactions').orderBy('date', 'desc').limit(50).get();
        return NextResponse.json(serializeFirestoreData({
            vendor: { businessName: vendorDoc.get('businessName'), currency: vendorDoc.get('currency') ?? 'INR' },
            balance: customerDoc.get('balance') ?? customerDoc.get('currentBalance') ?? 0,
            transactions: activity.docs.map(doc => ({
                id: doc.id, type: doc.get('type'), amount: doc.get('amount'), date: doc.get('date') ?? doc.get('createdAt'),
            })),
        }), { headers: { 'Cache-Control': 'private, no-store' } });
    } catch {
        return NextResponse.json({ error: 'Customer records are temporarily unavailable' }, { status: 503 });
    }
}
