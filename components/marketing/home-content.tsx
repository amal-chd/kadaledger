import Image from 'next/image';
import Link from 'next/link';
import {
    ArrowUpRight, BellRing, Boxes, CheckCheck, History, Lock, ReceiptText, ShieldCheck, Smartphone, Sparkles, Users,
} from 'lucide-react';
import {
    Button, CheckList, ClosingCta, Container, DarkBand, Eyebrow, FaqList, FeatureCard, JsonLd, Screenshot,
    Section, SectionHeader, ShowcaseRow, Steps, cx,
} from './ui';
import { FREE_FEATURES, PRO_FEATURES } from '@/lib/payments/plan-copy';
import { FREE_LIMITS } from '@/lib/payments/free-limits';

const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.thekadaledger.app';

const steps = [
    { title: 'Add customers and items', body: 'Type a name and phone, or pick from your contacts. Add the items you sell with their price and opening stock.' },
    { title: 'Record credit or bill', body: 'Write down credit in two taps, or issue a GST invoice from your item list. Balance and stock update together.' },
    { title: 'Remind and get paid', body: 'Send a WhatsApp reminder with the balance and a UPI link. Payments land in the khata when you record them.' },
];

const faqs: [string, string][] = [
    ['Can I start free?', `Yes, and no card is needed. The khata, reminders and PDF statements have no limits. Free also includes ${FREE_LIMITS.invoicesPerMonth} invoices a month and ${FREE_LIMITS.items} items; Pro removes those limits and adds the GSTR-1 summary.`],
    ['Do my customers need the app?', 'No. They get a WhatsApp or SMS message they can read, open a PDF statement you share, and pay from the UPI app they already use.'],
    ['Do I need a GSTIN?', 'No. Without one you issue plain invoices. Add your GSTIN in Settings and every new invoice becomes a tax invoice with CGST and SGST or IGST.'],
    ['Can I use the same account on Android and web?', 'Yes. Sign in with the same phone number on both. An internet connection is needed to sync your records.'],
    ['What happens if I make a mistake?', 'Undo the entry or cancel the invoice. The correction stays next to the original in your history, so the numbers always add up.'],
    ['Can I take my data with me?', 'Yes. Share a PDF statement for any customer, and download a backup of your records from the web dashboard.'],
];

const trust = ['Free to start', 'No card needed', 'Android and web', 'Made in Kerala'];

