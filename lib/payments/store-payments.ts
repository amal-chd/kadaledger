import { createHash, randomUUID } from 'node:crypto';
import type { Firestore } from 'firebase-admin/firestore';
import { billingDate } from './access';

export type StoreSource = 'PLAY_STORE' | 'APP_STORE';
export type StorePlan = 'MONTHLY' | 'YEARLY' | 'LIFETIME';
export const PLAY_LIFETIME = 'kada_ledger_pro_lifetime';

export const PLAY_PACKAGE = 'com.thekadaledger.app';
export const PLAY_PRODUCTS = {
    kada_ledger_pro_monthly: { planType: 'MONTHLY', basePlan: 'monthly' },
    kada_ledger_pro_yearly: { planType: 'YEARLY', basePlan: 'yearly' },
} as const;
export const APPLE_PRODUCTS = {
    'com.thekadaledger.pro.monthly': 'MONTHLY',
    'com.thekadaledger.pro.yearly': 'YEARLY',
} as const;

export type StorePurchase = {
    source: StoreSource;
    id: string;
    accountToken: string | null;
    planType: StorePlan;
    checkedAt: number;
    endDate: Date | null;
    status: 'ACTIVE' | 'EXPIRED';
    autoRenews: boolean;
    replacedId?: string;
};

export class InvalidStorePurchase extends Error {}
export class ForeignStorePurchase extends Error {}

const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i;

export async function storeAccountToken(db: Firestore, vendorId: string) {
    const vendor = db.collection('vendors').doc(vendorId);
    const token = randomUUID();
    return db.runTransaction(async transaction => {
        const current = await transaction.get(vendor);
        if (!current.exists) throw new ForeignStorePurchase('Account not found');
        const existing: unknown = current.get('storeAccountToken');
        if (typeof existing === 'string' && UUID.test(existing)) return existing;
        transaction.create(db.collection('store_billing_accounts').doc(token), { vendorId });
        transaction.update(vendor, { storeAccountToken: token });
        return token;
    });
}

function purchaseKey(source: StoreSource, id: string) {
    return createHash('sha256').update(`${source}:${id}`).digest('hex');
}

export async function saveStorePurchase(db: Firestore, purchase: StorePurchase, signedInVendor?: string) {
    const records = db.collection('store_purchases');
    const key = purchaseKey(purchase.source, purchase.id);
    const reference = records.doc(key);
    const bound = purchase.accountToken?.toLowerCase();
    const ownerRef = bound && UUID.test(bound) ? db.collection('store_billing_accounts').doc(bound) : null;
    const previousRef = purchase.replacedId ? records.doc(purchaseKey(purchase.source, purchase.replacedId)) : null;

    return db.runTransaction(async transaction => {
        const [stored, owner, previous] = await Promise.all([
            transaction.get(reference),
            ownerRef ? transaction.get(ownerRef) : null,
            previousRef ? transaction.get(previousRef) : null,
        ]);
        const storedOwner = stored.get('vendorId') as string | undefined;
        const linkedOwner = previous?.get('vendorId') as string | undefined;
        const tokenOwner = owner?.get('vendorId') as string | undefined;
        const vendorId = storedOwner ?? tokenOwner ?? linkedOwner;
        if (!vendorId || (signedInVendor && signedInVendor !== vendorId) ||
            (tokenOwner && tokenOwner !== vendorId) || (linkedOwner && linkedOwner !== vendorId) ||
            (bound && !tokenOwner && !storedOwner)) {
            if (!signedInVendor) return { recorded: false, active: false };
            throw new ForeignStorePurchase('This purchase cannot be restored to this Kada Ledger account');
        }

        const vendorRef = db.collection('vendors').doc(vendorId);
        const [vendor, history] = await Promise.all([
            transaction.get(vendorRef), transaction.get(records.where('vendorId', '==', vendorId)),
        ]);
        if (!vendor.exists) {
            if (!signedInVendor) return { recorded: false, active: false };
            throw new ForeignStorePurchase('Account not found');
        }
        if (Number(stored.get('checkedAt')) > purchase.checkedAt) {
            return { recorded: true, active: stored.get('status') === 'ACTIVE' &&
                (stored.get('planType') === 'LIFETIME' || (billingDate(stored.get('endDate'))?.getTime() ?? 0) > Date.now()) && !stored.get('superseded') };
        }

        // Store a hash of the purchase identity as the Firestore document key.
        const { source, planType, checkedAt, endDate, status, autoRenews } = purchase;
        const latest = { source, planType, checkedAt, endDate, status, autoRenews, vendorId,
            superseded: stored.get('superseded') === true };
        const supersedesPrevious = previous?.exists && latest.status === 'ACTIVE' && previousRef;
        const eligible = [
            latest,
            ...history.docs.filter(doc => doc.id !== key && (!supersedesPrevious || doc.id !== previousRef?.id)).map(doc => doc.data()),
        ].filter(row => row.status === 'ACTIVE' && !row.superseded && (row.planType === 'LIFETIME' || (billingDate(row.endDate)?.getTime() ?? 0) > Date.now()));
        eligible.sort((a, b) => (billingDate(b.endDate)?.getTime() ?? Infinity) - (billingDate(a.endDate)?.getTime() ?? Infinity));
        const active = eligible[0];
        if (supersedesPrevious) transaction.update(previousRef, { superseded: true });
        transaction.set(reference, latest);
        transaction.update(vendorRef, {
            storeBilling: active ? {
                source: active.source, planType: active.planType, status: active.status,
                endDate: active.endDate, autoRenews: active.autoRenews,
            } : { source: null, planType: 'FREE', status: 'EXPIRED', endDate: null, autoRenews: false },
        });
        return { recorded: true, active: latest.status === 'ACTIVE' && !latest.superseded };
    });
}
