'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, ChevronRight } from 'lucide-react';

/** Shared pieces of the dashboard, matching the mobile app's widgets. */

export const pageTitle = 'font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white';
export const brandBtn = 'fill-brand inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-2xl px-4 text-sm font-semibold transition disabled:opacity-50';
export const inkBtn = 'fill-ink inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-2xl px-4 text-sm font-semibold transition disabled:opacity-50';
export const softBtn = 'inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-2xl bg-panel px-4 text-sm font-semibold text-ink transition hover:bg-slate-100 disabled:opacity-50 dark:text-white dark:hover:bg-white/10';
export const searchField = 'h-11 w-full rounded-2xl border border-transparent bg-panel pl-10 pr-3 text-sm text-ink outline-none transition placeholder:text-slate-500 focus:border-brand focus:ring-2 focus:ring-brand/20 dark:text-white';

export function Spinner() {
    return <div className="flex justify-center p-16"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand dark:border-white/15 dark:border-t-brand-strong" role="status" aria-label="Loading" /></div>;
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
    return (
        <div className="panel p-8 text-center" role="alert">
            <p className="text-sm text-red-600">{message}</p>
            <button type="button" onClick={onRetry} className={`${softBtn} mt-4 !bg-slate-100 dark:!bg-white/10`}>Try again</button>
        </div>
    );
}

export function EmptyState({ icon: Icon, title, body, children }: { icon: React.ElementType; title: string; body?: string; children?: React.ReactNode }) {
    return (
        <div className="mx-auto max-w-sm px-6 py-14 text-center">
            <span className="mx-auto grid h-14 w-14 place-items-center rounded-[22px] bg-brand-soft text-brand-strong"><Icon className="h-6 w-6" aria-hidden="true" /></span>
            <p className="mt-4 font-semibold text-ink dark:text-white">{title}</p>
            {body && <p className="mt-1 text-sm text-slate-500">{body}</p>}
            {children && <div className="mt-5">{children}</div>}
        </div>
    );
}

