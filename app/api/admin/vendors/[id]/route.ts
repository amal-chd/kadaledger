import { closeVendor } from '@/lib/vendor-closure';
import { validatePhone, validateBusinessName, AuthInputError } from '@/lib/auth-validation';
import { suspended } from '@/lib/vendor-session';
import { sumMoney } from '@/lib/ledger/balances';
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
        if (!vendorId || vendorId.includes('/') || vendorId === 'admin') return NextResponse.json({ error: 'Invalid vendor' }, { status: 400 });
        const db = firebaseAdmin.firestore();

        const vendorDoc = await db.collection('vendors').doc(vendorId).get();

        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const vendor = vendorDoc.data();
        const normalizedPlanType = billingAccess(vendor!).planType;
        const normalizedStatus = suspended(vendor ?? {})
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
        const totalPending = sumMoney(allCustomersSnapshot.docs.map(doc => doc.get('balance') ?? doc.get('currentBalance')), vendor?.currency || 'INR');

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
        if (!vendorId || vendorId.includes('/') || vendorId === 'admin') return NextResponse.json({ error: 'Invalid vendor' }, { status: 400 });
        const body = await req.json();
        const { planType, status, businessName, phoneNumber, language } = body;

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(vendorId);
        const vendorDoc = await vendorRef.get();

        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        if (planType !== undefined && !ADMIN_PLAN_TYPES.includes(planType)) return NextResponse.json({ error: 'Unknown plan' }, { status: 400 });
        if (status !== undefined && !['ACTIVE', 'SUSPENDED'].includes(status)) return NextResponse.json({ error: 'Unknown status' }, { status: 400 });
        const name = businessName !== undefined ? validateBusinessName(businessName) : null;
        const phone = phoneNumber !== undefined ? validatePhone(phoneNumber) : null;
        if (language !== undefined && (typeof language !== 'string' || !language.trim() || language.length > 40)) {
            return NextResponse.json({ error: 'Invalid language' }, { status: 400 });
        }
        if (!name && !phone && !language && !status && !planType) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
        const updated = await db.runTransaction(async tx => {
            const account = await tx.get(vendorRef);
            if (!account.exists) return false;
            const now = new Date();
            const changes: Record<string, unknown> = { updatedAt: now };
            if (name) changes.businessName = name;
            if (language) changes.language = language;
            if (phone) {
                const index = db.collection('phone_index');
                const currentKey = normalizePhone(account.get('phoneSearchKey') || account.get('phoneNumber'));
                const target = await tx.get(index.doc(phone.searchKey));
                if (target.exists && target.get('vendorId') !== vendorId) return false;
                for (const [field, value] of [['phoneSearchKey', phone.searchKey], ['phoneNumber', phone.phoneNumber]]) {
                    const matches = await tx.get(db.collection('vendors').where(field, '==', value).limit(2));
                    if (matches.docs.some(match => match.id !== vendorId)) return false;
                }
                const old = currentKey && currentKey !== phone.searchKey ? await tx.get(index.doc(currentKey)) : null;
                if (old?.get('vendorId') === vendorId) tx.delete(old.ref);
                if (!target.exists) tx.create(target.ref, { vendorId, createdAt: now });
                changes.phoneNumber = phone.phoneNumber;
                changes.phoneSearchKey = phone.searchKey;
                if (currentKey !== phone.searchKey) changes.sessionVersion = (account.get('sessionVersion') ?? 0) + 1;
            }
            const state = status ?? (suspended(account.data()!) ? 'SUSPENDED' : 'ACTIVE');
            if (planType) {
                const grant = adminGrant(planType, now);
                Object.assign(changes, grant, { planStatus: state, subscription: { ...grant.subscription, status: state } });
            } else if (status) {
                changes.planStatus = status;
                changes['subscription.status'] = status;
            }
            if (status) changes.accessSuspended = status === 'SUSPENDED';
            if (state === 'SUSPENDED') changes.sessionVersion = (account.get('sessionVersion') ?? 0) + 1;
            tx.update(vendorRef, changes);
            tx.create(db.collection('admin_audit').doc(), {
                vendorId, action: 'UPDATE_VENDOR', createdAt: now, fields: Object.keys(changes),
                status: status ?? null, planType: planType ?? null,
            });
            return true;
        });
        if (!updated) return NextResponse.json({ error: 'Vendor changed or phone already in use' }, { status: 409 });
        return NextResponse.json({ success: true });

    } catch (error) {
        if (error instanceof AuthInputError) return NextResponse.json({ error: error.message }, { status: 400 });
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
        if (!vendorId || vendorId.includes('/') || vendorId === 'admin') return NextResponse.json({ error: 'Invalid vendor' }, { status: 400 });
        const db = firebaseAdmin.firestore();

        const status = await closeVendor(db, vendorId, 'ADMIN');
        return NextResponse.json(status === 202
            ? { success: true, retentionReview: 'PENDING' }
            : { error: 'Could not close account. Check its status and linked devices.' }, { status });

    } catch (error) {
        console.error('Delete vendor error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