export default function HomeContent() {
    return (
        <>
            <JsonLd data={{
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: faqs.map(([question, answer]) => ({
                    '@type': 'Question', name: question, acceptedAnswer: { '@type': 'Answer', text: answer },
                })),
            }} />

            {/* Hero */}
            <section data-hero className="relative isolate overflow-hidden bg-[#fff7f0]">
                <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_100%_18%,#ffdbb7_0%,transparent_52%),radial-gradient(ellipse_at_20%_100%,#f7d1bf_0%,transparent_40%)]" />
                <div aria-hidden="true" className="absolute inset-x-0 bottom-0 -z-10 h-24 bg-gradient-to-b from-transparent to-white" />
                <Container className="grid items-center gap-12 pb-16 pt-10 sm:pb-24 sm:pt-14 lg:grid-cols-[0.9fr_1.1fr] lg:gap-14 lg:pb-28 lg:pt-20">
                    <div>
                        <Eyebrow>Digital khata for shops and small businesses</Eyebrow>
                        <h1 className="mt-6 font-display text-[clamp(2.9rem,6.2vw,5.6rem)] font-bold leading-[0.98] tracking-[-0.055em] text-ink">
                            Your khata, <span className="text-brand-strong">billing and stock.</span>
                        </h1>
                        <p className="mt-6 max-w-lg text-pretty text-lg leading-8 text-slate-700">
                            Know who owes you, what you owe suppliers and what’s on the shelf. Issue GST invoices and send payment reminders from the same account.
                        </p>
                        <div className="mt-9 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
                            <Button href="/register" size="lg" arrow>Start free on web</Button>
                            <a href={PLAY_URL} className="group inline-flex h-14 items-center justify-center gap-2.5 whitespace-nowrap rounded-full bg-white/80 px-6 text-base font-semibold text-ink ring-1 ring-inset ring-ink/15 transition hover:bg-white hover:ring-ink/30">
                                <Smartphone className="h-5 w-5" aria-hidden="true" /> Get the Android app
                            </a>
                        </div>
                        <ul className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-sm font-medium text-slate-600">
                            {trust.map((t) => (
                                <li key={t} className="flex items-center gap-1.5"><CheckCheck className="h-4 w-4 text-brand" aria-hidden="true" />{t}</li>
                            ))}
                        </ul>
                    </div>

                    <div className="relative min-w-0 pb-6 lg:pb-0">
                        <div className="relative isolate rounded-[2rem] bg-ink p-3 pb-10 shadow-2xl shadow-[#5c2410]/25 sm:p-6 sm:pb-12">
                            <div aria-hidden="true" className="absolute inset-0 -z-10 rounded-[2rem] bg-[radial-gradient(ellipse_at_80%_100%,#773723,transparent_70%)]" />
                            <Screenshot src="/screens/web-invoice.webp" alt="Kada Ledger web dashboard showing a GST tax invoice" width={2000} height={1250} url="ledger.thekada.in/dashboard/invoices" priority sizes="(min-width: 1024px) 640px, 94vw" />
                            <div className="absolute -bottom-6 right-3 w-[23%] min-w-[4.75rem] overflow-hidden rounded-[13%] border-[4px] border-[#152338] bg-[#152338] shadow-2xl sm:right-8 sm:w-[24%]">
                                <Image src="/screens/app-home.webp" alt="Kada Ledger app showing credit, collections and dues" width={660} height={1434} priority sizes="(min-width: 1024px) 160px, 23vw" />
                            </div>
                        </div>
                        {/* Two moments from a normal day, floating over the product. */}
                        <div aria-hidden="true" className="absolute -left-3 top-[18%] hidden items-center gap-3 rounded-2xl bg-white/95 py-2.5 pl-2.5 pr-4 shadow-xl shadow-ink/10 ring-1 ring-ink/5 backdrop-blur sm:flex lg:-left-10">
                            <span className="grid h-9 w-9 place-items-center rounded-full bg-emerald-600/10 text-emerald-700"><BellRing className="h-4 w-4" /></span>
                            <span className="text-sm leading-tight"><span className="block font-semibold text-ink">Reminder sent to Lakshmi</span><span className="text-slate-500">₹1,240 · with a UPI link</span></span>
                        </div>
                        <div aria-hidden="true" className="absolute -bottom-2 left-4 hidden items-center gap-3 rounded-2xl bg-white/95 py-2.5 pl-2.5 pr-4 shadow-xl shadow-ink/10 ring-1 ring-ink/5 backdrop-blur sm:flex lg:-left-6">
                            <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-soft text-brand-strong"><ReceiptText className="h-4 w-4" /></span>
                            <span className="text-sm leading-tight"><span className="block font-semibold text-ink">Invoice issued</span><span className="text-slate-500">Khata and stock updated</span></span>
                        </div>
                    </div>
                </Container>
            </section>

            {/* What it does, at a glance */}
            <Section id="how">
                <SectionHeader eyebrow="One app for the counter" title="Everything your shop writes down, in one place"
                    lead="Credit, supplier dues, invoices and stock share the same records, so a sale updates everything it touches." />
                <div className="mt-12 grid gap-4 lg:grid-cols-3">
                    <BentoCard href="/features#customers" icon={Users} title="Customer and supplier khata" className="lg:col-span-2"
                        body="See who owes you and what you owe, with due dates, overdue labels and credit limits."
                        media={<div className="relative h-56 overflow-hidden sm:h-64"><Image src="/screens/app-khata.webp" alt="Customer list with balances and due dates" width={660} height={1434} sizes="(min-width: 1024px) 260px, 60vw" className="absolute left-1/2 top-0 w-[58%] max-w-[17rem] -translate-x-1/2 rounded-t-[1.6rem] border-[6px] border-b-0 border-ink shadow-2xl shadow-ink/20" /></div>} />
                    <BentoCard href="/features#reminders" icon={BellRing} title="Reminders that get paid"
                        body="A WhatsApp message with the balance and a UPI link for the exact amount."
                        media={<div className="px-6 pb-6"><ChatBubble compact /></div>} />
                    <BentoCard href="/features#invoices" icon={ReceiptText} title="GST invoices"
                        body="HSN, CGST and SGST or IGST, worked out for you. Download GSTR-1 summaries on the web."
                        media={<div className="relative h-48 overflow-hidden"><Image src="/screens/web-gst.webp" alt="GST summary for a month" width={2000} height={1250} sizes="(min-width: 1024px) 420px, 90vw" className="absolute left-6 top-0 w-[170%] max-w-none rounded-tl-2xl border border-slate-200 shadow-xl shadow-ink/10" /></div>} />
                    <BentoCard href="/features#inventory" icon={Boxes} title="Stock that keeps itself right" className="lg:col-span-2"
                        body="Items with price, GST and unit. Billing takes stock out, and low stock is flagged before you run out."
                        media={<div className="relative h-48 overflow-hidden sm:h-56"><Image src="/screens/web-inventory.webp" alt="Inventory with stock value and low-stock items" width={2000} height={1250} sizes="(min-width: 1024px) 760px, 90vw" className="absolute left-6 top-0 w-[115%] max-w-none rounded-tl-2xl border border-slate-200 shadow-xl shadow-ink/10 sm:left-8" /></div>} />
                </div>
            </Section>

            {/* How it works */}
            <Section tone="muted">
                <SectionHeader eyebrow="Up and running in minutes" title="Three steps from notebook to app" align="center"
                    lead="No accountant, no training. If you can write in a khata, you can use Kada Ledger." />
                <Steps items={steps} className="mt-14" />
                <div className="mt-14 flex justify-center"><Button href="/register" arrow size="lg">Create your free khata</Button></div>
            </Section>

            {/* Reminders */}
            <DarkBand id="collect" className="mt-20 sm:mt-28">
                <div className="grid items-center gap-12 lg:grid-cols-[1fr_0.9fr] lg:gap-20">
                    <div>
                        <SectionHeader dark eyebrow="Collect faster" title="A polite reminder they can pay in one tap"
                            lead="Send the balance and due date on WhatsApp or SMS. The UPI link opens their payment app with the exact amount filled in." />
                        <CheckList dark className="mt-8" items={[
                            'Written for you from the customer’s balance and due date',
                            'UPI link for the exact amount, to your own UPI ID',
                            'Share a PDF statement when they ask for the details',
                            'An Overdue list on Home shows who to call first',
                        ]} />
                        <div className="mt-9"><Button href="/features#reminders" variant="light" arrow>See how reminders work</Button></div>
                    </div>
                    <div className="relative mx-auto w-full max-w-md">
                        <div aria-hidden="true" className="absolute -inset-6 -z-10 rounded-[40px] bg-gradient-to-br from-brand/30 via-transparent to-sun/10 blur-2xl" />
                        <ChatBubble />
                    </div>
                </div>
            </DarkBand>

            {/* Invoices and stock */}
            <Section>
                <ShowcaseRow eyebrow="Bill from your shelf" title="Issue a GST invoice and the khata and stock follow"
                    bullets={[
                        'Pick items from your list; price, HSN and GST fill in',
                        'Same state or another state, the tax split is right',
                        'The customer’s balance and your stock update in one step',
                        'Cancel with a reason; the number stays used and stock comes back',
                    ]}
                    link={{ href: '/features#invoices', label: 'Explore invoicing' }}
                    media={<Screenshot src="/screens/web-invoice.webp" alt="A GST tax invoice with CGST and SGST" width={2000} height={1250} url="ledger.thekada.in/dashboard/invoices/new" sizes="(min-width: 1024px) 600px, 94vw" />}>
                    Bill at the counter on your phone or at your desk on the web. Every invoice is numbered for the financial year and ready to share as a PDF.
                </ShowcaseRow>
            </Section>

            {/* Trust */}
            <Section tone="muted">
                <SectionHeader eyebrow="Records you can trust" title="Numbers that never quietly change" />
                <div className="mt-12 grid gap-4 md:grid-cols-3">
                    <FeatureCard icon={History} title="Every correction is visible">Undo an entry or cancel an invoice and the original stays in the history, marked as undone.</FeatureCard>
                    <FeatureCard icon={Lock} title="Lock the app">Use a PIN or your phone’s fingerprint or face unlock, where your phone supports it.</FeatureCard>
                    <FeatureCard icon={ShieldCheck} title="Your records, your copy">Share statements with customers and download a backup from the web dashboard any time.</FeatureCard>
                </div>
            </Section>

            {/* Plans */}
            <Section>
                <SectionHeader eyebrow="Pricing" title="Free khata. Pro when you bill every day." align="center" />
                <div className="mx-auto mt-12 grid max-w-4xl gap-4 md:grid-cols-2">
                    <div className="flex flex-col rounded-[28px] border border-slate-200/80 bg-white p-7 sm:p-8">
                        <p className="font-display text-2xl font-bold text-ink">Free</p>
                        <p className="mt-1 text-slate-600">Your khata, with no limits.</p>
                        <CheckList className="my-7 flex-1" items={FREE_FEATURES.slice(0, 3).concat(FREE_FEATURES.slice(4))} />
                        <Button href="/register" variant="secondary">Start free</Button>
                    </div>
                    <div className="relative isolate flex flex-col overflow-hidden rounded-[28px] bg-ink p-7 text-white sm:p-8">
                        <div aria-hidden="true" className="absolute -right-16 -top-16 -z-10 h-56 w-56 rounded-full bg-brand/30 blur-3xl" />
                        <p className="flex items-center gap-2 font-display text-2xl font-bold">Pro <Sparkles className="h-5 w-5 text-sun" aria-hidden="true" /></p>
                        <p className="mt-1 text-slate-300">For shops that bill every day.</p>
                        <CheckList dark className="my-7 flex-1" items={['Everything in Free', ...PRO_FEATURES.slice(0, 4)]} />
                        <Button href="/pricing" variant="accent" arrow>See Pro plans</Button>
                    </div>
                </div>
            </Section>

            {/* FAQ */}
            <Section id="faq" tone="muted">
                <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
                    <div>
                        <SectionHeader eyebrow="FAQ" title="Questions shop owners ask" />
                        <p className="mt-5 text-lg leading-8 text-slate-600">Something else? <Link href="/contact" className="font-semibold text-brand-strong underline underline-offset-4 hover:text-brand-deep">Talk to us</Link> and a real person will answer.</p>
                    </div>
                    <FaqList items={faqs} />
                </div>
            </Section>

            <ClosingCta title="Put your khata on your phone today" secondaryLabel="Explore features" secondaryHref="/features" />
        </>
    );
}

