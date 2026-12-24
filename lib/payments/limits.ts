import { NextResponse } from 'next/server';
import { billingAccess, billingDate } from '@/lib/payments/access';
import { EXISTING_ACCOUNTS_LIMITED_FROM, FREE_LIMITS, LIMITS_LAUNCHED_AT } from '@/lib/payments/free-limits';

export { EXISTING_ACCOUNTS_LIMITED_FROM, FREE_LIMITS, LIMITS_LAUNCHED_AT };

/**
 * What the Free plan allows. Pro (and the trial) has no limits.
 *
 * Free keeps the khata whole: customers, suppliers, entries, reminders and
 * statements are never limited. Billing is what Pro sells: invoices past a
 * monthly allowance, items past a catalogue size, the GSTR-1 summary and bill
 * attachments.
 */
export type ProFeature = 'invoices' | 'items' | 'gstr1' | 'attachments' | 'comparison' | 'followUps';

type Vendor = Parameters<typeof billingAccess>[0] & { createdAt?: unknown };

export type PlanLimits = {
    /** True when the Free limits apply to this account right now. */
    limited: boolean;
    /** Set while an existing Free account is in its notice period. */
    unlimitedUntil: string | null;
    invoicesPerMonth: number;
    items: number;
};

export function isPro(vendor: Vendor, now = new Date()) {
    return billingAccess(vendor, now).planType !== 'FREE';
}

export function planLimits(vendor: Vendor, now = new Date()): PlanLimits {
    const base = { invoicesPerMonth: FREE_LIMITS.invoicesPerMonth, items: FREE_LIMITS.items };
    if (isPro(vendor, now)) return { limited: false, unlimitedUntil: null, ...base };
    // Accounts with no sign-up date predate it, so they get the notice period too.
    const joined = billingDate(vendor.createdAt);
    const existing = !joined || joined < LIMITS_LAUNCHED_AT;
    if (existing && now < EXISTING_ACCOUNTS_LIMITED_FROM) {
        return { limited: false, unlimitedUntil: EXISTING_ACCOUNTS_LIMITED_FROM.toISOString(), ...base };
    }
    return { limited: true, unlimitedUntil: null, ...base };
}

/** Counter document that tracks invoices issued in a business month (`YYYY-MM`). */
export const invoiceUsageDoc = (month: string) => `usage-invoices-${month}`;

const messages: Record<ProFeature, string> = {
    invoices: `The Free plan includes ${FREE_LIMITS.invoicesPerMonth} invoices a month. Upgrade to Kada Ledger Pro for unlimited invoices.`,
    items: `The Free plan includes ${FREE_LIMITS.items} items. Upgrade to Kada Ledger Pro for unlimited items, or archive items you no longer sell.`,
    gstr1: 'The GSTR-1 summary is part of Kada Ledger Pro.',
    attachments: 'Attaching bill photos is part of Kada Ledger Pro.',
    comparison: 'Previous-period comparison requires Kada Ledger Pro',
    followUps: 'Editing collection follow-ups requires Kada Ledger Pro',
};

export const proRequiredBody = (feature: ProFeature) => ({ error: messages[feature], code: 'PRO_REQUIRED', feature });

/** 403 that clients recognise by `code` and answer with an upgrade prompt. */
export const proRequired = (feature: ProFeature) => NextResponse.json(proRequiredBody(feature), { status: 403 });
