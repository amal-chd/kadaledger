import Image from 'next/image';
import Link from 'next/link';
import type { ComponentProps, ReactNode } from 'react';
import { ArrowRight, Check, ChevronRight, Plus, type LucideIcon } from 'lucide-react';

/**
 * Kada product-family marketing system (same API as Sellix's components/marketing/ui.tsx).
 *
 * One container, one vertical rhythm, one heading style, one button set and one
 * card surface for every public page. Colours come from app/design-system.css:
 * ink / sun / neutrals are shared by the family; `brand*` is this product's accent.
 */

export const cx = (...parts: (string | false | null | undefined)[]) => parts.filter(Boolean).join(' ');

export function Container({ className, children }: { className?: string; children: ReactNode }) {
    return <div className={cx('mx-auto w-full max-w-7xl px-5 sm:px-8', className)}>{children}</div>;
}

type Tone = 'white' | 'muted' | 'brand' | 'dark';
const toneClass: Record<Tone, string> = {
    white: 'bg-white',
    muted: 'bg-[#fbf8f5]',
    brand: 'bg-brand-soft',
    dark: 'bg-ink text-white',
};

export function Section({
    tone = 'white', id, className, containerClassName, children, tight, 'aria-label': ariaLabel,
}: {
    tone?: Tone; id?: string; className?: string; containerClassName?: string; children: ReactNode;
    /** Less vertical padding, for short bands. */
    tight?: boolean; 'aria-label'?: string;
}) {
    return (
        <section id={id} aria-label={ariaLabel} className={cx(toneClass[tone], tight ? 'py-14 sm:py-16' : 'py-20 sm:py-28', id && 'scroll-mt-24', className)}>
            <Container className={containerClassName}>{children}</Container>
        </section>
    );
}

/** A rounded dark band inset from the page edges — used for the "everything you need" style blocks. */
export function DarkBand({ children, id, className }: { children: ReactNode; id?: string; className?: string }) {
    return (
        <section id={id} className={cx('px-3 sm:px-5', id && 'scroll-mt-24', className)}>
            <div className="relative isolate mx-auto max-w-[88rem] overflow-hidden rounded-[32px] bg-ink py-20 text-white sm:rounded-[40px] sm:py-28">
                <div aria-hidden="true" className="absolute -right-24 -top-24 -z-10 h-80 w-80 rounded-full bg-brand/25 blur-3xl" />
                <div aria-hidden="true" className="absolute -bottom-32 -left-24 -z-10 h-80 w-80 rounded-full bg-sun/10 blur-3xl" />
                <Container>{children}</Container>
            </div>
        </section>
    );
}

export function Eyebrow({ children, dark }: { children: ReactNode; dark?: boolean }) {
    return (
        <p className={cx(
            'inline-flex items-center gap-2 rounded-full px-3 py-1 text-[13px] font-semibold',
            dark ? 'bg-white/10 text-white ring-1 ring-inset ring-white/15' : 'bg-white text-ink ring-1 ring-inset ring-slate-200',
        )}>
            <span className="h-1.5 w-1.5 rounded-full bg-sun" aria-hidden="true" />
            {children}
        </p>
    );
}

export function SectionHeader({
    eyebrow, title, lead, align = 'left', dark, action, as: Heading = 'h2', className,
}: {
    eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode; align?: 'left' | 'center'; dark?: boolean;
    action?: ReactNode; as?: 'h1' | 'h2'; className?: string;
}) {
    const centered = align === 'center';
    const body = (
        <div className={cx(centered ? 'mx-auto max-w-3xl text-center' : 'max-w-3xl')}>
            {eyebrow ? <Eyebrow dark={dark}>{eyebrow}</Eyebrow> : null}
            <Heading className={cx(
                'mt-4 text-balance font-display font-bold tracking-[-0.03em]',
                Heading === 'h1' ? 'text-4xl leading-[1.05] sm:text-5xl lg:text-6xl' : 'text-3xl leading-[1.1] sm:text-4xl lg:text-[2.75rem]',
                dark ? 'text-white' : 'text-ink',
            )}>
                {title}
            </Heading>
            {lead ? <p className={cx('mt-5 text-pretty text-lg leading-8', dark ? 'text-slate-300' : 'text-slate-600', centered && 'mx-auto max-w-2xl')}>{lead}</p> : null}
        </div>
    );
    if (!action) return <div className={className}>{body}</div>;
    return (
        <div className={cx('flex flex-col gap-6 sm:flex-row sm:items-end sm:justify-between', className)}>
            {body}
            <div className="shrink-0">{action}</div>
        </div>
    );
}

