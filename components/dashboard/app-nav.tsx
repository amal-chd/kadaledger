'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    ArrowDownLeft, ArrowUpRight, BarChart3, CalendarCheck2, CreditCard, Ellipsis, FileText, House,
    Landmark, LifeBuoy, Plus, ReceiptText, Search, Settings, UserPlus, Users, Wallet,
} from 'lucide-react';
import GlassSheet from '@/components/ui/glass-sheet';
import { useQuickAdd } from '@/contexts/quick-add-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import GlobalSearch from '@/components/dashboard/global-search';
import { api } from '@/lib/client/api';
import { getDeviceTimeHeaders } from '@/lib/client-time';

type Item = { href: string; label: string; icon: typeof House; also?: string[] };

/** Same sections, names and order as the mobile app's side bar. */
const MAIN: Item[] = [
    { href: '/dashboard', label: 'Home', icon: House },
    { href: '/dashboard/customers', label: 'Khata', icon: Users, also: ['/dashboard/suppliers'] },
    { href: '/dashboard/invoices', label: 'Billing', icon: FileText, also: ['/dashboard/inventory'] },
    { href: '/dashboard/transactions', label: 'Entries', icon: ReceiptText },
    { href: '/dashboard/analytics', label: 'Reports', icon: BarChart3 },
    { href: '/dashboard/collections', label: 'Collections', icon: CalendarCheck2 },
    { href: '/dashboard/expenses', label: 'Expenses', icon: Wallet },
];
const BOOKS: Item[] = [
    { href: '/dashboard/gst', label: 'GST returns', icon: Landmark },
    { href: '/dashboard/banking', label: 'Bank accounts', icon: CreditCard },
];
const END: Item[] = [
    { href: '/dashboard/settings', label: 'Settings', icon: Settings },
    { href: '/resources', label: 'Help and guides', icon: LifeBuoy },
];
const PHONE = MAIN.slice(0, 4);

const under = (pathname: string, href: string) => pathname === href || pathname.startsWith(`${href}/`);
function isActive(pathname: string, item: Item) {
    if (item.href === '/dashboard') return pathname === item.href;
    return [item.href, ...(item.also ?? [])].some((h) => under(pathname, h));
}

/** How many customers are past their due date, for the badge on Collections. */
function useOverdueCount() {
    const { refreshTrigger } = useDataRefresh();
    const [count, setCount] = useState(0);
    useEffect(() => {
        api<{ customerSummary?: { overdueCount?: number } }>('/api/vendor/dashboard?view=home', { headers: getDeviceTimeHeaders() })
            .then((d) => setCount(d.customerSummary?.overdueCount ?? 0)).catch(() => undefined);
    }, [refreshTrigger]);
    return count;
}

