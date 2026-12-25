import { sumMoney } from '@/lib/ledger/balances';
import { suspended } from '@/lib/vendor-session';
import { billingAccess } from '@/lib/payments/access';
import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/jwt-secret';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import jwt from 'jsonwebtoken';
import { normalizePlanType } from '@/lib/admin-plans';
import type { DocumentData, DocumentReference } from 'firebase-admin/firestore';
import { toDate } from '@/lib/admin-auth';

const FIRESTORE_RESOURCE_EXHAUSTED = 8;

interface VendorRow {
    ref: DocumentReference;
    data: DocumentData;
    sortValue: number;
    customerStats?: Awaited<ReturnType<typeof readCustomerStats>>;
    transactionCount?: number;
}

async function inBatches<T, Result>(items: T[], read: (item: T) => Promise<Result>): Promise<Result[]> {
    const results: Result[] = [];
    const batchSize = 12;
    for (let start = 0; start < items.length; start += batchSize) {
        results.push(...await Promise.all(items.slice(start, start + batchSize).map(read)));
    }
    return results;
}

async function readCustomerStats(vendor: DocumentReference, currency = 'INR') {
    const customers = await vendor.collection('customers').select('balance', 'currentBalance').get();
    return {
        customerCount: customers.size,
        totalPending: sumMoney(customers.docs.map(doc => doc.get('balance') ?? doc.get('currentBalance')), currency),
    };
}

async function countRecords(vendor: DocumentReference, collection: 'customers' | 'transactions') {
    return (await vendor.collection(collection).count().get()).data().count;
}

async function verifyAdmin(req: Request) {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) return false;

    try {
        const token = authHeader.split(' ')[1];
        const decoded = jwt.verify(token, getJwtSecret());
        return typeof decoded === 'object' && decoded.role === 'ADMIN';
    } catch {
        return false;
    }
}

export async function GET(req: Request) {
    try {
        const isAdmin = await verifyAdmin(req);
        if (!isAdmin) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 403 });
        }

        const { searchParams } = new URL(req.url);
        const search = searchParams.get('search') || '';
        const plan = String(searchParams.get('plan') || 'ALL').toUpperCase();
        const status = String(searchParams.get('status') || 'ALL').toUpperCase();
        const sortBy = String(searchParams.get('sortBy') || 'createdAt').toLowerCase();
        const sortOrder = String(searchParams.get('sortOrder') || 'desc').toLowerCase() === 'asc' ? 'asc' : 'desc';
        const page = Math.max(1, Number.parseInt(searchParams.get('page') || '', 10) || 1);
        const limit = Math.min(100, Math.max(1, Number.parseInt(searchParams.get('limit') || '', 10) || 10));
        const segment = String(searchParams.get('segment') || 'ALL').toUpperCase();
        const now = Date.now();

        const db = firebaseAdmin.firestore();
        const vendorsSnapshot = await db.collection('vendors').get();

        const searchLower = search.toLowerCase();
        const vendors = vendorsSnapshot.docs.map<VendorRow>((doc) => {
            const { password: _password, storeAccountToken: _account, signInProviders: _providers, ...vendor } = doc.data();
            const { planType: effective, endDate } = billingAccess(vendor);
            const normalizedStatus = suspended(vendor) ? 'SUSPENDED' : 'ACTIVE';
            const createdAt = vendor.createdAt?.toDate ? vendor.createdAt.toDate() : new Date(vendor.createdAt ?? NaN);
            return {
                ref: doc.ref,
                data: {
                    ...vendor,
                    id: doc.id,
                    createdAt,
                    subscription: {
                        ...vendor.subscription,
                        planType: normalizedStatus === 'SUSPENDED' ? normalizePlanType(vendor.subscription?.planType || vendor.plan) : effective,
                        endDate,
                        status: normalizedStatus === 'SUSPENDED' ? 'SUSPENDED' : 'ACTIVE',
                    },
                },
                sortValue: createdAt.getTime() || 0,
            };
        }).filter(({ data }) => {
            const matchesSearch = String(data.businessName ?? '').toLowerCase().includes(searchLower) ||
                String(data.phoneNumber ?? '').toLowerCase().includes(searchLower);
            const end = toDate(data.subscription.endDate)?.getTime() ?? NaN;
            const created = data.createdAt instanceof Date ? data.createdAt.getTime() : NaN;
            const inSegment = segment === 'ALL'
                || (segment === 'NEW' && now - created < 7 * 86400000)
                || (segment === 'TRIAL_ENDING' && data.subscription.planType === 'TRIAL' && end - now < 3 * 86400000)
                || (segment === 'PAID' && ['MONTHLY', 'YEARLY', 'LIFETIME'].includes(data.subscription.planType))
                || (segment === 'EXPIRING' && ['MONTHLY', 'YEARLY'].includes(data.subscription.planType) && end - now < 7 * 86400000)
                || (segment === 'SUSPENDED' && data.subscription.status === 'SUSPENDED');
            const digits = searchLower.replace(/\D/g, '');
            const matchesId = searchLower.length >= 6 && String(data.id).toLowerCase().includes(searchLower);
            return (matchesSearch || matchesId || (digits.length >= 3 && String(data.phoneNumber ?? '').replace(/\D/g, '').includes(digits))) &&
                inSegment && (plan === 'ALL' || data.subscription.planType === plan) &&
                (status === 'ALL' || data.subscription.status === status);
        });

        // Date sorting needs no subcollection reads until the page is selected.
        if (sortBy === 'pending' || sortBy === 'customers' || sortBy === 'transactions') {
            await inBatches(vendors, async (vendor) => {
                if (sortBy === 'pending') {
                    vendor.customerStats = await readCustomerStats(vendor.ref, vendor.data.currency);
                    vendor.sortValue = vendor.customerStats.totalPending;
                } else if (sortBy === 'transactions') {
                    vendor.transactionCount = await countRecords(vendor.ref, 'transactions');
                    vendor.sortValue = vendor.transactionCount;
                } else {
                    vendor.sortValue = await countRecords(vendor.ref, 'customers');
                }
            });
        }

        const direction = sortOrder === 'asc' ? 1 : -1;
        vendors.sort((a, b) => {
            if (sortBy === 'pending') {
                const group = String(a.data.currency || 'INR').localeCompare(b.data.currency || 'INR');
                if (group) return group;
            }
            return (a.sortValue - b.sortValue) * direction;
        });
        const skip = (page - 1) * limit;
        const paginatedVendors = await inBatches(vendors.slice(skip, skip + limit), async (vendor) => {
            const [customerStats, transactionCount, latest] = await Promise.all([
                vendor.customerStats ?? readCustomerStats(vendor.ref, vendor.data.currency),
                vendor.transactionCount ?? countRecords(vendor.ref, 'transactions'),
                vendor.ref.collection('transactions').orderBy('date', 'desc').select('date').limit(1).get(),
            ]);
            return { ...vendor.data, ...customerStats, transactionCount, lastActivityAt: toDate(latest.docs[0]?.get('date')) };
        });

        return NextResponse.json({
            data: serializeFirestoreData(paginatedVendors),
            meta: {
                total: vendors.length,
                page,
                limit,
                pages: Math.ceil(vendors.length / limit),
                filters: { plan, status, segment, sortBy, sortOrder, search }
            }
        });

    } catch (error) {
        if ((error as { code?: number } | null)?.code === FIRESTORE_RESOURCE_EXHAUSTED) {
            return NextResponse.json({ error: 'Cloud Firestore has reached its quota. Try again later.' }, { status: 503 });
        }
        console.error('Admin vendors fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
