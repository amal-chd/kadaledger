'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { Check, Minus, Sparkles } from 'lucide-react';
import { Button, CheckList, ClosingCta, FaqList, PageHero, Section, SectionHeader, cx } from '@/components/marketing/ui';
import { FREE_FEATURES, PRO_BENEFIT, PRO_COLLECTIONS_BENEFIT, PRO_FEATURES, inr } from '@/lib/payments/plan-copy';
import { FREE_LIMITS } from '@/lib/payments/free-limits';
import { TRIAL_DAYS } from '@/lib/payments/access';

type Plan = { id: string; name: string; price: number; interval: string };
const free: Plan = { id: 'FREE', name: 'Free', price: 0, interval: 'free' };
const core = FREE_FEATURES;
const pro = ['Everything in Free', ...PRO_FEATURES];

/** What each plan includes, row by row. */
const compare: [string, string | boolean, string | boolean][] = [
    ['Customers, suppliers and entries', 'Unlimited', 'Unlimited'],
    ['Due dates, overdue list and credit limits', true, true],
    ['WhatsApp and SMS reminders with UPI links', true, true],
    ['PDF statements and reports', true, true],
    ['Invoices, GST or plain', `${FREE_LIMITS.invoicesPerMonth} a month`, 'Unlimited'],
    ['Items with stock and low-stock alerts', `Up to ${FREE_LIMITS.items}`, 'Unlimited'],
    ['Android app and web dashboard', true, true],
    ['GSTR-1 summary with CSV downloads', false, true],
    ['Bill photos on entries', false, true],
    [PRO_COLLECTIONS_BENEFIT, false, true],
    [PRO_BENEFIT, false, true],
];

