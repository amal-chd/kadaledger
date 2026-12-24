import Image from 'next/image';
import { FREE_LIMITS } from '@/lib/payments/free-limits';
import {
    BarChart3, BookOpenCheck, Boxes, CalendarClock, Camera, Globe2, KeyRound, Lock, QrCode, Receipt,
    ReceiptText, Smartphone, Truck, Undo2, Users,
} from 'lucide-react';
import {
    CheckList, ClosingCta, CtaPair, Eyebrow, FeatureCard, JsonLd, MediaPanel, PageHero, Screenshot, Section, SectionHeader, ShowcaseRow,
} from '@/components/marketing/ui';

export const metadata = {
    title: 'Features — khata, GST invoices, inventory',
    description:
        'Customer and supplier khata, due dates, WhatsApp reminders with a UPI pay link, PDF statements, GST tax invoices with CGST/SGST/IGST, GSTR-1 summary, inventory, bill photos and undo with an audit trail.',
    openGraph: { title: 'Kada Ledger features', description: 'Give credit, collect faster, bill with GST and track stock — with records you can trust.', images: ['/brand-logo-final.png'] },
};

// Structured data lists only what is available today.
const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'WebApplication',
    name: 'Kada Ledger',
    applicationCategory: 'BusinessApplication',
    operatingSystem: 'iOS, Android, Web',
    featureList: [
        'Customer credit ledger', 'Supplier ledger', 'Due dates and overdue tracking', 'WhatsApp reminders with UPI payment link',
        'PDF account statements', 'GST tax invoices (CGST, SGST, IGST)', 'GSTR-1 working summary', 'Inventory and stock movements',
        'Bill and receipt attachments', 'Undo entries with audit trail', 'Date-range reports',
    ],
};

const more = [
    { icon: BarChart3, title: 'Reports', body: 'Credit given, collected and net change for today, 7 days, this month, last month or a custom range.' },
    { icon: Camera, title: 'Bill photos', body: 'Attach a photo or PDF of the bill to any entry, on the app or the web. Files are private to your account. Included with Pro.' },
    { icon: KeyRound, title: 'Account security', body: 'Hashed passwords, protection against password guessing, secure session storage on your phone, change password any time.' },
    { icon: BookOpenCheck, title: 'Settle before delete', body: 'Customers and suppliers with a balance can’t be deleted by accident.' },
    { icon: Receipt, title: 'Credit limits', body: 'Set a limit per customer and see a warning when a balance goes over it.' },
    { icon: Globe2, title: 'International-ready money', body: 'Amounts are kept in exact minor units with each currency’s decimal rules (INR, AED, KWD…).' },
];

const jump: [string, string][] = [
    ['Customers', 'customers'], ['Suppliers', 'suppliers'], ['Reminders', 'reminders'], ['Statements', 'statements'],
    ['GST invoices', 'invoices'], ['Inventory', 'inventory'], ['Security', 'security'], ['Phone and web', 'apps'],
];

const comingNext = ['Works offline', 'Hindi, Malayalam, Tamil and Arabic', 'Automatic reminders on the due date', 'Credit notes and e-invoicing (IRN)', 'Staff accounts with permissions'];

