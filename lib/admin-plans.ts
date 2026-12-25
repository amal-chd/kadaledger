export const ADMIN_PLAN_TYPES = ['FREE', 'MONTHLY', 'YEARLY', 'LIFETIME'] as const;

export type AdminPlanType = (typeof ADMIN_PLAN_TYPES)[number];

const LEGACY_TO_CANONICAL: Record<string, AdminPlanType> = {
    TRIAL: 'FREE',
    PROFESSIONAL: 'MONTHLY',
    BUSINESS: 'YEARLY',
};

export function normalizePlanType(input: unknown): AdminPlanType {
    const value = String(input || '').toUpperCase();
    if (ADMIN_PLAN_TYPES.includes(value as AdminPlanType)) {
        return value as AdminPlanType;
    }
    if (LEGACY_TO_CANONICAL[value]) {
        return LEGACY_TO_CANONICAL[value];
    }
    return 'FREE';
}

export function isPaidPlan(input: unknown): boolean {
    const plan = normalizePlanType(input);
    return plan !== 'FREE';
}

export function getPlanDurationDays(plan: AdminPlanType): number | null {
    if (plan === 'MONTHLY') return 30;
    if (plan === 'YEARLY') return 365;
    if (plan === 'LIFETIME') return null;
    return null;
}

export function adminGrant(planType: AdminPlanType, now: Date) {
    const days = getPlanDurationDays(planType);
    const endDate = days === null ? null : new Date(now.getTime() + days * 86400000);
    return {
        plan: planType, planStatus: 'ACTIVE', subscriptionEndDate: endDate, trialEndDate: null,
        subscription: { planType, status: 'ACTIVE', startDate: now, endDate },
    };
}

/** Prices and copy used until an admin saves a plan. */
export const PLAN_DEFAULTS = [
    { id: 'FREE', name: 'FREE', price: 0, interval: 'free', isActive: true, description: 'Free starter plan', features: ['Basic ledger', 'Supports 1,000+ customers'] },
    { id: 'MONTHLY', name: 'MONTHLY', price: 149, interval: 'month', isActive: true, description: 'Monthly subscription', features: ['Unlimited customers', 'Collection follow-ups'] },
    { id: 'YEARLY', name: 'YEARLY', price: 1499, interval: 'year', isActive: true, description: 'Yearly subscription', features: ['Everything in monthly', 'Balance ageing'] },
    { id: 'LIFETIME', name: 'LIFETIME', price: 7999, interval: 'lifetime', isActive: true, description: 'One-time lifetime access', features: ['All features forever'] },
];