type ButtonVariant = 'primary' | 'accent' | 'secondary' | 'light' | 'outline-light' | 'link';
const buttonClass: Record<ButtonVariant, string> = {
    primary: 'bg-ink text-white shadow-lg shadow-ink/15 hover:bg-ink-soft',
    accent: 'bg-sun text-ink shadow-lg shadow-amber-500/20 hover:bg-[#ffc824]',
    secondary: 'bg-white text-ink ring-1 ring-inset ring-slate-300 hover:bg-slate-50 hover:ring-slate-400',
    light: 'bg-white text-ink hover:bg-sun-soft',
    'outline-light': 'text-white ring-1 ring-inset ring-white/30 hover:bg-white/10',
    link: 'px-0! text-brand-strong hover:text-brand-deep',
};
/** The round arrow chip at the end of filled buttons — the family's signature button. */
const bubbleClass: Partial<Record<ButtonVariant, string>> = {
    primary: 'bg-sun text-ink',
    accent: 'bg-ink text-sun',
    light: 'bg-ink text-white',
    secondary: 'bg-ink text-white',
    'outline-light': 'bg-white text-ink',
};

export function ArrowBubble({ className }: { className?: string }) {
    return (
        <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full transition-transform group-hover:translate-x-0.5', className)} aria-hidden="true">
            <ArrowRight className="h-4 w-4" strokeWidth={2.5} />
        </span>
    );
}

export function buttonClasses(variant: ButtonVariant = 'primary', size: 'sm' | 'md' | 'lg' = 'md', bubble = false) {
    const sizing = size === 'lg'
        ? cx('h-14 text-base', bubble ? 'pl-7 pr-2.5' : 'px-7')
        : size === 'sm' ? cx('h-10 text-sm', bubble ? 'pl-4 pr-1.5' : 'px-4') : cx('h-12 text-[15px]', bubble ? 'pl-6 pr-2' : 'px-6');
    return cx(
        'group inline-flex items-center justify-center gap-3 whitespace-nowrap rounded-full font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-strong focus-visible:ring-offset-2 disabled:opacity-50',
        variant !== 'link' && sizing,
        variant === 'link' && 'gap-1.5 text-[15px]',
        buttonClass[variant],
    );
}

