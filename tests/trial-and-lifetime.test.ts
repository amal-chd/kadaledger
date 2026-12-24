import { billingAccess, newTrial } from '@/lib/payments/access';
import { adminGrant } from '@/lib/admin-plans';
import { playLifetime } from '@/lib/payments/google-play';

const now = new Date('2026-12-01T12:00Z');
const trial = newTrial(now);

test('only new accounts receive exactly fourteen days, then fall back to Free', () => {
    expect(billingAccess({ trialStartDate: now }, now).planType).toBe('FREE');
    expect(billingAccess(trial, now).planType).toBe('TRIAL');
    expect(billingAccess(trial, new Date('2026-12-15T11:59:59.999Z')).planType).toBe('TRIAL');
    expect(billingAccess(trial, new Date('2026-12-15T12:00Z')).planType).toBe('FREE');
    expect(billingAccess({ ...trial, ...adminGrant('MONTHLY', now) }, now).planType).toBe('MONTHLY');
    expect(billingAccess(adminGrant('YEARLY', now), now).planType).toBe('YEARLY');
    expect(billingAccess(adminGrant('FREE', now), now).planType).toBe('FREE');
});

test('lifetime is verified, non-renewing, restorable and revocable', () => {
    const product = { purchaseState: 0, consumptionState: 0, acknowledgementState: 0 };
    const receipt = playLifetime(product, 'test', +now, false)!;
    expect(receipt.shouldAcknowledge).toBe(true);
    expect(receipt.purchase.autoRenews).toBe(false);
    expect(billingAccess({ ...trial, storeBilling: receipt.purchase }, now).planType).toBe('LIFETIME');
    expect(playLifetime({ ...product, purchaseState: 1 }, 'test', +now, false)?.purchase.status).toBe('EXPIRED');
    expect(playLifetime({ ...product, purchaseState: 2 }, 'test', +now, false)).toBeNull();
    expect(() => playLifetime({ ...product, purchaseType: 0 }, 'test', +now, false)).toThrow();
    expect(() => playLifetime({ ...product, productId: 'wrong' }, 'test', +now, false)).toThrow();
});