/** Left of every page from 768px: an icon rail, then a labelled bar from 1280px. */
export function SideBar({ businessName, planLabel, expired }: { businessName?: string; planLabel: string; expired: boolean }) {
    const pathname = usePathname();
    const [more, setMore] = useState(false);
    const [search, setSearch] = useState(false);
    const overdue = useOverdueCount();
    const moreActive = [...BOOKS].some((i) => isActive(pathname, i));
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch(true); } };
        document.addEventListener('keydown', onKey);
        return () => document.removeEventListener('keydown', onKey);
    }, []);
    const item = (i: Item) => <SideItem key={i.href} item={i} active={isActive(pathname, i)} badge={i.href === '/dashboard/collections' ? overdue : 0} />;
    return (
        <aside aria-label="Dashboard" className="sticky top-0 z-30 hidden h-dvh w-[92px] shrink-0 flex-col border-r border-border px-2 pb-4 pt-4 print:hidden md:flex xl:w-[248px] xl:px-4">
            <Link href="/dashboard/settings" title={businessName} className="flex flex-col items-center gap-3 rounded-2xl p-1 xl:flex-row">
                <span aria-hidden="true" className="fill-brand grid h-11 w-11 shrink-0 place-items-center rounded-[14px] text-lg font-bold">{(businessName || 'K').trim().charAt(0).toUpperCase()}</span>
                <span className="sr-only min-w-0 xl:not-sr-only xl:block">
                    <span className="block truncate text-[15px] font-semibold text-ink dark:text-white">{businessName || 'Your business'}</span>
                    <span className={`block truncate text-xs ${expired ? 'text-red-600' : 'text-slate-500'}`}>{planLabel}</span>
                </span>
            </Link>
            <NewButton />
            <nav className="scrollbar-hide mt-3 min-h-0 flex-1 overflow-y-auto" aria-label="Sections">
                <button type="button" onClick={() => setSearch(true)} title="Find a customer (⌘K)" className={`${sideItem(false)} mb-0.5 w-full`}><Search className="h-[22px] w-[22px] shrink-0 xl:h-5 xl:w-5" strokeWidth={1.9} aria-hidden="true" />Search</button>
                <ul className="space-y-0.5">{MAIN.slice(0, 5).map(item)}</ul>
                <hr className="mx-3 my-2 border-border" />
                <ul className="space-y-0.5">{MAIN.slice(5).map(item)}</ul>
                <button type="button" onClick={() => setMore(true)} className={`mt-0.5 ${sideItem(moreActive)} w-full xl:hidden`}><Ellipsis className="h-[22px] w-[22px]" aria-hidden="true" /> More</button>
                <ul className="mt-0.5 hidden space-y-0.5 xl:block">{BOOKS.map(item)}</ul>
            </nav>
            <ul className="space-y-0.5 pt-2">{item(END[0])}<li className="hidden xl:block"><ul>{item(END[1])}</ul></li></ul>
            <MoreSheet open={more} onClose={() => setMore(false)} items={[...BOOKS, END[1]]} />
            <GlassSheet open={search} onClose={() => setSearch(false)} title="Find a customer"><GlobalSearch inline onPicked={() => setSearch(false)} /></GlassSheet>
        </aside>
    );
}

const sideItem = (active: boolean) =>
    `flex flex-col items-center justify-center gap-1 rounded-2xl px-1 py-1.5 text-[11px] font-semibold transition xl:h-11 xl:flex-row xl:justify-start xl:gap-3 xl:px-3 xl:py-0 xl:text-sm ${active
        ? 'bg-brand-soft text-brand-strong' : 'text-slate-600 hover:bg-slate-200/60 hover:text-ink dark:hover:bg-white/5 dark:hover:text-white'}`;

function SideItem({ item, active, badge = 0 }: { item: Item; active: boolean; badge?: number }) {
    const Icon = item.icon;
    return (
        <li><Link href={item.href} aria-current={active ? 'page' : undefined} className={sideItem(active)}>
            <span className="relative"><Icon className="h-[22px] w-[22px] shrink-0 xl:h-5 xl:w-5" strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" />
                {badge > 0 && <span aria-hidden="true" className="absolute -right-2.5 -top-1.5 grid h-4 min-w-4 place-items-center rounded-full bg-[#bf2b2b] px-1 text-[10px] font-bold text-white xl:hidden">{badge > 99 ? '99+' : badge}</span>}</span>
            {item.label}{badge > 0 && <><span className="sr-only">, {badge} overdue</span><span aria-hidden="true" className="ml-auto hidden text-[13px] font-bold text-red-600 xl:inline">{badge}</span></>}
        </Link></li>
    );
}

function NewButton() {
    const [open, setOpen] = useState(false);
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => {
        if (!open) return;
        const away = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
        const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
        document.addEventListener('mousedown', away);
        document.addEventListener('keydown', esc);
        return () => { document.removeEventListener('mousedown', away); document.removeEventListener('keydown', esc); };
    }, [open]);
    return (
        <div ref={ref} className="relative mt-4">
            <button type="button" aria-haspopup="true" aria-expanded={open} aria-label="New" onClick={() => setOpen(!open)}
                className="fill-ink mx-auto flex h-12 w-14 items-center justify-center gap-2 rounded-2xl text-[15px] xl:w-full font-semibold transition">
                <Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" /><span className="hidden xl:inline">New</span>
            </button>
            {open && <div className="glass-sheet absolute left-0 top-full z-50 mt-2 w-60 !rounded-[22px] p-2"><NewActions onPick={() => setOpen(false)} /></div>}
        </div>
    );
}