export default function FeaturesPage() {
    return (
        <>
            <JsonLd data={jsonLd} />
            <PageHero
                crumbs={[{ name: 'Home', href: '/' }, { name: 'Features' }]}
                eyebrow="Features"
                title={<>Built for how shops<br className="hidden sm:block" /> <span className="text-brand">really work</span></>}
                lead="Everything on this page is available today in the Kada Ledger app and web dashboard — where something is web-only, it says so."
                actions={<CtaPair primaryLabel="Start free" secondaryLabel="See pricing" secondaryHref="/pricing" />}
                media={<MediaPanel><Screenshot src="/screens/app-home.webp" alt="Kada Ledger home screen with balances and overdue customers" width={660} height={1434} chrome="phone" priority /></MediaPanel>}
            />

            <nav aria-label="On this page" className="sticky top-[4.75rem] z-20 border-y border-slate-200/70 bg-white/85 backdrop-blur-md">
                <ul className="mx-auto flex max-w-7xl gap-2 overflow-x-auto px-5 py-3 [scrollbar-width:none] sm:px-8">
                    {jump.map(([label, id]) => (
                        <li key={id}><a href={`#${id}`} className="block whitespace-nowrap rounded-full bg-slate-100 px-4 py-2 text-sm font-semibold text-ink transition hover:bg-brand-soft hover:text-brand-deep">{label}</a></li>
                    ))}
                </ul>
            </nav>

            <Section>
                <div className="space-y-24 sm:space-y-32">
                    <ShowcaseRow id="customers" eyebrow="Customer khata" title="Give credit, keep track"
                        bullets={['Balances sorted by who owes most; search by name or phone', '“Due in 2 days”, “Overdue 6 days” — and an Overdue list on Home', 'Credit limits with an over-limit warning']}
                        media={<MediaPanel><Screenshot src="/screens/app-khata.webp" alt="Customer list with balances, due dates and over-limit labels" width={660} height={1434} chrome="phone" /></MediaPanel>}>
                        Record credit given and payments received in seconds. Every entry shows the new balance before you save it.
                    </ShowcaseRow>
                    <ShowcaseRow id="suppliers" reverse eyebrow="Supplier khata" title="Pay suppliers on time"
                        bullets={['Purchases on credit and payments made', 'Due dates per supplier', '“You owe suppliers” on your home screen']}
                        media={<MediaPanel><Screenshot src="/screens/app-undo.webp" alt="Supplier history with a reversal entry" width={660} height={1434} chrome="phone" /></MediaPanel>}>
                        The other side of the khata: what you owe wholesalers and vendors, with the same undo and history rules as customers.
                    </ShowcaseRow>
                    <ShowcaseRow id="reminders" eyebrow="Collect" title="Reminders with a UPI pay link"
                        bullets={['WhatsApp or SMS with the balance and due date', 'UPI link for the exact amount (INR)', 'No app needed for your customers']}
                        media={<MediaPanel><Screenshot src="/screens/app-entry.webp" alt="Recording a payment with a preview of the new balance" width={660} height={1434} chrome="phone" /></MediaPanel>}>
                        A polite message your customer can act on in one tap, from the UPI app they already use.
                    </ShowcaseRow>
                    <ShowcaseRow id="statements" reverse eyebrow="Statements" title="PDF statements that add up"
                        bullets={['Full history, this month or last month', 'Opening, running and closing balance', 'Share on WhatsApp or email']}
                        media={<Screenshot src="/screens/statement.webp" alt="PDF account statement with running balance" width={900} height={1274} chrome="none" className="mx-auto max-w-md" />}>
                        Calculated from your entries — including reversals — so the totals always match the khata.
                    </ShowcaseRow>
                    <ShowcaseRow id="invoices" eyebrow="GST invoicing" title="GST tax invoices and GSTR-1"
                        bullets={[
                            'HSN/SAC, CGST + SGST (same state) or IGST (other state)',
                            'Buyer GSTIN validated with its check digit; place of supply',
                            'Consecutive numbers per financial year, up to 16 characters',
                            'Prices with or without GST; round-off to the rupee; amount in words',
                            'Cancel with a reason — the number stays used, balance and stock are restored',
                            'GSTR-1 working summary on the web: B2B, B2C large/small, HSN and documents, with CSV (Pro)',
                        ]}
                        media={<Screenshot src="/screens/web-invoice.webp" alt="A GST tax invoice with CGST and SGST split" width={2000} height={1250} url="ledger.thekada.in/dashboard/invoices" />}>
                        Add your GSTIN in Settings and every invoice becomes a tax invoice. Issuing it also adds it to the customer’s khata and reduces stock, in one step. Businesses without a GSTIN get a plain invoice. Free includes {FREE_LIMITS.invoicesPerMonth} invoices a month; Pro is unlimited.
                    </ShowcaseRow>
                    <ShowcaseRow id="inventory" reverse eyebrow="Inventory" title="Stock that stays right"
                        bullets={['Items with HSN, unit, GST rate, sale and purchase price', 'Opening stock, stock in, adjustments with a reason', 'Low-stock alerts and stock value at purchase price', 'Every change kept as a movement — stock can’t go negative']}
                        media={<Screenshot src="/screens/web-inventory.webp" alt="Inventory list with stock value and low-stock items" width={2000} height={1250} url="ledger.thekada.in/dashboard/inventory" />}>
                        Bill from your item list and stock updates itself. Services (like delivery) are billed without stock. Free includes up to {FREE_LIMITS.items} items; Pro is unlimited.
                    </ShowcaseRow>
                </div>
            </Section>

            <Section tone="muted" id="security">
                <SectionHeader eyebrow="And more" title="The details that matter" />
                <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <FeatureCard icon={Undo2} title="Undo with an audit trail">Fix a mistake with a correcting entry. The original stays visible and marked “Undone”.</FeatureCard>
                    <FeatureCard icon={Lock} title="Records that don’t quietly change">Entries are append-only; invoices are cancelled, never deleted. Duplicate taps on a slow network never post twice.</FeatureCard>
                    {more.map((m) => <FeatureCard key={m.title} icon={m.icon} title={m.title}>{m.body}</FeatureCard>)}
                </div>
            </Section>

            <Section id="apps">
                <div className="grid items-center gap-12 lg:grid-cols-[0.9fr_1.1fr] lg:gap-16">
                    <div>
                        <SectionHeader eyebrow="Phone and web" title="One account, the same numbers everywhere"
                            lead="Use the app at the counter and the web dashboard at your desk. Balances, invoices and stock are the same on both." />
                        <CheckList className="mt-8" items={[
                            'Sign in with the same phone number on both',
                            'Record at the counter, bill and report on the web',
                            'Changes show on the other device as soon as you’re online',
                        ]} />
                        <CtaPair className="mt-9" primaryLabel="Start free on web" secondaryLabel="Get the Android app" secondaryHref="https://play.google.com/store/apps/details?id=com.thekadaledger.app" />
                    </div>
                    <div className="relative pb-8">
                        <Screenshot src="/screens/web-inventory.webp" alt="Kada Ledger web dashboard with inventory" width={2000} height={1250} url="ledger.thekada.in/dashboard" sizes="(min-width: 1024px) 620px, 94vw" />
                        <div className="absolute -bottom-2 right-4 w-[26%] min-w-[5rem] overflow-hidden rounded-[13%] border-[4px] border-ink bg-ink shadow-2xl sm:right-8">
                            <Image src="/screens/app-home.webp" alt="Kada Ledger app home screen" width={660} height={1434} sizes="180px" />
                        </div>
                    </div>
                </div>
            </Section>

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

            <ClosingCta />
        </>
    );
}

