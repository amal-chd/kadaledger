import { billingAccess } from '@/lib/payments/access';
import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/jwt-secret';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import jwt from 'jsonwebtoken';
import { adminGrant, ADMIN_PLAN_TYPES } from '@/lib/admin-plans';
import { normalizePhone } from '@/lib/phone';

export const dynamic = 'force-dynamic';


export async function GET(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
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


        const { id: vendorId } = await params;
        const db = firebaseAdmin.firestore();

        const vendorDoc = await db.collection('vendors').doc(vendorId).get();

        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const vendor = vendorDoc.data();
        const normalizedPlanType = billingAccess(vendor!).planType;
        const normalizedStatus = String(vendor?.subscription?.status || vendor?.planStatus || 'ACTIVE').toUpperCase() === 'SUSPENDED'
            ? 'SUSPENDED'
            : 'ACTIVE';

        // Fetch recent customers (top 5)
        const customersSnapshot = await db.collection('vendors')
            .doc(vendorId)
            .collection('customers')
            .orderBy('createdAt', 'desc')
            .limit(5)
            .get();
        const customers = customersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        // Fetch recent transactions (top 10)
        const transactionsSnapshot = await db.collection('vendors')
            .doc(vendorId)
            .collection('transactions')
            .orderBy('date', 'desc')
            .limit(10)
            .get();
        const transactions = transactionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));

        // Calculate stats
        const allCustomersSnapshot = await db.collection('vendors').doc(vendorId).collection('customers').get();
        const allTransactionsSnapshot = await vendorDoc.ref.collection('transactions').count().get();

        const customerCount = allCustomersSnapshot.size;
        const transactionCount = allTransactionsSnapshot.data().count;

        // Calculate financial stats
        let totalPending = 0;
        allCustomersSnapshot.docs.forEach(doc => {
            const customer = doc.data();
            totalPending += Number(customer.balance || 0);
        });

        // Never send password hashes to the client, admin console included.
        const { password: _password, storeAccountToken: _account, signInProviders: _providers, ...safeVendor } = vendor || {};
        return NextResponse.json(serializeFirestoreData({
            ...safeVendor,
            id: vendorId,
            plan: normalizedPlanType,
            subscription: {
                ...(vendor?.subscription || {}),
                planType: normalizedPlanType, endDate: billingAccess(vendor!).endDate,
                status: normalizedStatus,
            },
            customers,
            transactions,
            stats: {
                customerCount,
                transactionCount,
                totalPending
            }
        }));

    } catch (error) {
        console.error('Fetch vendor details error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

// PATCH: Update Vendor (Subscription, Status, etc.)
export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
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


        const { id: vendorId } = await params;
        const body = await req.json();
        const { planType, status, businessName, phoneNumber, language } = body;

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(vendorId);
        const vendorDoc = await vendorRef.get();

        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const updateData: any = {};

        // Update Vendor Profile
        if (businessName) updateData.businessName = businessName;
        if (phoneNumber) {
            updateData.phoneNumber = phoneNumber;
            updateData.phoneSearchKey = normalizePhone(phoneNumber);
        }
        if (language) updateData.language = language;

        // Update subscription fields (assuming subscription is embedded in vendor doc)
        if (planType || status) {
            if (planType) {
                if (!ADMIN_PLAN_TYPES.includes(planType)) return NextResponse.json({ error: 'Unknown plan' }, { status: 400 });
                Object.assign(updateData, adminGrant(planType, new Date()));
            }
            if (status) {
                if (!['ACTIVE', 'SUSPENDED'].includes(status)) return NextResponse.json({ error: 'Unknown status' }, { status: 400 });
                updateData.planStatus = status;
                if (planType) updateData.subscription.status = status;
                else updateData['subscription.status'] = status;
            }
        }

        if (Object.keys(updateData).length > 0) {
            updateData.updatedAt = new Date();
            await vendorRef.update(updateData);
        }

        return NextResponse.json({ success: true });

    } catch (error) {
        console.error('Update vendor error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}


// DELETE: Remove/Suspend Vendor
export async function DELETE(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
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


        const { id: vendorId } = await params;
        const db = firebaseAdmin.firestore();

        // Delete subcollections (customers and transactions)
        const customersSnapshot = await db.collection('vendors').doc(vendorId).collection('customers').get();
        const customerDeletePromises = customersSnapshot.docs.map(doc => doc.ref.delete());
        await Promise.all(customerDeletePromises);

        const transactionsSnapshot = await db.collection('vendors').doc(vendorId).collection('transactions').get();
        const transactionDeletePromises = transactionsSnapshot.docs.map(doc => doc.ref.delete());
        await Promise.all(transactionDeletePromises);

        // Google and Apple sign-ins that opened this ledger
        const identities = await db.collection('auth_identities').where('vendorId', '==', vendorId).get();
        await Promise.all(identities.docs.map(doc => doc.ref.delete()));

        // Finally delete vendor document
        await db.collection('vendors').doc(vendorId).delete();

        return NextResponse.json({ success: true });

    } catch (error) {
        console.error('Delete vendor error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
