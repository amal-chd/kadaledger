import { BookOpen, HelpCircle, KeyRound, LifeBuoy, ReceiptText, Rocket } from 'lucide-react';
import { ClosingCta, FaqList, FeatureCard, PageHero, Section, SectionHeader, Steps } from '@/components/marketing/ui';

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

const answers: [string, string][] = [
    ['How do I send a reminder with a UPI link?', 'Add your UPI ID in Settings once. Then open a customer who owes you and tap Remind; the message includes a link for the exact balance.'],
    ['How do I start issuing GST invoices?', 'Add your GSTIN and business address in Settings. Every new invoice after that is a tax invoice with CGST and SGST, or IGST for another state.'],
    ['I entered a wrong amount. How do I fix it?', 'Undo the entry from the customer’s history and record it again. The original stays visible, marked as undone.'],
    ['How do I get a backup of my records?', 'On the web dashboard, open Settings to download your records as JSON or CSV, or save a backup to your Google Drive. You can also share a PDF statement for any customer.'],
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
                <Steps className="mt-12" items={steps.map(([title, body]) => ({ title, body }))} />
            </Section>
            <Section>
                <div className="grid gap-10 lg:grid-cols-[0.8fr_1.2fr] lg:gap-16">
                    <SectionHeader eyebrow="Quick answers" title="Common questions" lead="The answers we give most often at support." />
                    <FaqList items={answers} />
                </div>
            </Section>
            <ClosingCta />
        </>
    );
}
