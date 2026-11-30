import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { getAllPosts } from '@/lib/blog-api';
import { ClosingCta, JsonLd, PageHero, Section } from '@/components/marketing/ui';

export const metadata = {
    title: 'Guides for shop owners',
    description: 'Practical guides on credit, collections, GST billing and running a shop — from the Kada Ledger team.',
    openGraph: { title: 'Kada Ledger guides', description: 'Credit, collections, GST and stock — explained simply.', images: ['/brand-logo-final.png'] },
};

export default function BlogPage() {
    const posts = getAllPosts();
    const [first, ...rest] = posts;
    return (
        <>
            <JsonLd data={{ '@context': 'https://schema.org', '@type': 'Blog', name: 'Kada Ledger guides', url: 'https://thekada.in/blog' }} />
            <PageHero crumbs={[{ name: 'Home', href: '/' }, { name: 'Guides' }]} eyebrow="Guides"
                title={<>Run a sharper shop, <span className="text-brand">one guide at a time</span></>}
                lead="Credit, collections, GST billing and stock — explained for shop owners, not accountants." />
            <Section className="!pt-12">
                {first ? (
                    <Link href={`/blog/${first.slug}`} className="group grid overflow-hidden rounded-[32px] border border-slate-200 bg-white transition hover:shadow-[0_18px_40px_-16px_rgba(11,27,51,0.22)] lg:grid-cols-2">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={first.image} alt="" className="h-64 w-full object-cover lg:h-full" />
                        <div className="flex flex-col p-8 sm:p-10">
                            <p className="text-sm text-slate-500">{first.date} · {first.readTime}</p>
                            <h2 className="mt-3 font-display text-3xl font-bold tracking-tight text-ink group-hover:text-brand-strong">{first.title}</h2>
                            <p className="mt-4 text-lg leading-8 text-slate-600">{first.excerpt}</p>
                            <span className="mt-auto inline-flex items-center gap-1.5 pt-8 text-sm font-semibold text-brand-strong">Read the guide <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /></span>
                        </div>
                    </Link>
                ) : <p className="text-center text-slate-500">No guides yet.</p>}
                <div className="mt-6 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
                    {rest.map((post) => (
                        <Link key={post.slug} href={`/blog/${post.slug}`} className="group flex flex-col overflow-hidden rounded-[28px] border border-slate-200 bg-white transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-16px_rgba(11,27,51,0.22)]">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img src={post.image} alt="" loading="lazy" className="h-48 w-full object-cover" />
                            <div className="flex flex-1 flex-col p-6">
                                <div className="flex flex-wrap gap-2">
                                    {post.tags.slice(0, 2).map((t) => <span key={t} className="rounded-full bg-brand-soft px-2.5 py-0.5 text-xs font-medium text-brand-deep">{t}</span>)}
                                </div>
                                <h3 className="mt-3 font-display text-xl font-bold leading-snug text-ink group-hover:text-brand-strong">{post.title}</h3>
                                <p className="mt-2 line-clamp-3 text-[15px] leading-7 text-slate-600">{post.excerpt}</p>
                                <p className="mt-auto pt-5 text-sm text-slate-500">{post.date} · {post.readTime}</p>
                            </div>
                        </Link>
                    ))}
                </div>
            </Section>
            <ClosingCta />
        </>
    );
}