/** The mobile app's avatar: initials in one of six hues picked from the name. */
const HUES = ['#c4532b', '#2563eb', '#0f766e', '#7c3aed', '#b45309', '#be185d'];
export const initials = (name?: string | null) => (name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((w) => Array.from(w)[0]).join('').toUpperCase() || '?';
export function Avatar({ name, entry }: { name?: string | null; entry?: 'credit' | 'payment' }) {
    const hue = HUES[Array.from({ length: (name || '').length }, (_, i) => (name || '').charCodeAt(i)).reduce((x, y) => x + y, 0) % HUES.length];
    return (
        <span aria-hidden="true" className="avatar relative grid h-11 w-11 shrink-0 place-items-center rounded-full text-[15px] font-bold" style={{ '--hue': hue } as React.CSSProperties}>
            {initials(name)}
            {entry && <span className={`absolute -bottom-0.5 -right-0.5 grid h-[18px] w-[18px] place-items-center rounded-full border-2 border-panel text-white ${entry === 'payment' ? 'bg-[#14744a]' : 'bg-[#bf2b2b]'}`}>{entry === 'payment' ? <ArrowDownLeft className="h-2.5 w-2.5" strokeWidth={3.5} /> : <ArrowUpRight className="h-2.5 w-2.5" strokeWidth={3.5} />}</span>}
        </span>
    );
}

/** A formatted amount with its paise set smaller, as the app shows headline balances. */
export function Amount({ children }: { children: string }) {
    const [, whole, cents] = /^(.*?)([.,]\d{2,3})$/.exec(children) ?? [null, children, ''];
    return <span className="tabular-nums">{whole}{cents && <span className="text-[0.62em] text-white/70">{cents}</span>}</span>;
}

/** The ink balance card at the top of a section or a record. */
export function Hero({ label, value, pill, party, partyHeading: PartyHeading = 'h1', actions, figures, children, trailing }: {
    label?: string; value?: string; pill?: React.ReactNode; party?: { name: string; phone?: string | null }; trailing?: React.ReactNode;
    /** The page already has its own h1 (Settings): show the name as a section heading instead. */
    partyHeading?: 'h1' | 'h2';
    figures?: { label: string; value: string; tone?: string }[]; actions?: React.ReactNode; children?: React.ReactNode;
}) {
    return (
        <section className="ink-card p-5 sm:p-6" aria-label={party?.name ?? label}>
            {party && (
                <div className={`flex items-center gap-3 ${label ? 'mb-5' : ''}`}>
                    <span aria-hidden="true" className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-white/15 font-bold">{initials(party.name)}</span>
                    <div className="min-w-0"><PartyHeading className="break-words text-[17px] font-semibold leading-snug !text-white">{party.name}</PartyHeading><p className="truncate text-sm text-white/75">{party.phone || 'No phone number'}</p></div>
                </div>
            )}
            {label && <div className="flex items-start justify-between gap-3"><p className="text-[15px] text-white/75">{label}</p>{trailing}</div>}
            {value !== undefined && <p className="mt-0.5 break-words font-display text-[clamp(1.75rem,8vw,2.5rem)] font-bold leading-tight tracking-tight sm:text-[44px]"><Amount>{value}</Amount></p>}
            {pill && <div className="mt-2 flex flex-wrap gap-2">{pill}</div>}
            {children}
            {figures && (
                <dl className="mt-4 grid grid-cols-2 divide-x divide-white/10 rounded-[18px] bg-white/10 py-3">
                    {figures.map((f) => <div key={f.label} className="min-w-0 px-4"><dt className="break-words text-[13px] text-white/85">{f.label}</dt><dd className={`[overflow-wrap:anywhere] text-[15px] font-bold tabular-nums ${f.tone ?? 'text-white'}`}>{f.value}</dd></div>)}
                </dl>
            )}
            {actions && <div className="mt-5 flex justify-around gap-2">{actions}</div>}
        </section>
    );
}
export const HERO_CREDIT = 'text-[#ffb4ad]';
export const HERO_PAYMENT = 'text-[#8fe0b1]';
export function HeroPill({ children, tone = 'text-white' }: { children: React.ReactNode; tone?: string }) {
    return <span className={`inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-[13px] font-semibold ${tone}`}>{children}</span>;
}

/** Round button with its label below; white on ink inside a Hero. */
export function RoundAction({ icon: Icon, label, tone = '', onInk, href, onClick }: { icon: React.ElementType; label: string; tone?: string; onInk?: boolean; href?: string; onClick?: () => void }) {
    const cls = `group flex min-w-16 flex-col items-center gap-2 rounded-2xl py-1 text-[13px] font-semibold ${onInk ? 'text-white' : 'text-ink dark:text-white'}`;
    const inner = <><span aria-hidden="true" className={`grid place-items-center rounded-full transition ${onInk ? 'h-12 w-12 bg-white/15 group-hover:bg-white/25' : 'h-14 w-14 bg-panel group-hover:bg-slate-100 sm:h-[60px] sm:w-[60px] dark:group-hover:bg-white/10'}`}><Icon className={`h-5 w-5 ${tone}`} /></span>{label}</>;
    if (!href) return <button type="button" onClick={onClick} className={cls}>{inner}</button>;
    return /^(\/)/.test(href) ? <Link href={href} className={cls}>{inner}</Link> : <a href={href} className={cls}>{inner}</a>;
}

/** Whole days from today to a YYYY-MM-DD due date: "Overdue 6 days", "Due today", "Due in 2 days". */
export function dueStatus(dueDate?: string | null) {
    if (!dueDate) return null;
    const days = Math.round((Date.parse(dueDate) - Date.parse(new Date().toLocaleDateString('en-CA'))) / 86400000);
    if (Number.isNaN(days)) return null;
    const n = Math.abs(days), unit = n === 1 ? 'day' : 'days';
    return { days, overdue: days < 0, label: days < 0 ? `Overdue ${n} ${unit}` : days === 0 ? 'Due today' : `Due in ${n} ${unit}` };
}
export function Chip({ children, tone = 'neutral' }: { children: React.ReactNode; tone?: 'alert' | 'warn' | 'neutral' }) {
    const tones = { alert: 'bg-red-600/10 text-red-600', warn: 'bg-amber-600/10 text-amber-600', neutral: 'bg-slate-500/10 text-slate-600' };
    return <span className={`inline-block whitespace-nowrap rounded-md px-1.5 py-0.5 text-[11px] font-bold leading-4 ${tones[tone]}`}>{children}</span>;
}
export function DueChip({ date }: { date?: string | null }) {
    const due = dueStatus(date);
    return due && <Chip tone={due.overdue ? 'alert' : due.days <= 3 ? 'warn' : 'neutral'}>{due.label}</Chip>;
}

/** Rounded square behind a row's icon. */
export function IconTile({ icon: Icon, tone = 'bg-slate-500/10 text-slate-600' }: { icon: React.ElementType; tone?: string }) {
    return <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${tone}`}><Icon className="h-5 w-5" /></span>;
}
export const BRAND_TILE = 'bg-brand-soft text-brand-strong';

/** Title above a panel. */
export function SectionHeader({ title, count, children }: { title: string; count?: number; children?: React.ReactNode }) {
    return (
        <div className="flex min-h-11 items-center justify-between gap-3 px-1">
            <h2 className="font-display text-[17px] font-bold tracking-tight text-ink dark:text-white">{title}</h2>
            {count !== undefined && <span className="rounded-full bg-slate-500/10 px-2 py-0.5 text-xs font-bold text-slate-600">{count}</span>}
            {children}
        </div>
    );
}

const rowCls = 'flex min-h-[60px] w-full items-center gap-3 px-4 py-2.5 text-left transition enabled:hover:bg-slate-50 dark:enabled:hover:bg-white/5';
/** A row inside `panel rows`. */
export function Row({ leading, title, sub, trailing, href, onClick, chevron }: {
    leading?: React.ReactNode; title: React.ReactNode; sub?: React.ReactNode; trailing?: React.ReactNode; href?: string; onClick?: () => void; chevron?: boolean;
}) {
    const inner = <>
        {leading}
        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold text-ink dark:text-white">{title}</span>{sub && <span className="block truncate text-[13px] text-slate-500">{sub}</span>}</span>
        {trailing}
        {chevron && <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />}
    </>;
    return <li>{href ? <Link href={href} className={`${rowCls} hover:bg-slate-50 dark:hover:bg-white/5`}>{inner}</Link> : onClick ? <button type="button" onClick={onClick} className={rowCls}>{inner}</button> : <div className={rowCls}>{inner}</div>}</li>;
}

export const isPayment = (type: string) => type === 'PAYMENT' || type === 'DEBIT';
/** "Today", "Yesterday" or "Fri, 18 Dec". */
export function dayLabel(value: string | Date) {
    const d = new Date(value), today = new Date();
    const diff = Math.round((new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime() - new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
}
/** Entries under a heading per day, keeping the order given. */
export function DayGroups<T extends { id: string; date: string }>({ entries, children }: { entries: T[]; children: (entry: T) => React.ReactNode }) {
    const groups: { label: string; items: T[] }[] = [];
    for (const e of entries) {
        const label = dayLabel(e.date);
        if (groups.at(-1)?.label !== label) groups.push({ label, items: [] });
        groups.at(-1)!.items.push(e);
    }
    return <div className="space-y-4">{groups.map((g, i) => <section key={`${g.label}-${i}`}><h3 className="px-1 pb-2 text-[13px] font-semibold text-slate-500">{g.label}</h3><ul className="panel rows">{g.items.map((e) => children(e))}</ul></section>)}</div>;
}

export type LedgerEntry = { customerRemoved?: boolean; id: string; type: string; amount: number; description?: string | null; date: string; customerId?: string; customer?: { id?: string; name?: string | null; phoneNumber?: string | null } | null; reversedBy?: string; reversalOf?: string };
export const entryTime = (date: string) => new Date(date).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
export const entryNote = (e: { reversedBy?: string; reversalOf?: string }) => e.reversedBy ? ' · Undone' : e.reversalOf ? ' · Reversal' : '';
export function EntryAmount({ payment, undone, children }: { payment: boolean; undone?: boolean; children: string }) {
    return <span className={`shrink-0 text-[15px] font-bold tabular-nums ${undone ? 'text-slate-500 line-through' : payment ? 'text-emerald-600' : 'text-red-600'}`}>{payment && !undone ? '+' : ''}{children}</span>;
}
/** One khata entry in a list across customers. */
export function EntryRow({ entry: e, money, onOpen, selected, when = entryTime(e.date) }: { entry: LedgerEntry; money: (n: number) => string; onOpen: (customerId: string) => void; selected?: boolean; when?: string }) {
    const payment = isPayment(e.type);
    const id = e.customerRemoved ? null : e.customer?.id || e.customerId;
    return (
        <li className={selected ? 'lg:bg-brand-soft' : ''}>
            <button type="button" disabled={!id || !e.customer} onClick={() => id && onOpen(id)} aria-current={selected ? 'true' : undefined} className={rowCls}>
                <Avatar name={e.customer?.name} entry={payment ? 'payment' : 'credit'} />
                <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold text-ink dark:text-white">{e.customerRemoved ? 'Removed customer' : e.customer?.name || 'Customer unavailable'}</span><span className="block truncate text-[13px] text-slate-500">{e.description || (payment ? 'Payment received' : 'Credit given')} · {when}{entryNote(e)}</span></span>
                <EntryAmount payment={payment} undone={!!e.reversedBy || !!e.reversalOf}>{money(Number(e.amount))}</EntryAmount>
            </button>
        </li>
    );
}

/** Credit beside collections for each day, drawn like the app's chart. */
export function DayBars({ days, money }: { days: { key: string; label: string; title: string; credit: number; payment: number; now?: boolean }[]; money: (n: number) => string }) {
    const max = Math.max(1, ...days.flatMap((d) => [d.credit, d.payment]));
    const bar = (v: number, color: string) => <span className="relative block h-full w-2 overflow-hidden rounded-full bg-slate-500/10"><span className={`absolute inset-x-0 bottom-0 rounded-full ${color}`} style={{ height: v ? `${Math.max(7, (v / max) * 100)}%` : 0 }} /></span>;
    return (
        <ol aria-label="Daily credit and collections" tabIndex={0} className="flex justify-between gap-1 overflow-x-auto pb-2">
            {days.map((d) => (
                <li key={d.key} title={`${d.title}: ${money(d.credit)} given, ${money(d.payment)} collected`} className="flex min-w-7 flex-1 flex-col items-center gap-2">
                    <span className="sr-only">{d.title}: {money(d.credit)} given, {money(d.payment)} collected</span>
                    <span aria-hidden="true" className="flex h-28 gap-1">{bar(d.credit, 'bg-[#bf2b2b] dark:bg-red-600')}{bar(d.payment, 'bg-[#14744a] dark:bg-emerald-600')}</span>
                    <span aria-hidden="true" className={`text-xs ${d.now ? 'font-bold text-ink dark:text-white' : 'text-slate-500'}`}>{d.label}</span>
                </li>
            ))}
        </ol>
    );
}
export function Legend({ items }: { items: { label: string; kind: 'credit' | 'payment' }[] }) {
    return <p className="flex flex-wrap gap-x-4 gap-y-1 text-[13px] font-medium text-slate-600">{items.map((i) => <span key={i.label} className="flex items-center gap-1.5"><span aria-hidden="true" className={`h-2 w-2 rounded-full ${i.kind === 'credit' ? 'bg-[#bf2b2b] dark:bg-red-600' : 'bg-[#14744a] dark:bg-emerald-600'}`} />{i.label}</span>)}</p>;
}

/** Filter pills; the chosen one is ink. Scrolls sideways when they do not fit. */
export function Pills<T extends string>({ label, value, onChange, options }: { label: string; value: T; onChange: (v: T) => void; options: { id: T; label: string; count?: number }[] }) {
    return (
        <div className="scrollbar-hide -mx-1 flex gap-1.5 overflow-x-auto px-1 py-0.5" role="group" aria-label={label}>
            {options.map((o) => (
                <button key={o.id} type="button" aria-pressed={value === o.id} onClick={() => onChange(o.id)}
                    className={`shrink-0 rounded-full px-3.5 text-[13px] font-semibold transition ${value === o.id ? 'bg-ink text-white dark:bg-white dark:text-ink' : 'bg-panel text-slate-600 hover:text-ink dark:text-slate-300 dark:hover:text-white'}`}>
                    {o.label}{o.count !== undefined && <span className="ml-1 opacity-70">{o.count}</span>}
                </button>
            ))}
        </div>
    );
}

/** The two halves of a section, as in the app: Customers | Suppliers, Invoices | Items. */
export function SectionTabs({ items, label }: { label: string; items: { href: string; label: string }[] }) {
    const pathname = usePathname();
    return (
        <nav aria-label={label} className="flex rounded-2xl bg-slate-200/60 p-1 dark:bg-white/5">
            {items.map((i) => {
                const active = pathname.startsWith(i.href);
                return (
                    <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined}
                        className={`flex !min-h-10 flex-1 items-center justify-center rounded-xl px-4 text-sm font-semibold transition ${active ? 'bg-panel text-ink shadow-sm dark:bg-white/15 dark:text-white' : 'text-slate-600 hover:text-ink dark:text-slate-400 dark:hover:text-white'}`}>
                        {i.label}
                    </Link>
                );
            })}
        </nav>
    );
}
export const KHATA_TABS = [{ href: '/dashboard/customers', label: 'Customers' }, { href: '/dashboard/suppliers', label: 'Suppliers' }];
export const BILLING_TABS = [{ href: '/dashboard/invoices', label: 'Invoices' }, { href: '/dashboard/inventory', label: 'Items' }];

/** One row of a record list; highlighted while its record is open beside it. */
export function RecordRow({ href, selected, leading, title, sub, chips, value, note, valueTone = 'text-ink dark:text-white', noteTone = 'text-slate-500', struck }: {
    href: string; selected: boolean; leading?: React.ReactNode; title: string; sub?: string; chips?: React.ReactNode; value: string; note?: string; valueTone?: string; noteTone?: string; struck?: boolean;
}) {
    return (
        <li>
            <Link href={href} scroll={false} aria-current={selected ? 'true' : undefined}
                className={`flex items-center gap-3 rounded-[18px] px-3 py-3 transition ${selected ? 'lg:bg-brand-soft' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                {leading}
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink dark:text-white">{title}</span>
                    {sub && <span className="block truncate text-[13px] text-slate-500">{sub}</span>}
                    {chips && <span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">{chips}</span>}
                </span>
                <span className="shrink-0 text-right">
                    <span className={`block text-[15px] font-bold tabular-nums ${struck ? 'text-slate-500 line-through' : valueTone}`}>{value}</span>
                    {note && <span className={`block text-xs ${noteTone}`}>{note}</span>}
                </span>
            </Link>
        </li>
    );
}