function BentoCard({ href, icon: Icon, title, body, media, className }: {
    href: string; icon: typeof Users; title: string; body: string; media: React.ReactNode; className?: string;
}) {
    return (
        <Link href={href} className={cx('group relative flex flex-col overflow-hidden rounded-[28px] border border-slate-200/80 bg-gradient-to-b from-white to-[#fff8f3] transition hover:-translate-y-0.5 hover:shadow-[0_24px_50px_-24px_rgba(11,27,51,0.3)]', className)}>
            <div className="p-6 sm:p-7">
                <div className="flex items-start justify-between gap-4">
                    <span className="grid h-11 w-11 place-items-center rounded-full bg-brand-soft text-brand-strong ring-1 ring-inset ring-brand-wash/60"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                    <ArrowUpRight className="h-5 w-5 text-slate-400 transition group-hover:-translate-y-0.5 group-hover:translate-x-0.5 group-hover:text-brand-strong" aria-hidden="true" />
                </div>
                <h3 className="mt-5 font-display text-xl font-bold tracking-tight text-ink">{title}</h3>
                <p className="mt-2 max-w-md text-[15px] leading-7 text-slate-600">{body}</p>
            </div>
            <div className="mt-auto">{media}</div>
        </Link>
    );
}

/** The reminder as the customer sees it on WhatsApp (same wording as lib/client/reminder.ts). */
function ChatBubble({ compact }: { compact?: boolean }) {
    return (
        <div role="img" aria-label="A WhatsApp reminder: outstanding balance ₹1,240.00, due on 28 Dec, with a link to pay by UPI"
            className={cx('overflow-hidden rounded-[24px] bg-[#efe7dd] shadow-xl shadow-ink/20', compact ? 'text-[13px]' : 'text-[15px]')}>
            <div className="flex items-center gap-3 bg-[#075e54] px-4 py-3 text-white">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-white/15 text-xs font-bold">AS</span>
                <span className="leading-tight"><span className="block font-semibold">Asha Stores</span>{compact ? null : <span className="text-xs text-white/70">Business account</span>}</span>
            </div>
            <div className={cx('space-y-2', compact ? 'p-3' : 'p-5')}>
                <div className={cx('max-w-[92%] rounded-2xl rounded-tl-sm bg-white text-slate-800 shadow-sm', compact ? 'px-3 py-2' : 'px-4 py-3')}>
                    <p>Hello Lakshmi, this is a friendly reminder from Asha Stores.</p>
                    <p className="mt-1">Your outstanding balance is <b>₹1,240.00</b>.{compact ? null : ' It is due on 28 Dec 2026.'}</p>
                    <p className="mt-1">Pay by UPI: <span className="font-medium text-[#027eb5] underline">upi://pay?pa=asha…</span></p>
                    {compact ? null : <p className="mt-1">Thank you!</p>}
                    <p className="mt-1 text-right text-[11px] text-slate-400">10:42 am ✓✓</p>
                </div>
                {compact ? null : (
                    <div className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-tr-sm bg-[#d9fdd3] px-4 py-3 text-slate-800 shadow-sm">
                        <p>Paid ₹1,240 just now 🙏</p>
                        <p className="mt-1 text-right text-[11px] text-slate-400">10:47 am</p>
                    </div>
                )}
            </div>
        </div>
    );
}
