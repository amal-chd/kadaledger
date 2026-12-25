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
import { planLimits, invoiceUsageDoc } from '@/lib/payments/limits';
import { businessDate } from '@/lib/ledger/posting-rules';
import { toDate } from '@/lib/admin-auth';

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

        const vendor = vendorDoc.data()!;
        const ref = vendorDoc.ref;
        const access = billingAccess(vendor);
        const normalizedPlanType = access.planType;
        const normalizedStatus = suspended(vendor) ? 'SUSPENDED' : 'ACTIVE';
        const limits = planLimits(vendor);
        const month = businessDate(new Date(), vendor.timezone || 'Asia/Kolkata').slice(0, 7);
        const count = async (q: FirebaseFirestore.Query) => (await q.count().get()).data().count;

        const [customersSnapshot, allCustomers, transactionsSnapshot, latestInvoices, transactionCount, invoiceCount,
            itemCount, supplierCount, usage, payments, purchases, auditOne, auditMany, devices] = await Promise.all([
            ref.collection('customers').orderBy('createdAt', 'desc').limit(8).get(),
            ref.collection('customers').select('balance', 'currentBalance').get(),
            ref.collection('transactions').orderBy('date', 'desc').limit(15).get(),
            ref.collection('invoices').orderBy('createdAt', 'desc').limit(8).get().catch(() => null),
            count(ref.collection('transactions')),
            count(ref.collection('invoices')),
            count(ref.collection('items').where('archived', '==', false)),
            count(ref.collection('suppliers')),
            ref.collection('counters').doc(invoiceUsageDoc(month)).get(),
            db.collection('subscription_payments').where('vendorId', '==', vendorId).get(),
            db.collection('store_purchases').where('vendorId', '==', vendorId).get(),
            db.collection('admin_audit').where('vendorId', '==', vendorId).get(),
            db.collection('admin_audit').where('vendorIds', 'array-contains', vendorId).get(),
            db.collection('devices').where('vendorId', '==', vendorId).get(),
        ]);

        const totalPending = sumMoney(allCustomers.docs.map(doc => doc.get('balance') ?? doc.get('currentBalance')), vendor.currency || 'INR');
        const byDate = (field: string) => (a: FirebaseFirestore.DocumentData, b: FirebaseFirestore.DocumentData) =>
            (toDate(b[field])?.getTime() ?? 0) - (toDate(a[field])?.getTime() ?? 0);

        // Never send password hashes, store tokens or sign-in identities to the client, admin console included.
        const { password, storeAccountToken: _account, signInProviders, ...safeVendor } = vendor;
        return NextResponse.json(serializeFirestoreData({
            ...safeVendor,
            id: vendorId,
            plan: normalizedPlanType,
            subscription: { ...(vendor.subscription || {}), planType: normalizedPlanType, endDate: access.endDate, status: normalizedStatus },
            signIn: { password: Boolean(password), google: Boolean(signInProviders?.google), apple: Boolean(signInProviders?.apple) },
            customers: customersSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })),
            transactions: transactionsSnapshot.docs.map(doc => ({ id: doc.id, ...doc.data() })),
            invoices: (latestInvoices?.docs ?? []).map(doc => {
                const i = doc.data();
                return { id: doc.id, invoiceNumber: i.invoiceNumber, customerName: i.buyer?.name ?? i.customerName ?? null, currency: i.currency ?? null,
                    totalMinor: String(i.totals?.totalMinor ?? i.totalMinor ?? 0), status: i.status ?? null, issueDate: i.issueDate ?? null, createdAt: i.createdAt };
            }),
            payments: payments.docs.map(doc => ({ id: doc.id, ...doc.data() })).sort(byDate('paidAt')),
            storePurchases: purchases.docs.map(doc => {
                const p = doc.data();
                return { id: doc.id, source: p.source, planType: p.planType, status: p.status, endDate: p.endDate,
                    autoRenews: p.autoRenews ?? null, checkedAt: p.checkedAt, superseded: p.superseded === true };
            }).sort(byDate('checkedAt')),
            audit: [...auditOne.docs, ...auditMany.docs].map(doc => ({ id: doc.id, ...doc.data() })).sort(byDate('createdAt')).slice(0, 30),
            devices: devices.docs.map(doc => {
                const d = doc.data();
                return { id: doc.id, platform: d.platform ?? null, appVersion: d.appVersion ?? null, updatedAt: d.updatedAt ?? d.createdAt ?? null };
            }),
            usage: { ...limits, invoicesThisMonth: Number(usage.get('count') ?? 0), activeItems: itemCount, month },
            lastActivityAt: toDate(transactionsSnapshot.docs[0]?.get('date')),
            stats: { customerCount: allCustomers.size, supplierCount, transactionCount, invoiceCount, itemCount, totalPending },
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
        if (status === 202) await db.collection('admin_audit').add({ vendorId, action: 'CLOSE_ACCOUNT', createdAt: new Date() });
        return NextResponse.json(status === 202
            ? { success: true, retentionReview: 'PENDING' }
            : { error: 'Could not close account. Check its status and linked devices.' }, { status });

    } catch (error) {
        console.error('Delete vendor error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
