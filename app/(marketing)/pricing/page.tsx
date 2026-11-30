'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Loader2 } from 'lucide-react';
import { ArrowBubble, ClosingCta, PageHero, Section, SectionHeader, cx } from '@/components/marketing/ui';

type Plan = { id: string; name: string; price: number; interval?: string; description?: string; features?: string[] };
const PLAN_ORDER = ['FREE', 'MONTHLY', 'YEARLY', 'LIFETIME'];
const META: Record<string, { label: string; interval: string; cta: string }> = {
    FREE: { label: 'Starter', interval: 'free forever', cta: 'Start free' },
    MONTHLY: { label: 'Monthly', interval: 'per month', cta: 'Choose monthly' },
    YEARLY: { label: 'Yearly', interval: 'per year', cta: 'Choose yearly' },
    LIFETIME: { label: 'Lifetime', interval: 'one-time', cta: 'Choose lifetime' },
};

const faqs: [string, string][] = [
    ['Can I start without paying?', 'Yes. The free plan lets you record customers, suppliers and entries straight away — no card needed.'],
    ['How do I pay?', 'Paid plans are paid securely through Razorpay (UPI, cards, net banking). Your plan starts as soon as the payment is confirmed.'],
    ['What happens if my plan ends?', 'Nothing is deleted. Your customers, entries and invoices stay in your account, and you can renew any time.'],
];

/** Pricing — plans come from /api/plans so the page never drifts from what checkout charges. */
export default function PricingPage() {
    const [plans, setPlans] = useState<Plan[] | null>(null);
    const [failed, setFailed] = useState(false);

    useEffect(() => {
        fetch('/api/plans')
            .then((r) => (r.ok ? r.json() : Promise.reject()))
            .then((data: Plan[]) => setPlans(data
                .filter((p) => PLAN_ORDER.includes(String(p.id || p.name).toUpperCase()))
                .sort((a, b) => PLAN_ORDER.indexOf(String(a.id || a.name).toUpperCase()) - PLAN_ORDER.indexOf(String(b.id || b.name).toUpperCase()))))
            .catch(() => setFailed(true));
    }, []);

    const monthly = plans?.find((p) => String(p.id).toUpperCase() === 'MONTHLY');
    const yearly = plans?.find((p) => String(p.id).toUpperCase() === 'YEARLY');
    const yearlySaving = monthly && yearly && monthly.price > 0 ? Math.floor((1 - yearly.price / (monthly.price * 12)) * 100) : 0;
    const featured = 'YEARLY';

    return (
        <>
            <PageHero align="center" crumbs={[{ name: 'Home', href: '/' }, { name: 'Pricing' }]} eyebrow="Pricing"
                title={<>Simple pricing.<br /><span className="text-brand">No hidden fees.</span></>}
                lead="Start free. Upgrade when you want more — prices include everything listed, with no per-customer or per-invoice charges." />

            <Section className="-mt-10 !pt-0">
                {failed ? (
                    <p className="rounded-[28px] border border-slate-200 bg-white p-10 text-center text-slate-600">Plans couldn’t be loaded right now. <button className="font-semibold text-brand-strong underline" onClick={() => location.reload()}>Try again</button></p>
                ) : !plans ? (
                    <div className="flex justify-center py-20"><Loader2 className="animate-spin text-brand" size={32} aria-label="Loading plans" /></div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {plans.map((plan) => {
                            const key = String(plan.id || plan.name).toUpperCase();
                            const meta = META[key] ?? META.FREE;
                            const isFeatured = key === featured;
                            const badge = key === 'YEARLY' && yearlySaving > 0 ? `Save ${yearlySaving}%` : key === 'LIFETIME' ? 'Pay once' : null;
                            return (
                                <div key={plan.id} className={cx('relative flex flex-col rounded-[28px] p-7', isFeatured ? 'bg-ink text-white shadow-2xl shadow-ink/20' : 'border border-slate-200 bg-white')}>
                                    {badge ? <span className={cx('absolute right-6 top-6 rounded-full px-3 py-1 text-xs font-semibold', isFeatured ? 'bg-sun text-ink' : 'bg-brand-soft text-brand-deep')}>{badge}</span> : null}
                                    <h2 className={cx('font-display text-xl font-bold', isFeatured ? 'text-white' : 'text-ink')}>{meta.label}</h2>
                                    {plan.description ? <p className={cx('mt-1 text-sm', isFeatured ? 'text-slate-300' : 'text-slate-500')}>{plan.description}</p> : null}
                                    <p className="mt-6">
                                        <span className={cx('font-display text-5xl font-bold tracking-tight', isFeatured ? 'text-white' : 'text-ink')}>{key === 'FREE' ? '₹0' : `₹${Number(plan.price).toLocaleString('en-IN')}`}</span>
                                        <span className={cx('ml-2 text-sm', isFeatured ? 'text-slate-300' : 'text-slate-500')}>{meta.interval}</span>
                                    </p>
                                    <ul className="mt-6 flex-1 space-y-3">
                                        {(plan.features ?? []).map((f) => (
                                            <li key={f} className={cx('flex gap-3 text-[15px] leading-6', isFeatured ? 'text-slate-200' : 'text-slate-700')}>
                                                <span className={cx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full', isFeatured ? 'bg-white/10 text-sun' : 'bg-brand-soft text-brand-strong')}><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" /></span>
                                                {f}
                                            </li>
                                        ))}
                                    </ul>
                                    <Link href={`/register?plan=${key}`}
                                        className={cx('group mt-8 inline-flex h-12 items-center justify-between gap-3 rounded-full pl-6 pr-2 text-[15px] font-semibold transition-colors',
                                            isFeatured ? 'bg-sun text-ink hover:bg-[#ffc824]' : 'bg-ink text-white hover:bg-ink-soft')}>
                                        {meta.cta}
                                        <ArrowBubble className={isFeatured ? 'bg-ink text-sun' : 'bg-sun text-ink'} />
                                    </Link>
                                </div>
                            );
                        })}
                    </div>
                )}
                <p className="mt-10 text-center text-sm text-slate-500">
                    Prices in INR. Connections are encrypted (HTTPS); payments are handled by Razorpay. Need something custom? <Link href="/contact" className="font-semibold text-brand-strong underline underline-offset-4">Talk to us</Link>.
                </p>
            </Section>

            <Section tone="muted">
                <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
                    <SectionHeader eyebrow="Pricing FAQ" title="Before you choose" />
                    <div className="divide-y divide-slate-200 rounded-[28px] border border-slate-200 bg-white">
                        {faqs.map(([q, a]) => (
                            <details key={q} className="group p-6">
                                <summary className="flex cursor-pointer list-none items-center justify-between gap-6 font-display text-lg font-semibold text-ink [&::-webkit-details-marker]:hidden">
                                    {q}
                                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-slate-500 transition group-open:rotate-45 group-open:bg-ink group-open:text-sun" aria-hidden="true">+</span>
                                </summary>
                                <p className="mt-3 text-[15px] leading-7 text-slate-600">{a}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </Section>
            <ClosingCta secondaryLabel="See features" secondaryHref="/features" />
        </>
    );
}
