import { normalizePlanType, type AdminPlanType } from '@/lib/admin-plans';

export type BillingSource = 'WEB' | 'PLAY_STORE' | 'APP_STORE' | 'LEGACY';

type Access = { planType: AdminPlanType; endDate: Date | null; source?: BillingSource | null };

type Membership = {
    planType?: string;
    status?: string;
    endDate?: unknown;
    source?: BillingSource;
};

export function billingDate(value: unknown): Date | null {
    const date = value instanceof Date ? value
        : typeof value === 'string' ? new Date(value)
        : (value as { toDate?: () => Date } | null)?.toDate?.();
    return date instanceof Date && Number.isFinite(date.getTime()) ? date : null;
}

export function billingAccess(vendor: {
    plan?: string;
    planStatus?: string;
    subscriptionEndDate?: unknown;
    subscription?: Membership;
    webBilling?: Membership;
    storeBilling?: Membership;
}, now = new Date()): Access {
    const old = vendor.subscription ?? {
        planType: billingDate(vendor.subscriptionEndDate)?.getUTCFullYear() === 2100 ? 'FREE' : vendor.plan, status: vendor.planStatus, endDate: vendor.subscriptionEndDate,
    };
    const memberships = [
        { ...old, source: 'LEGACY' as const },
        vendor.webBilling,
        vendor.storeBilling,
    ].filter((membership): membership is Membership => Boolean(membership));
    const active = memberships.flatMap((membership) => {
        const planType = normalizePlanType(membership.planType);
        const endDate = billingDate(membership.endDate);
        const perpetual = planType === 'LIFETIME' && membership.source === 'LEGACY';
        if (planType === 'FREE' || (membership.status ?? 'ACTIVE') !== 'ACTIVE' ||
            (!perpetual && (!endDate || endDate <= now))) return [];
        return [{ planType, endDate: perpetual ? null : endDate, source: membership.source }];
    }).sort((a, b) => (b.endDate?.getTime() ?? Infinity) - (a.endDate?.getTime() ?? Infinity));
    return active[0] ?? { planType: 'FREE', endDate: null, source: null };
}

export function webCheckoutEnabled() {
    return process.env.RAZORPAY_CHECKOUT_ENABLED === 'true' && Boolean(
        process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET && process.env.RAZORPAY_WEBHOOK_SECRET,
    );
}

function isAppleReviewVendor(vendorId?: string) {
    return Boolean(vendorId && vendorId === process.env.APPLE_IAP_REVIEW_VENDOR_ID);
}

export function appleSandboxAllowed(vendorId?: string) {
    return process.env.ALLOW_STORE_SANDBOX === 'true' || isAppleReviewVendor(vendorId);
}

export function storeCheckoutEnabled(source?: 'PLAY_STORE' | 'APP_STORE', vendorId?: string) {
    const play = process.env.GOOGLE_PLAY_BILLING_ENABLED === 'true' && Boolean(
        process.env.GOOGLE_PLAY_SERVICE_ACCOUNT_JSON && process.env.GOOGLE_PLAY_PUSH_AUDIENCE &&
        process.env.GOOGLE_PLAY_PUSH_EMAIL,
    );
    const apple = (process.env.APPLE_IAP_ENABLED === 'true' || isAppleReviewVendor(vendorId)) && Boolean(
        process.env.APPLE_IAP_PRIVATE_KEY && process.env.APPLE_IAP_KEY_ID && process.env.APPLE_IAP_ISSUER_ID &&
        process.env.APPLE_BUNDLE_ID && process.env.APPLE_APP_ID,
    );
    return source === 'PLAY_STORE' ? play : source === 'APP_STORE' ? apple : play || apple;
}