export function Button({
    href, variant = 'primary', size = 'md', arrow, className, children, ...rest
}: {
    href: string; variant?: ButtonVariant; size?: 'sm' | 'md' | 'lg'; arrow?: boolean; className?: string; children: ReactNode;
} & Omit<ComponentProps<typeof Link>, 'href' | 'className' | 'children'>) {
    const bubble = !!arrow && variant !== 'link';
    return (
        <Link href={href} className={cx(buttonClasses(variant, size, bubble), className)} {...rest}>
            {children}
            {bubble ? <ArrowBubble className={cx(bubbleClass[variant], size === 'sm' && 'h-7 w-7')} />
                : arrow ? <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" /> : null}
        </Link>
    );
}

export function CtaPair({
    primaryLabel = 'Start free', primaryHref = '/register', secondaryLabel, secondaryHref, dark, className,
}: { primaryLabel?: string; primaryHref?: string; secondaryLabel?: string; secondaryHref?: string; dark?: boolean; className?: string }) {
    return (
        <div className={cx('flex flex-col gap-3 sm:flex-row sm:items-center', className)}>
            <Button href={primaryHref} variant={dark ? 'accent' : 'primary'} size="lg" arrow>{primaryLabel}</Button>
            {secondaryLabel && secondaryHref ? <Button href={secondaryHref} variant={dark ? 'outline-light' : 'secondary'} size="lg">{secondaryLabel}</Button> : null}
        </div>
    );
}

export function Card({ className, children, interactive }: { className?: string; children: ReactNode; interactive?: boolean }) {
    return (
        <div className={cx('rounded-[28px] border border-slate-200/80 bg-white p-6 sm:p-7', interactive && 'transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-16px_rgba(11,27,51,0.22)]', className)}>
            {children}
        </div>
    );
}

export function IconTile({ icon: Icon, tone = 'brand', className }: { icon: LucideIcon; tone?: 'brand' | 'dark' | 'gold'; className?: string }) {
    const tones = {
        brand: 'bg-brand-soft text-brand-strong ring-brand-wash/60',
        dark: 'bg-white/10 text-brand-wash ring-white/10',
        gold: 'bg-amber-50 text-amber-700 ring-amber-100',
    };
    return (
        <span className={cx('grid h-12 w-12 shrink-0 place-items-center rounded-full ring-1 ring-inset', tones[tone], className)}>
            <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
    );
}

/** Icon + title + copy, optional link. The standard feature block. */
export function FeatureCard({ icon, title, children, href, linkLabel = 'Learn more', dark }: {
    icon: LucideIcon; title: ReactNode; children: ReactNode; href?: string; linkLabel?: string; dark?: boolean;
}) {
    const inner = (
        <>
            <IconTile icon={icon} tone={dark ? 'dark' : 'brand'} />
            <h3 className={cx('mt-5 font-display text-xl font-bold tracking-tight', dark ? 'text-white' : 'text-ink')}>{title}</h3>
            <div className={cx('mt-2 text-[15px] leading-7', dark ? 'text-slate-300' : 'text-slate-600')}>{children}</div>
            {href ? (
                <span className={cx('mt-auto inline-flex items-center gap-1 pt-5 text-sm font-semibold', dark ? 'text-sun' : 'text-brand-strong')}>
                    {linkLabel}<ChevronRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
                </span>
            ) : null}
        </>
    );
    const surface = dark ? 'rounded-[28px] border border-white/10 bg-white/[0.04] p-6 sm:p-7' : 'rounded-[28px] border border-slate-200/80 bg-white p-6 sm:p-7';
    if (href) {
        return <Link href={href} className={cx('group flex h-full flex-col transition hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-16px_rgba(11,27,51,0.22)]', surface)}>{inner}</Link>;
    }
    return <div className={cx('flex h-full flex-col', surface)}>{inner}</div>;
}

export function CheckList({ items, dark, className }: { items: ReactNode[]; dark?: boolean; className?: string }) {
    return (
        <ul className={cx('space-y-3', className)}>
            {items.map((item, i) => (
                <li key={i} className={cx('flex gap-3 text-[15px] leading-6', dark ? 'text-slate-200' : 'text-slate-700')}>
                    <span className={cx('mt-0.5 grid h-5 w-5 shrink-0 place-items-center rounded-full', dark ? 'bg-white/10 text-sun' : 'bg-brand-soft text-brand-strong')}>
                        <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" />
                    </span>
                    <span>{item}</span>
                </li>
            ))}
        </ul>
    );
}

export type Crumb = { name: string; href?: string };
export function Breadcrumbs({ items }: { items: Crumb[] }) {
    return (
        <nav aria-label="Breadcrumb" className="text-sm text-slate-500">
            <ol className="flex flex-wrap items-center gap-1.5">
                {items.map((item, i) => (
                    <li key={item.name} className="flex items-center gap-1.5">
                        {i > 0 ? <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" /> : null}
                        {item.href ? <Link href={item.href} className="inline-flex min-h-11 items-center hover:text-ink">{item.name}</Link> : <span aria-current="page" className="font-medium text-slate-700">{item.name}</span>}
                    </li>
                ))}
            </ol>
        </nav>
    );
}

/** Soft organic shapes behind hero bands — the family "wash" look, tinted with the product accent. */
export function BrandBlobs({ subtle }: { subtle?: boolean }) {
    return (
        <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
            <svg viewBox="0 0 1440 900" preserveAspectRatio="xMidYMid slice" className="h-full w-full">
                <path className={subtle ? 'fill-brand-soft' : 'fill-brand-wash'} opacity={subtle ? 1 : 0.75} d="M-80 120C120 40 300 220 520 160S880-40 1080 60s300 260 440 180V-80H-80Z" />
                <path className="fill-brand-soft" opacity={subtle ? 0.6 : 1} d="M980 900c40-160 180-260 320-300s200-60 220-180v480Z" />
                <path className="fill-sun-soft" opacity={subtle ? 0.7 : 0.9} d="M1160 120c90-40 210 0 250 90s-10 200-110 220-200-30-220-120 0-150 80-190Z" />
                {subtle ? null : <path className="fill-brand-soft" d="M-60 640c120-60 260-20 330 80s60 220-60 260H-60Z" />}
            </svg>
        </div>
    );
}

/** Header band for inner marketing pages: breadcrumb, eyebrow, H1, lead, actions, optional media. */
export function PageHero({ eyebrow, title, lead, crumbs, actions, media, align = 'left', children }: {
    eyebrow?: ReactNode; title: ReactNode; lead?: ReactNode; crumbs?: Crumb[]; actions?: ReactNode; media?: ReactNode; align?: 'left' | 'center'; children?: ReactNode;
}) {
    const centered = align === 'center' && !media;
    return (
        <section data-hero className="relative isolate overflow-hidden bg-[#fff8f3]">
            <BrandBlobs subtle />
            <Container className={cx('pb-16 pt-10 sm:pb-20 sm:pt-14', media ? 'lg:pb-24' : undefined)}>
                {crumbs ? <Breadcrumbs items={crumbs} /> : null}
                <div className={cx(media ? 'mt-8 grid grid-cols-1 items-center gap-12 lg:grid-cols-[1fr_1.05fr]' : 'mt-8')}>
                    <div className={cx('min-w-0', centered && 'mx-auto max-w-3xl text-center')}>
                        <SectionHeader as="h1" eyebrow={eyebrow} title={title} lead={lead} align={centered ? 'center' : 'left'} />
                        {actions ? <div className={cx('mt-9', centered && 'flex justify-center')}>{actions}</div> : null}
                        {children}
                    </div>
                    {media ? <div className="min-w-0">{media}</div> : null}
                </div>
            </Container>
        </section>
    );
}

/** A framed product screenshot with subtle browser or phone chrome. */
export function Screenshot({ src, alt, width, height, chrome = 'browser', url, priority, className, sizes }: {
    src: string; alt: string; width: number; height: number; chrome?: 'browser' | 'phone' | 'none'; url?: string; priority?: boolean; className?: string; sizes?: string;
}) {
    const img = <Image src={src} alt={alt} width={width} height={height} priority={priority} sizes={sizes ?? (chrome === 'phone' ? '300px' : '(min-width: 1024px) 600px, 100vw')} className="block h-auto w-full" />;
    if (chrome === 'none') return <div className={cx('overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-xl shadow-ink/10', className)}>{img}</div>;
    if (chrome === 'phone') {
        return (
            <div className={cx('mx-auto w-full max-w-[290px] rounded-[2.4rem] border border-slate-800 bg-slate-900 p-2.5 shadow-2xl shadow-slate-900/25', className)}>
                <div className="overflow-hidden rounded-[1.9rem] bg-white">{img}</div>
            </div>
        );
    }
    return (
        <div className={cx('overflow-hidden rounded-[24px] border border-slate-200 bg-white shadow-2xl shadow-ink/10 ring-1 ring-ink/5', className)}>
            <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-4 py-2.5">
                <span className="flex gap-1.5" aria-hidden="true">
                    <span className="h-2.5 w-2.5 rounded-full bg-slate-300" /><span className="h-2.5 w-2.5 rounded-full bg-slate-300" /><span className="h-2.5 w-2.5 rounded-full bg-slate-300" />
                </span>
                {url ? <span className="mx-auto truncate rounded-md bg-white px-3 py-0.5 text-xs text-slate-500 ring-1 ring-slate-200">{url}</span> : null}
            </div>
            {img}
        </div>
    );
}

/** Soft tinted stage behind phone-sized screenshots so they sit evenly next to copy. */
export function MediaPanel({ children, className }: { children: ReactNode; className?: string }) {
    return (
        <div className={cx('relative isolate overflow-hidden rounded-[32px] bg-brand-soft px-6 py-10 sm:px-10 sm:py-12', className)}>
            <div aria-hidden="true" className="absolute -right-16 -top-16 -z-10 h-56 w-56 rounded-full bg-sun-soft" />
            <div aria-hidden="true" className="absolute -bottom-20 -left-10 -z-10 h-56 w-56 rounded-full bg-white/60" />
            {children}
        </div>
    );
}

/** Alternating text + media row used to walk through the product. */
export function ShowcaseRow({ eyebrow, title, children, bullets, link, media, reverse, id }: {
    eyebrow?: ReactNode; title: ReactNode; children: ReactNode; bullets?: ReactNode[]; link?: { href: string; label: string }; media: ReactNode; reverse?: boolean; id?: string;
}) {
    return (
        <div id={id} className={cx('grid grid-cols-1 items-center gap-10 lg:grid-cols-2 lg:gap-20', id && 'scroll-mt-28')}>
            <div className={cx('min-w-0', reverse && 'lg:order-2')}>
                {eyebrow ? <Eyebrow>{eyebrow}</Eyebrow> : null}
                <h3 className="mt-4 text-balance font-display text-2xl font-bold tracking-[-0.03em] text-ink sm:text-[2rem] sm:leading-tight">{title}</h3>
                <div className="mt-4 text-base leading-7 text-slate-600 sm:text-lg sm:leading-8">{children}</div>
                {bullets ? <CheckList items={bullets} className="mt-6" /> : null}
                {link ? <Button href={link.href} variant="link" arrow className="mt-7">{link.label}</Button> : null}
            </div>
            <div className={cx('min-w-0', reverse && 'lg:order-1')}>{media}</div>
        </div>
    );
}

export function Stat({ value, label, dark }: { value: ReactNode; label: ReactNode; dark?: boolean }) {
    return (
        <div>
            <p className={cx('font-display text-3xl font-bold tracking-tight sm:text-4xl', dark ? 'text-white' : 'text-ink')}>{value}</p>
            <p className={cx('mt-1 text-sm', dark ? 'text-slate-400' : 'text-slate-500')}>{label}</p>
        </div>
    );
}

/** Closing call-to-action band used at the end of every page. */
export function ClosingCta({
    title = 'Start your free khata today',
    lead = 'Customer and supplier khata, reminders with a UPI link, GST invoices and stock — on phone and web.',
    secondaryLabel = 'See pricing', secondaryHref = '/pricing', note = 'Free to start · No card needed · Works on phone and web',
}: { title?: ReactNode; lead?: ReactNode; secondaryLabel?: string; secondaryHref?: string; note?: string }) {
    return (
        <section className="relative isolate overflow-hidden bg-white py-20 sm:py-28">
            <svg aria-hidden="true" viewBox="0 0 200 200" className="absolute -bottom-16 -left-16 -z-10 h-64 w-64 text-brand-soft sm:h-80 sm:w-80">
                <path fill="currentColor" d="M44.7,-58.2C57.3,-47.4,66.4,-33.2,70.4,-17.4C74.5,-1.6,73.4,15.8,65.6,29.4C57.8,43,43.2,52.8,27.4,59.9C11.6,67,-5.4,71.5,-22.5,68C-39.6,64.5,-56.8,53,-65.4,37C-74,21,-74,0.5,-68.4,-17.4C-62.8,-35.3,-51.7,-50.6,-37.6,-61.3C-23.5,-72,-11.7,-78,2.3,-80.7C16.3,-83.4,32.1,-69,44.7,-58.2Z" transform="translate(100 100)" />
            </svg>
            <svg aria-hidden="true" viewBox="0 0 200 200" className="absolute -right-20 -top-10 -z-10 h-72 w-72 text-sun-soft sm:h-96 sm:w-96">
                <path fill="currentColor" d="M39.9,-51.6C51.3,-41.7,59.5,-28.3,63.5,-13.3C67.5,1.7,67.3,18.3,60,31.1C52.7,43.9,38.3,52.8,22.9,58.9C7.5,65,-8.9,68.3,-24.4,64.1C-39.9,59.9,-54.5,48.2,-62.6,33C-70.7,17.8,-72.3,-0.9,-66.6,-16.7C-60.9,-32.5,-47.9,-45.4,-33.9,-54.8C-19.9,-64.2,-5,-70.1,8.5,-80.2C22,-90.3,28.5,-61.5,39.9,-51.6Z" transform="translate(100 100)" />
            </svg>
            <Container className="text-center">
                <h2 className="mx-auto max-w-3xl text-balance font-display text-3xl font-bold tracking-[-0.03em] text-ink sm:text-4xl lg:text-5xl">{title}</h2>
                <p className="mx-auto mt-5 max-w-xl text-pretty text-lg leading-8 text-slate-600">{lead}</p>
                <div className="mt-10 flex flex-col items-center justify-center gap-3 sm:flex-row">
                    <Button href="/register" variant="accent" size="lg" arrow>Start free</Button>
                    {secondaryLabel && secondaryHref ? <Button href={secondaryHref} variant="secondary" size="lg">{secondaryLabel}</Button> : null}
                </div>
                {note ? <p className="mt-6 text-sm text-slate-500">{note}</p> : null}
            </Container>
        </section>
    );
}

/** Shared shell for legal pages: consistent header and a comfortable reading column. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
    return (
        <div className="bg-white">
            <header className="border-b border-slate-200/70 bg-gradient-to-b from-[#fff8f3] to-white">
                <Container className="pb-12 pt-10 sm:pb-14 sm:pt-14">
                    <Breadcrumbs items={[{ name: 'Home', href: '/' }, { name: title }]} />
                    <h1 className="mt-8 font-display text-4xl font-bold tracking-[-0.035em] text-ink sm:text-5xl">{title}</h1>
                    <p className="mt-3 text-sm text-slate-500">Last updated {updated}</p>
                </Container>
            </header>
            <Container className="py-14 sm:py-16"><div className="prose-kada mx-auto max-w-3xl">{children}</div></Container>
        </div>
    );
}

/** Questions that open in place, with a + that turns into ×. Native <details>, so no JS. */
export function FaqList({ items, className }: { items: [string, ReactNode][]; className?: string }) {
    return (
        <div className={cx('divide-y divide-slate-200/80 rounded-[28px] border border-slate-200/80 bg-white', className)}>
            {items.map(([question, answer]) => (
                <details key={question} className="group px-6 py-1 sm:px-7 [&_summary::-webkit-details-marker]:hidden">
                    <summary className="flex min-h-16 cursor-pointer list-none items-center justify-between gap-4 py-4 font-display text-lg font-semibold text-ink">
                        {question}
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong transition-transform duration-200 group-open:rotate-45" aria-hidden="true">
                            <Plus className="h-4 w-4" strokeWidth={2.5} />
                        </span>
                    </summary>
                    <div className="-mt-1 pb-5 pr-12 text-[15px] leading-7 text-slate-600">{answer}</div>
                </details>
            ))}
        </div>
    );
}

/** Numbered steps joined by a line on wide screens. */
export function Steps({ items, dark, className }: { items: { title: string; body: ReactNode }[]; dark?: boolean; className?: string }) {
    return (
        <ol className={cx('relative grid gap-8 md:gap-6', items.length === 4 ? 'md:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3', className)}>
            <span aria-hidden="true" className={cx('absolute left-6 right-6 top-6 hidden h-px md:block', items.length === 4 && 'md:hidden lg:block', dark ? 'bg-white/15' : 'bg-gradient-to-r from-brand-wash via-brand-wash to-transparent')} />
            {items.map(({ title, body }, i) => (
                <li key={title} className="relative">
                    <span className={cx('relative grid h-12 w-12 place-items-center rounded-full font-display text-lg font-bold ring-8', dark ? 'bg-sun text-ink ring-ink' : 'bg-ink text-sun ring-white')}>{i + 1}</span>
                    <h3 className={cx('mt-5 font-display text-xl font-bold tracking-tight', dark ? 'text-white' : 'text-ink')}>{title}</h3>
                    <p className={cx('mt-2 text-[15px] leading-7', dark ? 'text-slate-300' : 'text-slate-600')}>{body}</p>
                </li>
            ))}
        </ol>
    );
}

export function JsonLd({ data }: { data: unknown }) {
    return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data).replace(/</g, '\\u003c') }} />;
}
