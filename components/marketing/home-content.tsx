import Image from 'next/image';
import Link from 'next/link';
import { Boxes, History, MessageCircle, ReceiptText, ShieldCheck, Smartphone, Users } from 'lucide-react';
import { Button, Container, DarkBand, FeatureCard, JsonLd, Screenshot, Section, SectionHeader } from './ui';

const PLAY_URL = 'https://play.google.com/store/apps/details?id=com.thekadaledger.app';

const workflows = [
    { icon: Users, title: 'Customer and supplier khata', detail: 'See who owes you and what you owe. Record credit, payments and due dates separately for each customer or supplier.', href: '/features#customers' },
    { icon: ReceiptText, title: 'GST invoicing', detail: 'Issue invoices with HSN and the applicable GST split. Download B2B, B2C and HSN summaries from the web dashboard.', href: '/features#invoices' },
    { icon: Boxes, title: 'Stock and items', detail: 'Check stock on hand, spot items running low and trace every movement. Issuing an invoice updates tracked stock.', href: '/features#inventory' },
    { icon: MessageCircle, title: 'Reminders and statements', detail: 'Share a PDF statement or send a WhatsApp reminder with the balance and an optional UPI payment link.', href: '/features#reminders' },
];

const faqs = [
    ['Can I start free?', 'Yes. The free plan includes your customer and supplier khata, GST invoices, inventory, reminders and PDF statements.'],
    ['Do customers need a Kada Ledger account?', 'Customers can read a shared PDF statement, receive a WhatsApp reminder or pay using their own UPI app.'],
    ['Can I use the same account on Android and web?', 'Yes. Sign in with the same phone number on both. An internet connection is required to sync your records.'],
    ['What happens if I make a mistake?', 'Reverse the entry or cancel the issued invoice. The correction stays tied to the original record in your history.'],
];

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
            <section data-hero className="relative isolate overflow-hidden bg-[#fff7f0]">
                <div aria-hidden="true" className="absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_100%_18%,#ffdbb7_0%,transparent_52%),radial-gradient(ellipse_at_28%_95%,#f7d1bf_0%,transparent_38%)]" />
                <Container className="grid items-center gap-10 pb-14 pt-12 sm:pb-20 sm:pt-16 lg:grid-cols-[0.85fr_1.15fr] lg:gap-14 lg:pb-28 lg:pt-24">
                    <div>
                        <p className="mb-5 text-sm font-semibold text-brand-deep">Digital khata for shops and small businesses</p>
                        <h1 className="font-display text-[clamp(3.15rem,6.5vw,6.1rem)] font-bold leading-[0.99] tracking-[-0.058em] text-ink">
                            Your khata, <span className="text-brand-strong">billing and stock.</span>
                        </h1>
                        <p className="mt-6 max-w-lg text-pretty text-lg leading-8 text-slate-700">
                            Track what customers owe, what you owe suppliers and what’s on the shelf. Issue GST invoices and send payment reminders from the same account.
                        </p>
                        <div className="mt-8 flex flex-wrap gap-3">
                            <Button href="/register" variant="primary">Start free on web</Button>
                            <a href={PLAY_URL} className="inline-flex min-h-12 items-center gap-2 rounded-full border border-ink/20 bg-white/70 px-5 font-semibold text-ink transition hover:bg-white">
                                <Smartphone size={18} aria-hidden="true" /> Get the Android app
                            </a>
                        </div>
                        <p className="mt-5 text-sm text-slate-600">One account on Android and web. No card required to start.</p>
                    </div>
                    <div className="relative isolate min-w-0 rounded-[2rem] bg-ink p-4 pb-12 shadow-2xl shadow-[#5c2410]/20 sm:p-7 sm:pb-12">
                        <div aria-hidden="true" className="absolute inset-0 -z-10 rounded-[2rem] bg-[radial-gradient(ellipse_at_75%_92%,#773723,transparent_72%)]" />
                        <Screenshot src="/screens/web-invoice.webp" alt="Kada Ledger web dashboard showing a GST tax invoice" width={2000} height={1250} url="ledger.thekada.in/dashboard/invoices" priority sizes="(min-width: 1024px) 615px, 94vw" />
                        <div className="absolute -bottom-6 right-4 w-[22%] min-w-[4.5rem] overflow-hidden rounded-[13%] border-[4px] border-[#152338] bg-[#152338] shadow-xl sm:right-8 sm:w-[24%]">
                            <Image src="/screens/app-home.webp" alt="Kada Ledger app showing credit, collections and dues" width={660} height={1434} priority sizes="(min-width: 1024px) 150px, 22vw" />
                        </div>
                        <p className="absolute bottom-4 left-5 text-xs font-medium text-amber-100 sm:left-8 sm:text-sm">Kada Ledger on web and mobile</p>
                    </div>
                </Container>
            </section>

            <Section id="how">
                <SectionHeader title="From credit at the counter to closing the books" lead="Track dues, bill from your item list and follow up with customers when payments are due." />
                <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                    {workflows.map(({ icon: Icon, title, detail, href }) => (
                        <Link key={title} href={href} className="rounded-[28px] border border-slate-200 bg-white p-6 transition hover:border-brand/40 hover:bg-[#fff9f5]">
                            <span className="inline-grid h-11 w-11 place-items-center rounded-2xl bg-brand-soft text-brand-strong"><Icon size={21} aria-hidden="true" /></span>
                            <h3 className="mt-5 font-display text-xl font-bold text-ink">{title}</h3>
                            <p className="mt-2 leading-7 text-slate-600">{detail}</p>
                        </Link>
                    ))}
                </div>
            </Section>

            <DarkBand>
                <div className="grid items-center gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
                    <div>
                        <SectionHeader dark title="See what’s in stock before you bill" lead="Choose items from your catalogue, apply GST and issue the invoice. The customer balance and stock update together." />
                        <div className="mt-7"><Button href="/features#inventory" variant="light">Explore inventory</Button></div>
                    </div>
                    <Screenshot src="/screens/web-inventory.webp" alt="Kada Ledger inventory showing stock value and low-stock alerts" width={2000} height={1250} url="ledger.thekada.in/dashboard/inventory" sizes="(min-width: 1024px) 650px, 94vw" />
                </div>
            </DarkBand>

            <Section>
                <SectionHeader title="Keep a history you can check" />
                <div className="mt-9 grid gap-4 sm:grid-cols-3">
                    <FeatureCard icon={History} title="Trace corrections">Reversed entries and cancelled invoices stay in your records with their history.</FeatureCard>
                    <FeatureCard icon={ShieldCheck} title="Protect access">Use a PIN or your device’s biometrics to lock the app where supported.</FeatureCard>
                    <FeatureCard icon={ReceiptText} title="Take your records with you">Share a customer statement or download a backup from the web dashboard.</FeatureCard>
                </div>
            </Section>

            <Section id="faq" tone="muted">
                <div className="grid gap-10 lg:grid-cols-[0.75fr_1.25fr]">
                    <SectionHeader title="Frequently asked questions" lead={<Link href="/contact" className="font-semibold text-brand-strong underline underline-offset-4">Contact support</Link>} />
                    <div className="divide-y divide-slate-200 rounded-[28px] border border-slate-200 bg-white">
                        {faqs.map(([question, answer]) => (
                            <details key={question} className="group px-6 py-5">
                                <summary className="cursor-pointer font-display text-lg font-semibold text-ink">{question}</summary>
                                <p className="mt-3 leading-7 text-slate-600">{answer}</p>
                            </details>
                        ))}
                    </div>
                </div>
            </Section>
            <Section tone="brand" tight>
                <div className="flex flex-wrap items-center justify-between gap-6">
                    <SectionHeader title="Set up your first khata today" />
                    <Button href="/register">Create free account</Button>
                </div>
            </Section>
        </>
    );
}
