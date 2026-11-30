import Link from 'next/link';
import {
    BarChart3, BellRing, Boxes, Camera, Check, FileText, History, Lock, MessageCircle,
    ReceiptText, ShieldCheck, Truck, Users, X,
} from 'lucide-react';
import {
    BrandBlobs, Button, Card, ClosingCta, Container, CtaPair, DarkBand, Eyebrow, FeatureCard, IconTile,
    JsonLd, MediaPanel, Screenshot, Section, SectionHeader, ShowcaseRow, Stat,
} from './ui';

const features = [
    { icon: Users, title: 'Customer khata', body: 'Every customer’s balance at a glance. Record credit given and payments received in seconds.' },
    { icon: Truck, title: 'Supplier khata', body: 'What you owe wholesalers — purchases on credit and the payments you make, with due dates.' },
    { icon: ReceiptText, title: 'GST invoices', body: 'Tax invoices with HSN, CGST + SGST or IGST by place of supply, numbered for each financial year.' },
    { icon: Boxes, title: 'Inventory', body: 'Stock on hand, low-stock alerts and a movement history. Invoices reduce stock automatically.' },
    { icon: BellRing, title: 'Reminders with UPI', body: 'A polite WhatsApp message with the balance and a UPI link for the exact amount.' },
    { icon: FileText, title: 'PDF statements', body: 'Opening, running and closing balance — shared in one tap, accepted by any accountant.' },
    { icon: Camera, title: 'Bill photos', body: 'Attach the bill or receipt to the entry it belongs to, so disputes end with one look.' },
    { icon: BarChart3, title: 'GSTR-1 summary', body: 'B2B, B2C and HSN tables for the month from the invoices you issued, with CSV downloads.' },
];

const faqs: [string, string][] = [
    ['Is Kada Ledger free?', 'You can start free and record customers, suppliers and entries straight away. See the pricing page for plans.'],
    ['Do my customers need the app?', 'No. Reminders and statements go through WhatsApp or any app on your phone, and customers pay with their own UPI app.'],
    ['Can I issue GST invoices?', 'Yes, from the web dashboard. Add your GSTIN in Settings and invoices become tax invoices with HSN, CGST + SGST or IGST by place of supply, and a GSTR-1 summary each month. Credit notes and e-invoicing (IRN) are not available yet.'],
    ['Does it track stock?', 'Yes. Add items with opening stock; invoices reduce it, purchases and adjustments change it, and every change is kept in the item’s history. Low-stock items are flagged.'],
    ['What if I record a wrong entry?', 'Choose Undo. Kada Ledger adds a correcting entry and fixes the balance; both stay in the history. Issued invoices are cancelled the same way — never deleted.'],
    ['Can I delete a customer who still owes me?', 'Not by accident. A customer or supplier with a balance has to be settled first, so money records are never one tap from disappearing.'],
    ['Is my data safe?', 'Passwords are stored hashed, repeated wrong sign-ins are blocked, attachments are only reachable by your signed-in account, and connections are encrypted.'],
];

const comingNext = ['Works offline', 'Hindi, Malayalam, Tamil and Arabic', 'Automatic due-date reminders', 'GST invoices and stock in the phone app', 'Credit notes and e-invoicing'];

const compare: [string, boolean | string, boolean | string, boolean | string][] = [
    ['Balance always adds up', true, false, 'If formulas are right'],
    ['Reminder with a UPI pay link', true, false, false],
    ['GST split (CGST/SGST/IGST)', true, false, 'Manual'],
    ['Stock reduces when you bill', true, false, false],
    ['Mistakes fixed without erasing', true, 'Overwriting', 'Overwriting'],
    ['Same numbers on phone and desk', true, false, 'Sometimes'],
];

function Mark({ v }: { v: boolean | string }) {
    if (v === true) return <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-brand-soft text-brand-strong"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-label="Yes" /></span>;
    if (v === false) return <span className="inline-grid h-6 w-6 place-items-center rounded-full bg-slate-100 text-slate-400"><X className="h-3.5 w-3.5" strokeWidth={3} aria-label="No" /></span>;
    return <span className="text-sm text-slate-500">{v}</span>;
}

