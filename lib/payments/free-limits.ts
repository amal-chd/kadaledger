/** Free plan allowances. No server imports here: the pricing page and Settings read these too. */
export const FREE_LIMITS = { invoicesPerMonth: 20, items: 50 } as const;

/** Accounts created before the limits launched keep unlimited use until this moment (90 days' notice). */
export const LIMITS_LAUNCHED_AT = new Date('2026-12-24T00:00:00+05:30');
export const EXISTING_ACCOUNTS_LIMITED_FROM = new Date('2027-03-24T00:00:00+05:30');
