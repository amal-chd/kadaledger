import { NextResponse } from 'next/server';
import { enforceRateLimits, clientIp, RATE_RULES } from '@/lib/rate-limit';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export const dynamic = 'force-dynamic';

/**
 * Public Customer View Endpoint
 * Resolves the broken public route queried by /app/c/[id]/page.tsx
 */
export async function GET(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const limited = await enforceRateLimits(firebaseAdmin.firestore(), [
            { rule: RATE_RULES.publicCustomerPerIp, identity: clientIp(req) },
        ]);
        if (limited) return limited;

        const { id: customerId } = await params;
        if (!customerId) {
            return NextResponse.json({ error: 'Customer ID is required' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();

        // Query across vendors or find customer by ID
        // In Firestore, customers can be located via collectionGroup('customers') or direct query
        const customerGroupSnap = await db
            .collectionGroup('customers')
            .where('id', '==', customerId)
            .limit(1)
            .get();

        if (customerGroupSnap.empty) {
            return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
        }

        const customerDoc = customerGroupSnap.docs[0];
        const customerData = customerDoc.data();
        const vendorId = customerData.vendorId || customerDoc.ref.parent.parent?.id;

        if (!vendorId) {
            return NextResponse.json({ error: 'Vendor reference missing' }, { status: 404 });
        }

        // Fetch vendor details (excluding password hash)
        const vendorDoc = await db.collection('vendors').doc(vendorId).get();
        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const rawVendor = vendorDoc.data() || {};
        const vendor = {
            id: vendorId,
            businessName: rawVendor.businessName || 'Merchant',
            phoneNumber: rawVendor.phoneNumber || '',
            currency: rawVendor.currency || 'INR'
        };

        // Fetch recent transactions for this customer
        const txSnap = await customerDoc.ref
            .collection('transactions')
            .orderBy('date', 'desc')
            .limit(50)
            .get();

        const transactions = txSnap.docs.map(doc => doc.data());

        return NextResponse.json(serializeFirestoreData({
            customer: {
                id: customerData.id,
                name: customerData.name || 'Valued Customer',
                phoneNumber: customerData.phoneNumber || null,
            },
            balance: customerData.balance || customerData.currentBalance || 0,
            vendor,
            transactions
        }));

    } catch (error) {
        console.error('Public customer fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
