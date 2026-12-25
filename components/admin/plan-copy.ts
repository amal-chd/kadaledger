/** What an admin plan change does, in words for the confirm dialog. Matches adminGrant in lib/admin-plans. */
export const GRANT_COPY: Record<string, string> = {
    FREE: 'Moves them to Free now. Any trial or paid time left is ended, and Free limits apply.',
    MONTHLY: 'Gives 30 days of Pro from today, free of charge. No payment is taken.',
    YEARLY: 'Gives 365 days of Pro from today, free of charge. No payment is taken.',
    LIFETIME: 'Gives Pro with no end date, free of charge. No payment is taken.',
};

export const GRANTABLE = ['FREE', 'MONTHLY', 'YEARLY', 'LIFETIME'] as const;
