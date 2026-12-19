'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check } from 'lucide-react';
import { Button, PageHero, Section } from '@/components/marketing/ui';
import { PRO_BENEFIT, PRO_COLLECTIONS_BENEFIT, inr } from '@/lib/payments/plan-copy';

type Plan = { id: string; name: string; price: number; interval: string };
const free: Plan = { id: 'FREE', name: 'Free', price: 0, interval: 'free' };
const core = ['Khata for 1,000+ customers and your suppliers', 'Outstanding and overdue balances', 'GST invoices and inventory', 'WhatsApp reminders with UPI links', 'PDF statements and ledger reports'];
const pro = ['Everything in Free', PRO_COLLECTIONS_BENEFIT, PRO_BENEFIT];

export default function PricingPage() {
    const [plans, setPlans] = useState<Plan[]>([free]);
    const [message, setMessage] = useState('Loading paid plans…');
    const [signedIn, setSignedIn] = useState(false);
    const showProPreview = plans.length === 1 && !message;

    useEffect(() => {
        setSignedIn(Boolean(localStorage.getItem('token')));
        fetch('/api/plans', { cache: 'no-store' })
            .then(res => res.ok ? res.json() : Promise.reject())
            .then((data: Plan[]) => { setPlans(data); setMessage(''); })
            .catch(() => setMessage('Paid plans could not be loaded. Refresh this page to try again.'));
    }, []);

    return (
        <>
            <PageHero align="center" crumbs={[{ name: 'Home', href: '/' }, { name: 'Pricing' }]}
                title={<>Start with a <span className="text-brand">free khata.</span></>}
                lead="Record credit, track stock and issue invoices with one account on Android and the web." />
            <Section className="-mt-8 !pt-0">
                {message && <p className="mb-5 text-center text-sm text-slate-600" role="status">{message}</p>}
                <div className="mx-auto flex max-w-5xl flex-wrap justify-center gap-4">
                    {plans.map(plan => {
                        const isFree = plan.price === 0;
                        const href = isFree ? (signedIn ? '/dashboard' : '/register')
                            : signedIn ? `/dashboard/settings?plan=${encodeURIComponent(plan.id)}#billing` : `/register?plan=${encodeURIComponent(plan.id)}`;
                        return <article key={plan.id} className="flex w-full max-w-sm flex-1 basis-64 flex-col rounded-3xl border border-slate-200 bg-white p-7">
                            <h2 className="font-display text-2xl font-bold text-ink">{plan.name}</h2>
                            <p className="mt-4 text-ink"><span className="font-display text-4xl font-bold">{inr.format(plan.price)}</span>
                                <span className="ml-2 text-sm text-slate-600">{isFree ? 'to get started' : `for one ${plan.interval}`}</span>
                            </p>
                            <ul className="my-7 flex-1 space-y-3">
                                {(isFree ? core : pro).map(item =>
                                    <li key={item} className="flex items-start gap-2 text-base"><Check className="mt-1 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />{item}</li>)}
                            </ul>
                            <Button href={href}>{isFree ? (signedIn ? 'Open dashboard' : 'Create free account') : 'Continue to billing'}</Button>
                            {!isFree && !signedIn && <Link href={`/login?billing=1&plan=${encodeURIComponent(plan.id)}`} className="mt-3 text-sm font-semibold text-brand-strong">Already have an account? Sign in</Link>}
                        </article>;
                    })}
                    {showProPreview && <article className="flex w-full max-w-sm flex-1 basis-64 flex-col rounded-3xl border border-slate-200 bg-white p-7">
                        <h2 className="font-display text-2xl font-bold text-ink">Kada Ledger Pro</h2>
                        <p className="mt-4 text-base font-semibold text-ink">Stay on top of payments due</p>
                        <ul className="my-7 flex-1 space-y-3">{pro.map(item =>
                            <li key={item} className="flex items-start gap-2 text-base"><Check className="mt-1 h-4 w-4 shrink-0 text-brand" aria-hidden="true" />{item}</li>)}</ul>
                        <p className="text-sm text-slate-600">Pro purchases on the web are currently unavailable.</p>
                    </article>}
                </div>
                {plans.length > 1 && <p className="mx-auto mt-7 max-w-xl text-center text-sm text-slate-600">
                    Web plans are prepaid in INR through Razorpay and expire at the end of the period. App purchases are billed and managed through the app store.
                </p>}
            </Section>
        </>
    );
}