function NewActions({ onPick }: { onPick: () => void }) {
    const { addEntry, addCustomer } = useQuickAdd();
    const cls = 'flex h-12 w-full items-center gap-3 rounded-2xl px-3 text-left text-[15px] font-semibold text-ink hover:bg-slate-100 dark:text-white dark:hover:bg-white/10';
    const pick = (f: () => void) => () => { onPick(); f(); };
    return (
        <>
            <button type="button" className={cls} onClick={pick(() => addEntry('CREDIT'))}><ArrowUpRight className="h-5 w-5 text-red-600" aria-hidden="true" /> Credit given</button>
            <button type="button" className={cls} onClick={pick(() => addEntry('PAYMENT'))}><ArrowDownLeft className="h-5 w-5 text-emerald-600" aria-hidden="true" /> Payment received</button>
            <Link href="/dashboard/invoices/new" className={cls} onClick={onPick}><FileText className="h-5 w-5 text-slate-500" aria-hidden="true" /> Invoice</Link>
            <button type="button" className={cls} onClick={pick(addCustomer)}><UserPlus className="h-5 w-5 text-slate-500" aria-hidden="true" /> Customer</button>
        </>
    );
}

function MoreSheet({ open, onClose, items }: { open: boolean; onClose: () => void; items: Item[] }) {
    const pathname = usePathname();
    return (
        <GlassSheet open={open} onClose={onClose} title="More">
            <ul className="grid grid-cols-2 gap-2">
                {items.map((i) => (
                    <li key={i.href}>
                        <Link href={i.href} onClick={onClose} aria-current={isActive(pathname, i) ? 'page' : undefined}
                            className={`flex h-14 items-center gap-3 rounded-2xl px-4 text-sm font-semibold ${isActive(pathname, i) ? 'bg-brand-soft text-brand-strong' : 'bg-slate-100 text-ink dark:bg-white/5 dark:text-white'}`}>
                            <i.icon className="h-5 w-5 shrink-0" aria-hidden="true" /> {i.label}
                        </Link>
                    </li>
                ))}
            </ul>
        </GlassSheet>
    );
}

/** New, in the top bar on phones; larger screens have it in the side bar. */
export function PhoneNew() {
    const [open, setOpen] = useState(false);
    return (
        <div className="md:hidden">
            <button type="button" aria-label="New" onClick={() => setOpen(true)} className="fill-ink grid h-11 w-11 place-items-center rounded-full"><Plus className="h-5 w-5" strokeWidth={2.5} aria-hidden="true" /></button>
            <GlassSheet open={open} onClose={() => setOpen(false)} title="New"><NewActions onPick={() => setOpen(false)} /></GlassSheet>
        </div>
    );
}

/** Floating tab bar on phones. */
export function PhoneTabs() {
    const pathname = usePathname();
    const [more, setMore] = useState(false);
    const tab = (active: boolean) => `flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 rounded-[22px] py-1.5 text-[11px] font-semibold ${active ? 'bg-brand-soft text-brand-strong' : 'text-slate-600 dark:text-slate-300'}`;
    const rest = [...MAIN.slice(4), ...BOOKS, ...END];
    return (
        <>
            <nav aria-label="Sections" className="liquid-glass fixed inset-x-3 bottom-[calc(12px+env(safe-area-inset-bottom))] z-30 flex gap-1 !rounded-[28px] p-1.5 print:hidden md:hidden">
                {PHONE.map((i) => {
                    const active = isActive(pathname, i);
                    return <Link key={i.href} href={i.href} aria-current={active ? 'page' : undefined} className={tab(active)}><i.icon className="h-[22px] w-[22px]" strokeWidth={active ? 2.3 : 1.9} aria-hidden="true" /><span className="max-w-full truncate">{i.label}</span></Link>;
                })}
                <button type="button" onClick={() => setMore(true)} className={tab(rest.some((i) => isActive(pathname, i)))}><Ellipsis className="h-[22px] w-[22px]" aria-hidden="true" />More</button>
            </nav>
            <MoreSheet open={more} onClose={() => setMore(false)} items={rest} />
        </>
    );
}
