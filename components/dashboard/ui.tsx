'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/** Shared pieces of the dashboard, matching the mobile app's widgets. */

export const pageTitle = 'font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white';
export const brandBtn = 'fill-brand inline-flex h-11 shrink-0 items-center justify-center gap-1.5 rounded-2xl px-4 text-sm font-semibold transition disabled:opacity-50';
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

/** A round initial, tinted by where the balance stands. */
export function Avatar({ name, tone = 'neutral' }: { name?: string | null; tone?: 'credit' | 'payment' | 'neutral' }) {
    const tones = {
        credit: 'bg-red-50 text-red-700 dark:bg-red-500/15',
        payment: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15',
        neutral: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300',
    };
    return <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-base font-bold ${tones[tone]}`}>{(name || '?').trim().charAt(0).toUpperCase() || '?'}</span>;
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

/** The two halves of a section, as in the app: Customers | Suppliers, Invoices | Stock. */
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
export const BILLING_TABS = [{ href: '/dashboard/invoices', label: 'Invoices' }, { href: '/dashboard/inventory', label: 'Stock' }];

/** One row of a record list; highlighted while its record is open beside it. */
export function RecordRow({ href, selected, leading, title, sub, value, note, valueTone = 'text-ink dark:text-white', noteTone = 'text-slate-500', struck }: {
    href: string; selected: boolean; leading?: React.ReactNode; title: string; sub?: string; value: string; note?: string; valueTone?: string; noteTone?: string; struck?: boolean;
}) {
    return (
        <li>
            <Link href={href} scroll={false} aria-current={selected ? 'true' : undefined}
                className={`flex items-center gap-3 rounded-[18px] px-3 py-3 transition ${selected ? 'lg:bg-brand-soft' : 'hover:bg-slate-50 dark:hover:bg-white/5'}`}>
                {leading}
                <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-semibold text-ink dark:text-white">{title}</span>
                    {sub && <span className="block truncate text-[13px] text-slate-500">{sub}</span>}
                </span>
                <span className="shrink-0 text-right">
                    <span className={`block text-[15px] font-bold tabular-nums ${struck ? 'text-slate-400 line-through' : valueTone}`}>{value}</span>
                    {note && <span className={`block text-xs ${noteTone}`}>{note}</span>}
                </span>
            </Link>
        </li>
    );
}
