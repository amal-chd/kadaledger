import { FREE_LIMITS } from '@/lib/payments/free-limits';

/** Plan wording shared by the pricing page, the home page and Settings. Lists only what works today. */
export const PRO_BENEFIT = 'Compare credit and collections with the previous period';
export const PRO_COLLECTIONS_BENEFIT = 'Schedule customer follow-ups and track overdue balances by age';

export const FREE_FEATURES = [
    'Unlimited customers, suppliers and entries',
    'Due dates, overdue list and credit limits',
    'WhatsApp and SMS reminders with UPI links',
    'PDF statements and reports',
    `${FREE_LIMITS.invoicesPerMonth} invoices a month, GST or plain`,
    `Up to ${FREE_LIMITS.items} items with stock`,
];

export const PRO_FEATURES = [
    'Unlimited invoices',
    'Unlimited items',
    'GSTR-1 summary with CSV downloads',
    'Bill photos on entries',
    PRO_COLLECTIONS_BENEFIT,
    PRO_BENEFIT,
];

export const inr = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 });
