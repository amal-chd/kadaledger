import { Mail, MapPin, Phone } from 'lucide-react';
import ContactForm from '@/components/marketing/contact-form';
import { Card, IconTile, JsonLd, PageHero, Section } from '@/components/marketing/ui';

export const metadata = {
    title: 'Contact',
    description: 'Get in touch with Kada Ledger support by email or phone, or visit our office in Kannur, Kerala.',
    openGraph: { title: 'Contact Kada Ledger', description: 'Support, plans and partnership questions.', images: ['/brand-logo-final.png'] },
};

const contactJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ContactPage',
    mainEntity: {
        '@type': 'Organization',
        name: 'Kada Ledger',
        email: 'support@thekada.in',
        contactPoint: [{ '@type': 'ContactPoint', telephone: '+91-9496491654', contactType: 'customer service', areaServed: 'IN' }],
        address: { '@type': 'PostalAddress', streetAddress: 'KTP Tower, Thalap', addressLocality: 'Kannur', addressRegion: 'Kerala', postalCode: '670002', addressCountry: 'IN' },
    },
};

export default function ContactPage() {
    return (
        <>
            <JsonLd data={contactJsonLd} />
            <PageHero crumbs={[{ name: 'Home', href: '/' }, { name: 'Contact' }]} eyebrow="Contact"
                title={<>How can we <span className="text-brand">help?</span></>}
                lead="Questions about getting started, GST invoices, plans or your account — write to us or call." />
            <Section className="!pt-12">
                <div className="grid gap-8 lg:grid-cols-[1fr_1.4fr]">
                    <div className="space-y-4">
                        <Card>
                            <IconTile icon={Mail} />
                            <h2 className="mt-5 font-display text-lg font-bold text-ink">Email</h2>
                            <a href="mailto:support@thekada.in" className="mt-1 block text-[15px] font-medium text-brand-strong hover:underline">support@thekada.in</a>
                        </Card>
                        <Card>
                            <IconTile icon={Phone} />
                            <h2 className="mt-5 font-display text-lg font-bold text-ink">Phone</h2>
                            <a href="tel:+919496491654" className="mt-1 block text-[15px] font-medium text-brand-strong hover:underline">+91 94964 91654</a>
                        </Card>
                        <Card>
                            <IconTile icon={MapPin} />
                            <h2 className="mt-5 font-display text-lg font-bold text-ink">Office</h2>
                            <p className="mt-1 text-[15px] leading-7 text-slate-600">KTP Tower, Thalap, Kannur,<br />Kerala, India — 670002</p>
                            <a href="https://www.google.com/maps/search/?api=1&query=KTP+Tower+Thalap+Kannur+Kerala+670002" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm font-semibold text-brand-strong hover:underline">View on Google Maps</a>
                        </Card>
                    </div>
                    <div className="rounded-[28px] border border-slate-200 bg-white p-6 sm:p-10">
                        <h2 className="font-display text-2xl font-bold tracking-tight text-ink">Send us a message</h2>
                        <p className="mt-2 text-slate-600">Locked out? Choose “Password reset” and include the phone number on your account.</p>
                        <div className="mt-8"><ContactForm /></div>
                    </div>
                </div>
            </Section>
        </>
    );
}