export default function HomeContent() {
    return (
        <>
            <JsonLd data={{
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: faqs.map(([q, a]) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
            }} />

            {/* Hero */}
            <section data-hero className="relative isolate overflow-hidden bg-[#fff8f3]">
                <BrandBlobs />
                <Container className="pb-10 pt-14 text-center sm:pt-20">
                    <Link href="/features#invoices" className="inline-flex items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 text-[13px] font-medium text-ink ring-1 ring-inset ring-slate-200 hover:ring-slate-300">
                        <span className="rounded-full bg-sun px-2 py-0.5 text-xs font-semibold">New</span>
                        GST invoices and inventory
                    </Link>
                    <h1 className="mx-auto mt-6 max-w-4xl font-display text-5xl font-extrabold leading-[1.02] tracking-[-0.045em] text-ink sm:text-6xl lg:text-7xl">
                        Every balance.<br /><span className="text-brand">Recorded right.</span>
                    </h1>
                    <p className="mx-auto mt-6 max-w-2xl text-pretty text-lg leading-8 text-slate-600 sm:text-xl">
                        The khata for shops that give credit: record what customers owe and what you owe suppliers, send reminders with a UPI link, bill with GST and keep stock in check.
                    </p>
                    <CtaPair className="mt-9 justify-center" primaryLabel="Start free" secondaryLabel="See how it works" secondaryHref="#how" />
                    <ul className="mt-5 flex flex-wrap justify-center gap-x-5 gap-y-2 text-sm text-slate-500">
                        {['Free to start', 'No card needed', 'Phone and web'].map((t) => (
                            <li key={t} className="flex items-center gap-1.5"><Check className="h-4 w-4 text-brand" strokeWidth={3} aria-hidden="true" />{t}</li>
                        ))}
                    </ul>
                </Container>
                <Container className="relative pb-16 sm:pb-24">
                    <div className="relative mx-auto max-w-5xl">
                        <Screenshot src="/screens/web-invoice.webp" alt="A GST tax invoice in the Kada Ledger web dashboard with CGST and SGST split" width={2000} height={1250} url="thekada.in/dashboard/invoices" priority sizes="(min-width: 1024px) 1024px, 100vw" />
                        <div className="absolute -bottom-10 -left-14 hidden w-[220px] lg:block">
                            <Screenshot src="/screens/app-home.webp" alt="Kada Ledger phone app home screen with balances and overdue customers" width={660} height={1434} chrome="phone" />
                        </div>
                        <div className="absolute -right-10 top-1/3 hidden items-center gap-3 rounded-2xl bg-white px-4 py-3 text-left shadow-xl shadow-ink/10 ring-1 ring-ink/5 xl:flex">
                            <span className="grid h-10 w-10 place-items-center rounded-full bg-[#25D366] text-white"><MessageCircle className="h-5 w-5" aria-hidden="true" /></span>
                            <span><span className="block text-sm font-semibold text-ink">Reminder on WhatsApp</span><span className="block text-xs text-slate-500">with a UPI link for the exact amount</span></span>
                        </div>
                    </div>
                </Container>
            </section>

            {/* Facts band */}
            <Section tight>
                <div className="grid grid-cols-2 gap-8 divide-slate-200 text-center md:grid-cols-4 md:divide-x">
                    <Stat value="₹0" label="to start — no card needed" />
                    <Stat value="0.01" label="every amount exact to the paisa" />
                    <Stat value="3 taxes" label="CGST, SGST, IGST split for you" />
                    <Stat value="100%" label="of corrections kept in the history" />
                </div>
            </Section>

            {/* Walkthrough */}
            <Section id="how" tone="muted">
                <SectionHeader align="center" eyebrow="One app" title={<>From credit given<br className="hidden sm:block" /> to money collected</>}
                    lead="Kada Ledger replaces the notebook, the reminder calls and the billing spreadsheet with one flow your customers already understand." />
                <div className="mt-16 space-y-24 sm:mt-20 sm:space-y-32">
                    <ShowcaseRow eyebrow="Khata" title="Know who owes what, at a glance"
                        bullets={['Customers sorted by who owes most', 'Due dates and “overdue 6 days” labels', 'Credit limits with an over-limit warning']}
                        link={{ href: '/features#customers', label: 'Customer and supplier khata' }}
                        media={<MediaPanel><Screenshot src="/screens/app-khata.webp" alt="Customer list with balances, due dates and over-limit labels" width={660} height={1434} chrome="phone" /></MediaPanel>}>
                        Record credit and payments in seconds at the counter. Suppliers get their own khata, so you also see what you owe and when.
                    </ShowcaseRow>
                    <ShowcaseRow reverse eyebrow="Collect" title="Reminders customers actually pay"
                        bullets={['WhatsApp message with balance and due date', 'UPI link for the exact amount', 'PDF statement with running balance']}
                        link={{ href: '/features#reminders', label: 'Reminders and statements' }}
                        media={<MediaPanel><Screenshot src="/screens/app-entry.webp" alt="Recording a payment with a preview of the new balance" width={660} height={1434} chrome="phone" /></MediaPanel>}>
                        One tap opens WhatsApp with a polite message. Your customer pays from the UPI app they already use — no app for them to install.
                    </ShowcaseRow>
                    <ShowcaseRow eyebrow="Bill" title="GST invoices without the spreadsheet"
                        bullets={['HSN, CGST + SGST or IGST by place of supply', 'Numbered for each financial year (INV/26-27/0001)', 'GSTR-1 summary with B2B, B2C and HSN CSVs']}
                        link={{ href: '/features#invoices', label: 'GST invoicing' }}
                        media={<Screenshot src="/screens/web-gst.webp" alt="GSTR-1 working summary with taxable value, CGST and SGST totals" width={2000} height={1250} url="thekada.in/dashboard/gst" />}>
                        Pick the customer and items; tax, round-off and amount in words are worked out for you. The invoice lands in the customer’s khata in the same step.
                    </ShowcaseRow>
                    <ShowcaseRow reverse eyebrow="Stock" title="Stock that keeps itself up to date"
                        bullets={['Invoices reduce stock automatically', 'Low-stock alerts per item', 'Every change kept in the item’s history']}
                        link={{ href: '/features#inventory', label: 'Inventory' }}
                        media={<Screenshot src="/screens/web-inventory.webp" alt="Inventory list with stock value and low-stock items" width={2000} height={1250} url="thekada.in/dashboard/inventory" />}>
                        Add items once with HSN and GST rate, then bill from them. Stock in, adjustments and sales are recorded as movements — stock can’t go below zero by mistake.
                    </ShowcaseRow>
                </div>
            </Section>

            {/* Everything band */}
            <div className="bg-white py-6 sm:py-10">
                <DarkBand>
                    <SectionHeader dark align="center" eyebrow="Everything in one place" title="Built for how shops really work" lead="Available today on the Kada Ledger app and web dashboard." />
                    <div className="mt-14 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {features.map((f) => <FeatureCard key={f.title} dark icon={f.icon} title={f.title}>{f.body}</FeatureCard>)}
                    </div>
                    <div className="mt-12 flex justify-center"><Button href="/features" variant="light" arrow>See all features</Button></div>
                </DarkBand>
            </div>

            {/* Trust */}
            <Section>
                <SectionHeader eyebrow="Records you can trust" title="Money records that never quietly change" lead="The rules accountants use, built in — so your khata stands up when it matters." />
                <div className="mt-12 grid gap-4 md:grid-cols-3">
                    {[
                        { icon: History, title: 'Corrections stay visible', body: 'Undo adds an opposite entry instead of erasing, and cancelled invoices keep their number. Everyone sees the same honest history.' },
                        { icon: ShieldCheck, title: 'Exact to the paisa', body: 'Amounts are stored as whole paise and “1,000” is never misread as 1. Tax is rounded per line, so printed lines add up to the printed total.' },
                        { icon: Lock, title: 'Protected account', body: 'Hashed passwords, blocked guessing, private attachments, and the phone session kept in the device’s secure keychain.' },
                    ].map((t) => (
                        <Card key={t.title}>
                            <IconTile icon={t.icon} />
                            <h3 className="mt-5 font-display text-xl font-bold text-ink">{t.title}</h3>
                            <p className="mt-2 text-[15px] leading-7 text-slate-600">{t.body}</p>
                        </Card>
                    ))}
                </div>
            </Section>

            {/* Compare */}
            <Section tone="muted">
                <SectionHeader align="center" eyebrow="Why switch" title="Better than the notebook and the spreadsheet" />
                <div className="mx-auto mt-12 max-w-4xl overflow-x-auto rounded-[28px] border border-slate-200 bg-white">
                    <table className="w-full min-w-[560px] text-left">
                        <thead>
                            <tr className="border-b border-slate-100 text-sm">
                                <th className="p-5 font-medium text-slate-500"><span className="sr-only">Feature</span></th>
                                <th className="p-5 text-center font-display font-bold text-ink">Kada Ledger</th>
                                <th className="p-5 text-center font-medium text-slate-500">Paper khata</th>
                                <th className="p-5 text-center font-medium text-slate-500">Spreadsheet</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                            {compare.map(([label, a, b, c]) => (
                                <tr key={label}>
                                    <td className="p-5 text-[15px] font-medium text-ink">{label}</td>
                                    <td className="bg-brand-soft/40 p-5 text-center"><Mark v={a} /></td>
                                    <td className="p-5 text-center"><Mark v={b} /></td>
                                    <td className="p-5 text-center"><Mark v={c} /></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            </Section>

            {/* Steps */}
            <Section>
                <SectionHeader align="center" eyebrow="Get started" title="Up and running in three steps" />
                <ol className="mt-14 grid gap-4 md:grid-cols-3">
                    {[
                        ['Create your account', 'Sign up with your phone number. Add your business name — and your GSTIN if you bill with GST.'],
                        ['Add customers and items', 'Add the people you give credit to, your suppliers, and the items you sell with opening stock.'],
                        ['Record, bill and collect', 'Record entries at the counter, issue invoices, and send reminders with a UPI link.'],
                    ].map(([title, body], i) => (
                        <li key={title}>
                            <Card className="h-full">
                                <span className="grid h-10 w-10 place-items-center rounded-full bg-ink font-display text-lg font-bold text-sun">{i + 1}</span>
                                <h3 className="mt-5 font-display text-xl font-bold text-ink">{title}</h3>
                                <p className="mt-2 text-[15px] leading-7 text-slate-600">{body}</p>
                            </Card>
                        </li>
                    ))}
                </ol>
            </Section>

            {/* Coming next */}
            <Section tone="brand" tight>
                <div className="flex flex-col gap-8 lg:flex-row lg:items-center lg:justify-between">
                    <div>
                        <Eyebrow>Coming next</Eyebrow>
                        <h2 className="mt-4 font-display text-2xl font-bold tracking-tight text-ink sm:text-3xl">In development — not available yet</h2>
                    </div>
                    <ul className="flex flex-wrap gap-2 lg:max-w-2xl lg:justify-end">
                        {comingNext.map((c) => <li key={c} className="rounded-full bg-white px-4 py-2 text-sm font-medium text-ink ring-1 ring-inset ring-brand-wash">{c}</li>)}
                    </ul>
                </div>
            </Section>

            {/* FAQ */}
            <Section id="faq">
                <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
                    <SectionHeader eyebrow="FAQ" title="Questions shop owners ask" lead={<>Something else? <Link href="/contact" className="font-semibold text-brand-strong underline underline-offset-4">Talk to us</Link>.</>} />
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

            <ClosingCta />
        </>
    );
}
