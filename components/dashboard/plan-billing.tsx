'use client';

import { useCallback, useEffect, useState } from 'react';
import Script from 'next/script';
import Link from 'next/link';
import { CreditCard, Loader2 } from 'lucide-react';
import { PRO_BENEFIT, PRO_COLLECTIONS_BENEFIT, inr } from '@/lib/payments/plan-copy';

type Plan = { id: string; name: string; interval: string; price: number };
type Billing = {
    access: { planType: string; endDate: string | null; source: string | null };
    storeMembership: { source: string; endDate: string; autoRenews: boolean } | null;
    webHistory: { paymentId: string; status: string; amountMinor: string; amountRefundedMinor: string; currency: string; paidAt: string }[];
};
type CheckoutResponse = { razorpay_order_id: string; razorpay_payment_id: string; razorpay_signature: string };
type Checkout = new (options: {
    key: string; order_id: string; amount: number; currency: string; name: string; description: string;
    handler: (response: CheckoutResponse) => void;
    modal: { ondismiss: () => void };
}) => { open: () => void };

const readableDate = (value: string) => new Date(value).toLocaleDateString('en-IN', { dateStyle: 'medium' });
const provider = (source: string | null) => source === 'PLAY_STORE' ? 'Google Play' : source === 'APP_STORE' ? 'Apple App Store' : source === 'WEB' ? 'Razorpay' : 'Kada Ledger';