const faqs: [string, string][] = [
    ['Is the free plan really free?', `Yes, with no card to enter. The khata, reminders and statements have no limits. Free also includes ${FREE_LIMITS.invoicesPerMonth} invoices a month and ${FREE_LIMITS.items} items; Pro removes those limits.`],
    ['What happens when I reach a limit?', 'Your records stay as they are and you can keep using the khata. New invoices or items wait until next month, or until you upgrade. Archiving items you no longer sell also frees up room.'],
    ['Is there a trial?', `New accounts get ${TRIAL_DAYS} days of Pro, then move to Free. Nothing is charged automatically.`],
    ['How does paying on the web work?', 'Web plans are prepaid in INR through Razorpay. They run until the end of the period and do not renew on their own.'],
    ['I bought Pro in the app. Do I pay again on the web?', 'No. One account works on Android and the web. App purchases are billed and managed through the app store.'],
    ['What happens when Pro ends?', 'You go back to the free plan. Your records stay exactly as they are.'],
];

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

    const yearly = plans.find((p) => p.interval === 'year');
    const monthly = plans.find((p) => p.interval === 'month');
    // Yearly against twelve months, when both are on sale.
    const saving = yearly && monthly && monthly.price * 12 > yearly.price
        ? Math.round((1 - yearly.price / (monthly.price * 12)) * 100) : 0;

    return (
        <>
            <PageHero align="center" crumbs={[{ name: 'Home', href: '/' }, { name: 'Pricing' }]} eyebrow="Pricing"
                title={<>Start with a <span className="text-brand">free khata.</span></>}
                lead="Your khata is free, with no limits. Pro is for shops that bill a lot: unlimited invoices and items, GSTR-1 and bill photos." />

            <Section className="-mt-10 !pt-0">
                {message && <p className="mb-6 text-center text-sm text-slate-600" role="status">{message}</p>}
                <div className="mx-auto grid max-w-5xl items-stretch gap-5 md:grid-cols-[repeat(auto-fit,minmax(16rem,1fr))]">
                    {plans.map(plan => {
                        const isFree = plan.price === 0;
                        const best = plan === yearly && saving > 0;
                        const href = isFree ? (signedIn ? '/dashboard' : '/register')
                            : signedIn ? `/dashboard/settings?plan=${encodeURIComponent(plan.id)}#billing` : `/register?plan=${encodeURIComponent(plan.id)}`;
                        return (
                            <PlanCard key={plan.id} dark={!isFree} badge={best ? `Save ${saving}%` : undefined}
                                name={plan.name} tagline={isFree ? 'Run your khata, and bill a little' : 'For shops that bill every day'}
                                price={<><span className="font-display text-5xl font-bold tracking-tight">{inr.format(plan.price)}</span>
                                    <span className={cx('ml-2 text-sm', isFree ? 'text-slate-500' : 'text-slate-300')}>{isFree ? 'forever' : `per ${plan.interval}`}</span></>}
                                items={isFree ? core : pro}
                                action={<>
                                    <Button href={href} variant={isFree ? 'secondary' : 'accent'} arrow={!isFree} className="w-full">
                                        {isFree ? (signedIn ? 'Open dashboard' : 'Create free account') : 'Continue to billing'}
                                    </Button>
                                    {!isFree && !signedIn && <Link href={`/login?billing=1&plan=${encodeURIComponent(plan.id)}`} className="mt-3 block text-center text-sm font-semibold text-sun hover:underline">Already have an account? Sign in</Link>}
                                </>} />
                        );
                    })}
                    {showProPreview && (
                        <PlanCard dark name="Kada Ledger Pro" tagline="For shops that bill every day"
                            price={<span className="font-display text-2xl font-bold">Buy in the Android app</span>} items={pro}
                            action={<>
                                <Button href="https://play.google.com/store/apps/details?id=com.thekadaledger.app" variant="accent" arrow className="w-full">Get Pro on Android</Button>
                                <p className="mt-3 text-center text-sm text-slate-300">Pro works on the web too once you’ve bought it. Buying on the web is coming soon.</p>
                            </>} />
                    )}
                </div>
                <p className="mx-auto mt-8 max-w-xl text-center text-sm text-slate-500">
                    Prices in INR. Web plans are prepaid through Razorpay and end with the period. App purchases are billed by the app store.
                </p>
            </Section>

            <Section tone="muted">
                <SectionHeader eyebrow="Compare plans" title="What’s in each plan" align="center" />
                <div className="mx-auto mt-12 max-w-4xl overflow-hidden rounded-[28px] border border-slate-200/80 bg-white">
                    <table className="w-full text-left text-[15px]">
                        <caption className="sr-only">Features in the Free and Pro plans</caption>
                        <thead>
                            <tr className="border-b border-slate-200/80 bg-slate-50/70">
                                <th scope="col" className="px-5 py-4 font-semibold text-slate-500 sm:px-7">Feature</th>
                                <th scope="col" className="w-24 px-2 py-4 text-center font-display font-bold text-ink sm:w-32">Free</th>
                                <th scope="col" className="w-24 px-2 py-4 text-center font-display font-bold text-ink sm:w-32"><span className="inline-flex items-center gap-1">Pro <Sparkles className="h-4 w-4 text-brand" aria-hidden="true" /></span></th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {compare.map(([label, inFree, inPro]) => (
                                <tr key={label}>
                                    <th scope="row" className="px-5 py-4 font-normal text-slate-700 sm:px-7">{label}</th>
                                    <td className="px-2 py-4 text-center"><Cell value={inFree} /></td>
                                    <td className="px-2 py-4 text-center"><Cell value={inPro} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Section>

            <Section>
                <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
                    <div>
                        <SectionHeader eyebrow="Billing" title="Questions about plans" />
                        <p className="mt-5 text-lg leading-8 text-slate-600">Still unsure? <Link href="/contact" className="font-semibold text-brand-strong underline underline-offset-4">Ask us</Link> and we’ll help you pick.</p>
                    </div>
                    <FaqList items={faqs} />
                </div>
            </Section>

            <ClosingCta title="Start free, upgrade when it pays for itself" secondaryLabel="See all features" secondaryHref="/features" />
        </>
    );
}

function PlanCard({ name, tagline, price, items, action, dark, badge }: {
    name: string; tagline: string; price: React.ReactNode; items: string[]; action: React.ReactNode; dark?: boolean; badge?: string;
}) {
    return (
        <article className={cx('relative isolate flex flex-col overflow-hidden rounded-[32px] p-7 sm:p-8',
            dark ? 'bg-ink text-white shadow-2xl shadow-ink/25' : 'border border-slate-200/80 bg-white text-ink')}>
            {dark && <div aria-hidden="true" className="absolute -right-20 -top-20 -z-10 h-64 w-64 rounded-full bg-brand/30 blur-3xl" />}
            <div className="flex items-center justify-between gap-3">
                <h2 className={cx('flex items-center gap-2 font-display text-2xl font-bold', dark ? 'text-white' : 'text-ink')}>{name}{dark && <Sparkles className="h-5 w-5 text-sun" aria-hidden="true" />}</h2>
                {badge && <span className="rounded-full bg-sun px-3 py-1 text-xs font-bold text-ink">{badge}</span>}
            </div>
            <p className={cx('mt-1', dark ? 'text-slate-300' : 'text-slate-600')}>{tagline}</p>
            <p className="mt-6">{price}</p>
            <CheckList dark={dark} items={items} className="my-8 flex-1" />
            <div>{action}</div>
        </article>
    );
}

function Cell({ value }: { value: string | boolean }) {
    return typeof value === 'string' ? <span className="text-sm font-semibold text-ink">{value}</span> : <Mark on={value} />;
}

function Mark({ on }: { on: boolean }) {
    return on
        ? <span className="inline-grid h-7 w-7 place-items-center rounded-full bg-brand-soft text-brand-strong"><Check className="h-4 w-4" strokeWidth={3} aria-label="Included" /></span>
        : <span className="inline-grid h-7 w-7 place-items-center rounded-full text-slate-300"><Minus className="h-4 w-4" aria-label="Not included" /></span>;
}
