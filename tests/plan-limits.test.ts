import { adminGrant } from '@/lib/admin-plans';
import { newTrial } from '@/lib/payments/access';
import { EXISTING_ACCOUNTS_LIMITED_FROM, FREE_LIMITS, planLimits, proRequiredBody } from '@/lib/payments/limits';

const now = new Date('2027-01-10T12:00Z');
const joinedAfterLaunch = new Date('2027-01-01T12:00Z');

test('new Free accounts are limited once the trial ends', () => {
    const trial = newTrial(joinedAfterLaunch);
    expect(planLimits({ createdAt: joinedAfterLaunch, ...trial }, now).limited).toBe(false);
    expect(planLimits({ createdAt: joinedAfterLaunch, ...trial }, new Date('2027-01-16T12:00Z')))
        .toEqual({ limited: true, unlimitedUntil: null, invoicesPerMonth: FREE_LIMITS.invoicesPerMonth, items: FREE_LIMITS.items });
});

test('accounts from before the launch keep unlimited use for the notice period', () => {
    for (const vendor of [{ createdAt: new Date('2025-05-01T00:00Z') }, {}]) {
        const during = planLimits(vendor, now);
        expect(during.limited).toBe(false);
        expect(during.unlimitedUntil).toBe(EXISTING_ACCOUNTS_LIMITED_FROM.toISOString());
        expect(planLimits(vendor, EXISTING_ACCOUNTS_LIMITED_FROM).limited).toBe(true);
    }
});

test('Pro is never limited', () => {
    expect(planLimits({ createdAt: joinedAfterLaunch, ...adminGrant('MONTHLY', now) }, now).limited).toBe(false);
    expect(planLimits({ ...adminGrant('YEARLY', now) }, new Date('2027-06-01T00:00Z')).limited).toBe(false);
});

test('Pro-required responses carry a code clients can recognise', () => {
    expect(proRequiredBody('invoices')).toMatchObject({ code: 'PRO_REQUIRED', feature: 'invoices' });
    expect(proRequiredBody('invoices').error).toContain(String(FREE_LIMITS.invoicesPerMonth));
});
