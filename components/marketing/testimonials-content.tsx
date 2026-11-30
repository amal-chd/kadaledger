import { Quote } from 'lucide-react';
import { Card, ClosingCta, PageHero, Section } from './ui';

/**
 * Customer stories.
 *
 * PUBLISH ONLY REAL, CONSENTED QUOTES. The six quotes below were already in
 * the codebase, unverified, and several describe things the product does not
 * do (managing several shops from one account, a "daily backup feature",
 * automated reminders). They stay hidden until the owner confirms each one is
 * a real customer who agreed to be quoted — then set CONFIRMED = true and
 * correct or remove any quote that describes a feature that doesn't exist.
 */
const CONFIRMED = false;

const testimonials = [
    { name: 'Rajesh Kumar', role: 'Kirana store owner', location: 'Kochi, Kerala', content: 'Earlier I used manual books for credit management, which was very messy. Kada Ledger has simplified everything. Now I get my payments on time.' },
    { name: 'Sneha Reddy', role: 'Boutique owner', location: 'Bangalore, Karnataka', content: 'The invoicing feature is a lifesaver. I can send professional GST bills to my customers on WhatsApp in just 2 clicks. Highly recommended!' },
    { name: 'Amit Verma', role: 'Wholesale trader', location: 'Mumbai, Maharashtra', content: 'I manage 3 different shops using Kada Ledger. The reports are detailed and help me understand which shop is performing better. Great app!' },
    { name: 'Deepa S.', role: 'Home baker', location: 'Chennai, Tamil Nadu', content: 'As a small business owner, I needed something simple. This app is very easy to use and looks beautiful. The customer support is also very helpful.' },
    { name: 'Vikram Singh', role: 'Electronics dealer', location: 'Delhi, NCR', content: 'The credit recovery rate has improved significantly since I started using the automated reminder feature. My cash flow is much better now.' },
    { name: 'Anjali Gupta', role: 'Pharmacy owner', location: 'Pune, Maharashtra', content: 'Security was my main concern, but Kada Ledger feels very safe. The daily backup feature gives me peace of mind.' },
];

export default function TestimonialsContent() {
    return (
        <>
            <PageHero align="center" crumbs={[{ name: 'Home', href: '/' }, { name: 'Customer stories' }]} eyebrow="Customer stories"
                title={<>Shops that keep their <span className="text-brand">khata right</span></>}
                lead={CONFIRMED ? 'What shop owners say about Kada Ledger, in their own words.' : 'We’re collecting stories from shops using Kada Ledger. Using it at your counter? We’d love to hear how.'} />
            <Section className="!pt-12">
                {CONFIRMED ? (
                    <div className="columns-1 gap-4 sm:columns-2 lg:columns-3 [&>*]:mb-4">
                        {testimonials.map((t) => (
                            <Card key={t.name} className="break-inside-avoid">
                                <Quote className="h-6 w-6 text-brand" aria-hidden="true" />
                                <p className="mt-4 text-[15px] leading-7 text-slate-700">“{t.content}”</p>
                                <p className="mt-6 font-display font-bold text-ink">{t.name}</p>
                                <p className="text-sm text-slate-500">{t.role} · {t.location}</p>
                            </Card>
                        ))}
                    </div>
                ) : (
                    <div className="mx-auto max-w-2xl rounded-[28px] border border-dashed border-slate-300 bg-white p-10 text-center">
                        <Quote className="mx-auto h-8 w-8 text-brand" aria-hidden="true" />
                        <p className="mt-4 text-lg leading-8 text-slate-600">Tell us what changed in your shop — collections, disputes, billing time. With your permission, we’ll feature your story here.</p>
                        <a href="mailto:support@thekada.in?subject=My%20Kada%20Ledger%20story" className="mt-6 inline-flex h-12 items-center rounded-full bg-ink px-6 text-[15px] font-semibold text-white hover:bg-ink-soft">Share your story</a>
                    </div>
                )}
            </Section>
            <ClosingCta />
        </>
    );
}
