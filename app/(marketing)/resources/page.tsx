import { BookOpen, HelpCircle, KeyRound, LifeBuoy, ReceiptText, Rocket } from 'lucide-react';
import { ClosingCta, FeatureCard, PageHero, Section, SectionHeader } from '@/components/marketing/ui';

export const metadata = {
    title: 'Help centre',
    description: 'Get started with Kada Ledger: feature guide, FAQs, GST setup, account help and support.',
};

const steps: [string, string][] = [
    ['Sign up', 'Create an account with your phone number and a password (8+ characters).'],
    ['Add your business details', 'Settings → business name, UPI ID for pay links, and your GSTIN and address if you bill with GST.'],
    ['Add customers, suppliers and items', 'Add the people you give credit to, your wholesalers, and the items you sell with opening stock.'],
    ['Record and collect', 'Record credit and payments, issue invoices, and send WhatsApp reminders with a UPI link.'],
];

export default function ResourcesPage() {
    return (
        <>
            <PageHero crumbs={[{ name: 'Home', href: '/' }, { name: 'Help centre' }]} eyebrow="Help centre"
                title={<>Everything you need to <span className="text-brand">get going</span></>}
                lead="Short answers, the feature guide, and a real person when you need one." />
            <Section className="!pt-12">
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    <FeatureCard icon={Rocket} title="Feature guide" href="/features" linkLabel="Open the guide">What the app and web dashboard do today, section by section.</FeatureCard>
                    <FeatureCard icon={HelpCircle} title="FAQs" href="/#faq" linkLabel="Read the FAQs">Pricing, your data, reminders, GST invoices and stock.</FeatureCard>
                    <FeatureCard icon={BookOpen} title="Guides" href="/blog" linkLabel="Browse guides">Credit, collections and running a shop — explained simply.</FeatureCard>
                    <FeatureCard icon={ReceiptText} title="Set up GST invoicing" href="/features#invoices" linkLabel="How it works">Add your GSTIN in Settings; invoices become tax invoices with CGST/SGST or IGST.</FeatureCard>
                    <FeatureCard icon={KeyRound} title="Locked out?" href="/contact" linkLabel="Contact support">Choose “Password reset” and include the phone number on your account.</FeatureCard>
                    <FeatureCard icon={LifeBuoy} title="Talk to us" href="/contact" linkLabel="Contact">Email or call — questions about plans, setup or your account.</FeatureCard>
                </div>
            </Section>
            <Section tone="muted">
                <SectionHeader eyebrow="Quick start" title="Your first ten minutes" />
                <ol className="mt-12 grid gap-4 md:grid-cols-2 lg:grid-cols-4">
                    {steps.map(([title, body], i) => (
                        <li key={title} className="rounded-[28px] border border-slate-200 bg-white p-6">
                            <span className="grid h-10 w-10 place-items-center rounded-full bg-ink font-display text-lg font-bold text-sun">{i + 1}</span>
                            <h3 className="mt-5 font-display text-lg font-bold text-ink">{title}</h3>
                            <p className="mt-2 text-[15px] leading-7 text-slate-600">{body}</p>
                        </li>
                    ))}
                </ol>
            </Section>
            <ClosingCta />
        </>
    );
}