async function request<T>(path: string, body?: unknown): Promise<T> {
    const token = localStorage.getItem('token');
    const response = await fetch(path, {
        method: body === undefined ? 'GET' : 'POST',
        cache: 'no-store',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error ?? 'Billing is temporarily unavailable.');
    return data;
}

export default function PlanBilling() {
    const [billing, setBilling] = useState<Billing>();
    const [plans, setPlans] = useState<Plan[]>([]);
    const [checkoutReady, setCheckoutReady] = useState(false);
    const [pending, setPending] = useState(false);
    const [notice, setNotice] = useState('');
    const [error, setError] = useState('');

    const refresh = useCallback(async () => {
        const [status, catalog] = await Promise.all([
            request<Billing>('/api/payments/status'),
            request<Plan[]>('/api/plans'),
        ]);
        setBilling(status);
        setPlans(catalog.filter(plan => plan.price > 0));
    }, []);

    useEffect(() => {
        refresh().catch((failure: Error) => setError(failure.message));
    }, [refresh]);

    const pay = async (plan: Plan) => {
        setPending(true);
        setError('');
        setNotice('');
        try {
            const Razorpay = (window as Window & { Razorpay?: Checkout }).Razorpay;
            if (!Razorpay) throw new Error('Checkout could not load. Refresh the page and try again.');
            const order = await request<{ id: string; amount: number; currency: string; keyId: string }>('/api/payments/create-order', { planId: plan.id });
            new Razorpay({
                key: order.keyId,
                order_id: order.id,
                amount: order.amount,
                currency: order.currency,
                name: 'Kada Ledger',
                description: `${plan.name} · prepaid access`,
                modal: { ondismiss: () => setPending(false) },
                handler: async (response) => {
                    setNotice('Confirming your payment…');
                    try {
                        const verified = await request<{ status: string }>('/api/payments/verify', response);
                        setNotice(verified.status === 'success' ? 'Payment confirmed. Your plan has been updated.' : 'This payment was refunded.');
                        await refresh();
                    } catch {
                        setNotice('Confirmation is pending. Check billing again shortly before making another payment.');
                    } finally {
                        setPending(false);
                    }
                },
            }).open();
        } catch (failure) {
            setError((failure as Error).message);
            setPending(false);
        }
    };

    const membership = billing?.storeMembership;
    const storeActive = Boolean(membership && Date.parse(membership.endDate) > Date.now());
    const access = billing?.access;
    const showCheckout = Boolean(access && access.planType !== 'LIFETIME' && !storeActive && plans.length);
    const selected = typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('plan');

    return (
        <section id="billing" className="scroll-mt-24 space-y-4">
            <div className="flex items-center gap-2"><CreditCard size={20} className="text-blue-500" />
                <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Plan and billing</h2>
            </div>
            <div className="space-y-5 rounded-[22px] border border-slate-200 bg-white p-6 dark:border-white/10 dark:bg-white/5 sm:p-8">
                {showCheckout && <Script src="https://checkout.razorpay.com/v1/checkout.js" onReady={() => setCheckoutReady(true)}
                    onError={() => setError('Razorpay checkout could not load. You can refresh to try again.')} />}
                {error && <p role="alert" className="text-sm text-red-600 dark:text-red-300">{error}</p>}
                {notice && <p role="status" className="text-sm font-medium">{notice}</p>}
                {!billing && !error && <Loader2 aria-label="Loading billing" className="animate-spin" />}
                {access && <div className="flex flex-wrap items-start justify-between gap-4">
                    <div>
                        <h3 className="text-xl font-bold">{access.planType === 'FREE' ? 'Free plan' : access.planType === 'LIFETIME' ? 'Lifetime access' : 'Kada Ledger Pro'}</h3>
                        {access.endDate && <p className="mt-1 text-sm text-slate-500 dark:text-slate-300">Access through {readableDate(access.endDate)} · {provider(access.source)}</p>}
                    </div>
                    <button type="button" className="text-sm font-semibold text-blue-700 dark:text-blue-300"
                        onClick={() => { setError(''); refresh().catch((failure: Error) => setError(failure.message)); }}>
                        Refresh billing
                    </button>
                </div>}
                {storeActive && membership && <p className="text-sm">
                    {membership.autoRenews ? 'Manage or cancel your subscription' : 'Manage your subscription'} in{' '}
                    <a className="font-semibold underline" href={membership.source === 'PLAY_STORE'
                        ? 'https://play.google.com/store/account/subscriptions?package=com.thekadaledger.app'
                        : 'https://apps.apple.com/account/subscriptions'}>{provider(membership.source)}</a>.
                </p>}
                {access?.planType === 'FREE' && <div>
                    <h4 className="font-semibold">Included with Pro</h4>
                    <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-slate-600 dark:text-slate-300">
                        <li>{PRO_COLLECTIONS_BENEFIT}</li>
                        <li>{PRO_BENEFIT}</li>
                    </ul>
                    {!showCheckout && <p className="mt-3 text-sm text-slate-600 dark:text-slate-300">Pro purchases on the web are currently unavailable.</p>}
                </div>}
                {showCheckout && <div>
                    <p className="mb-4 text-sm text-slate-500 dark:text-slate-300">Pay in INR through Razorpay. Each payment adds access for the selected period and expires automatically.</p>
                    <div className="grid gap-3 sm:grid-cols-2">
                        {plans.map(plan => <button key={plan.id} type="button" disabled={pending || !checkoutReady} onClick={() => pay(plan)}
                            className={`rounded-xl border px-4 py-3 text-left font-semibold disabled:opacity-60 ${selected === plan.id ? 'border-blue-500' : 'border-slate-300 dark:border-white/20'}`}>
                            {plan.name}<span className="block text-sm font-normal">{inr.format(plan.price)} for one {plan.interval}</span>
                        </button>)}
                    </div>
                </div>}
                {billing && <div className="border-t border-slate-200 pt-5 dark:border-white/10">
                    <h3 className="font-bold">Web payment history</h3>
                    {billing.webHistory.length === 0 ? <p className="mt-2 text-sm text-slate-500">No Razorpay payments yet.</p> : <ul className="mt-2 divide-y divide-slate-200 dark:divide-white/10">
                        {billing.webHistory.map(row => <li key={row.paymentId} className="flex flex-wrap justify-between gap-2 py-3 text-sm">
                            <div>{row.paidAt ? readableDate(row.paidAt) : 'Date unavailable'}<p className="text-slate-500">{row.paymentId}</p></div>
                            <span>{new Intl.NumberFormat('en-IN', { style: 'currency', currency: row.currency }).format(Number(row.amountMinor) / 100)} · {row.status === 'REFUNDED' ? 'Refunded' : Number(row.amountRefundedMinor) > 0 ? 'Partially refunded' : 'Paid'}</span>
                        </li>)}
                    </ul>}
                    <Link href="/contact" className="mt-3 inline-block text-sm font-semibold text-blue-700 dark:text-blue-300">Billing support</Link>
                </div>}
            </div>
        </section>
    );
}
