import { startSetup } from '@/lib/client/setup';

type SignedIn = { access_token: string; role?: string; created?: boolean; vendor?: { id: string } };

/**
 * Keeps the session and says where to go next. `search` is the query the
 * person arrived with: it may carry a plan they picked on the pricing page.
 */
export function openSession({ access_token, role, created, vendor }: SignedIn, search: string): string {
    const admin = role === 'ADMIN';
    localStorage.setItem(admin ? 'admin_token' : 'token', access_token);
    localStorage.removeItem(admin ? 'token' : 'admin_token');
    if (admin) return '/admin';
    const query = new URLSearchParams(search);
    const plan = query.get('plan');
    const withPlan = plan ? `?plan=${encodeURIComponent(plan)}` : '';
    if (created && vendor) {
        startSetup(vendor.id);
        return `/onboarding${withPlan}`;
    }
    return query.get('billing') === '1' ? `/dashboard/settings${withPlan}#billing` : '/dashboard';
}
