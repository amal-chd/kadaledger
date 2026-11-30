import { notFound } from 'next/navigation';
import TableOfContents from '@/components/marketing/TableOfContents';
import ShareButton from '@/components/marketing/ShareButton';
import { getPostBySlug, getPostSlugs } from '@/lib/blog-api';
import { Breadcrumbs, ClosingCta, Container, JsonLd } from '@/components/marketing/ui';

interface BlogPostPageProps { params: Promise<{ slug: string }> }

export async function generateMetadata({ params }: BlogPostPageProps) {
    const { slug } = await params;
    const post = getPostBySlug(slug);
    if (!post) return { title: 'Guide not found' };
    return {
        title: post.title,
        description: post.excerpt,
        openGraph: { title: post.title, description: post.excerpt, images: [post.image], type: 'article', publishedTime: post.date, authors: [post.author] },
        twitter: { card: 'summary_large_image', title: post.title, description: post.excerpt, images: [post.image] },
    };
}

export async function generateStaticParams() {
    return getPostSlugs().map((slug) => ({ slug: slug.replace('.json', '') }));
}

export default async function BlogPostPage({ params }: BlogPostPageProps) {
    const { slug } = await params;
    const post = getPostBySlug(slug);
    if (!post) notFound();

    return (
        <>
            <JsonLd data={{ '@context': 'https://schema.org', '@type': 'BlogPosting', headline: post.title, image: post.image, author: { '@type': 'Person', name: post.author }, datePublished: post.date, description: post.excerpt }} />
            <article>
                <header data-hero className="relative isolate overflow-hidden bg-[#fff8f3]">
                    <Container className="pb-12 pt-10 sm:pb-16 sm:pt-14">
                        <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: 'Guides', href: '/blog' }, { name: post.title }]} />
                        <div className="mx-auto mt-10 max-w-3xl text-center">
                            <div className="flex flex-wrap justify-center gap-2">
                                {post.tags.slice(0, 3).map((t) => <span key={t} className="rounded-full bg-white px-3 py-1 text-xs font-medium text-ink ring-1 ring-inset ring-slate-200">{t}</span>)}
                            </div>
                            <h1 className="mt-5 font-display text-4xl font-bold leading-[1.08] tracking-[-0.03em] text-ink sm:text-5xl">{post.title}</h1>
                            <p className="mt-5 text-lg leading-8 text-slate-600">{post.excerpt}</p>
                            <p className="mt-6 text-sm text-slate-500">By <span className="font-medium text-ink">{post.author}</span> · {post.date} · {post.readTime}</p>
                        </div>
                    </Container>
                </header>
                <Container className="-mt-2 pb-10">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={post.image} alt="" className="mx-auto max-h-[460px] w-full max-w-5xl rounded-[32px] object-cover shadow-xl shadow-ink/10" />
                </Container>
                <Container className="pb-20">
                    <div className="mx-auto grid max-w-6xl gap-12 lg:grid-cols-[1fr_16rem]">
                        <div className="min-w-0">
                            {/* Post HTML comes from the repository's own content/posts files, not from users. */}
                            <div data-article className="prose-kada text-[17px]" dangerouslySetInnerHTML={{ __html: post.content }} />
                            <div className="mt-12 flex flex-wrap items-center justify-between gap-4 border-t border-slate-200 pt-8">
                                <div className="flex flex-wrap gap-2">{post.tags.map((t) => <span key={t} className="rounded-full bg-slate-100 px-3 py-1 text-sm text-slate-600">#{t}</span>)}</div>
                                <ShareButton title={post.title} />
                            </div>
                        </div>
                        <aside className="hidden lg:block"><TableOfContents /></aside>
                    </div>
                </Container>
            </article>
            <ClosingCta />
        </>
    );
}
