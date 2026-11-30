import Image from 'next/image';
import { HeartHandshake, History, MessageSquareHeart, ShieldCheck } from 'lucide-react';
import { Card, ClosingCta, FeatureCard, PageHero, Section, SectionHeader } from '@/components/marketing/ui';

export const metadata = {
    title: 'About',
    description: 'Why we build Kada Ledger: honest, simple money records for shops that give credit — made in Kerala, India.',
    openGraph: { title: 'About Kada Ledger', description: 'Honest, simple money records for shops that give credit.' },
};

const principles = [
    { icon: History, title: 'Records never quietly change', body: 'Mistakes are fixed with a correcting entry, invoices are cancelled rather than deleted, and the history stays visible to everyone.' },
    { icon: ShieldCheck, title: 'Exact, not approximate', body: 'Money is kept as whole paise. Tax is rounded the way GST rules expect, so every printed total adds up.' },
    { icon: MessageSquareHeart, title: 'Built from the counter', body: 'Features start from conversations with shop owners — the reminder that gets paid, the statement that settles a dispute.' },
    { icon: HeartHandshake, title: 'Honest about what’s ready', body: 'Our site lists only what works today. What’s coming is labelled as coming.' },
];

export default function AboutPage() {
    return (
        <>
            <PageHero
                crumbs={[{ name: 'Home', href: '/' }, { name: 'About' }]}
                eyebrow="About us"
                title={<>Money records shop owners<br className="hidden sm:block" /> <span className="text-brand">can trust</span></>}
                lead="Kada Ledger started from a simple observation: accounting software is built for accountants, while most shops still run on a notebook. We’re building the khata in between — as quick as the notebook, as reliable as the books."
                media={
                    <div className="overflow-hidden rounded-[32px] border border-slate-200 shadow-2xl shadow-ink/10">
                        <Image src="/about/mission-story.jpg" alt="A shop counter" width={1200} height={900} className="h-full w-full object-cover" priority />
                    </div>
                }
            />

            <Section>
                <SectionHeader eyebrow="What we believe" title="Four principles behind every screen" />
                <div className="mt-12 grid gap-4 sm:grid-cols-2">
                    {principles.map((p) => <FeatureCard key={p.title} icon={p.icon} title={p.title}>{p.body}</FeatureCard>)}
                </div>
            </Section>

            <Section tone="muted">
                <div className="grid gap-12 lg:grid-cols-2">
                    <SectionHeader eyebrow="Our story" title="From the notebook to the app" />
                    <div className="space-y-5 text-lg leading-8 text-slate-600">
                        <p>Kada (“shop” in Malayalam) Ledger began in Kerala in 2024 with a khata app for local shops: who owes what, and a reminder that’s easy to pay.</p>
                        <p>Since then it has grown into supplier khata, PDF statements, GST invoices, inventory and a web dashboard — all on one set of records that adds up to the paisa.</p>
                        <p>We’re a small team under Thekada Digital Ventures Pvt Ltd. If something doesn’t work the way your shop does, we want to hear it.</p>
                    </div>
                </div>
            </Section>

            <Section tight>
                <div className="grid gap-4 md:grid-cols-3">
                    <Card><p className="text-sm text-slate-500">Company</p><p className="mt-1 font-display text-lg font-bold text-ink">Thekada Digital Ventures Pvt Ltd</p></Card>
                    <Card><p className="text-sm text-slate-500">Based in</p><p className="mt-1 font-display text-lg font-bold text-ink">Kannur, Kerala, India</p></Card>
                    <Card><p className="text-sm text-slate-500">Talk to us</p><a href="mailto:support@thekada.in" className="mt-1 block font-display text-lg font-bold text-brand-strong hover:underline">support@thekada.in</a></Card>
                </div>
            </Section>

            <ClosingCta />
        </>
    );
}
