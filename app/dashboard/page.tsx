'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { AlertTriangle, ArrowDownLeft, ArrowUpRight, Boxes, CalendarClock, FileText, Plus, Truck, UserPlus, Users } from 'lucide-react';
import AddCustomerModal from '@/components/dashboard/add-customer-modal';
import { useCustomerView } from '@/contexts/customer-view-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { formatDay } from '@/lib/client/dates';
import { getDeviceTimeHeaders, getLocalDateInputValue } from '@/lib/client-time';
import { Money } from '@/lib/accounting/money';
import type { DashboardCustomerSummary } from '@/app/api/vendor/dashboard/route';

type Supplier = { id: string; name: string; currentPayable: number; dueDate?: string | null };
type Entry = { id: string; type: string; amount: number; description?: string | null; date: string; customer?: { id?: string; name?: string | null }; customerId?: string; reversedBy?: string; reversalOf?: string };
type Invoice = { id: string; invoiceNumber: string; customerName?: string | null; buyer?: { name?: string | null }; totalAmount: number; currency: string; status: string; issueDate: string };
type Item = { id: string; name: string; stock: number; unit: string; lowStock: boolean };
type Dash = { customerSummary: DashboardCustomerSummary; todaysActivity: { credits: number; payments: number; count: number } };

/** Sum major-unit amounts in paise so floating-point drift can't creep into totals. */
const sum = (xs: number[]) => xs.reduce((s, x) => s + Math.round(x * 100), 0) / 100;
const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);

/** Dashboard home: what's owed to you, what you owe, who's overdue, today's activity, stock alerts — all from your records. */
export default function DashboardHome() {
    const { openCustomer } = useCustomerView();
    const { refreshTrigger } = useDataRefresh();
    const [profile, setProfile] = useState<any>(null);
    const [dash, setDash] = useState<Dash | null>(null);
    const [suppliers, setSuppliers] = useState<Supplier[]>([]);
    const [entries, setEntries] = useState<Entry[]>([]);
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [items, setItems] = useState<Item[]>([]);
    const [error, setError] = useState<string | null>(null);
    const [adding, setAdding] = useState(false);

    const load = useCallback(async () => {
        try {
            const [p, d, s, e, i, it] = await Promise.all([
                api('/api/vendor/profile'), api<Dash>('/api/vendor/dashboard?view=home', { headers: getDeviceTimeHeaders() }),
                api<Supplier[]>('/api/suppliers').catch(() => []), api<Entry[]>('/api/transactions').catch(() => []),
                api<Invoice[]>('/api/invoices').catch(() => []), api<Item[]>('/api/items').catch(() => []),
            ]);
            setProfile(p); setDash(d); setSuppliers(s); setEntries(e); setInvoices(i); setItems(it);
            setError(null);
        } catch (err: any) {
            setError(err.message);
        }
    }, []);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    const currency = profile?.currency || 'INR';
    const m = (n: number) => formatMoney(n, currency);
    const t = getLocalDateInputValue();
    const payable = useMemo(() => sum(suppliers.map((s) => Number(s.currentPayable || 0)).filter((x) => x > 0)), [suppliers]);
    const dueSoon = useMemo(() => suppliers.filter((s) => s.currentPayable > 0 && s.dueDate && daysBetween(t, s.dueDate) <= 7).sort((a, b) => a.dueDate!.localeCompare(b.dueDate!)), [suppliers, t]);
    const lowStock = items.filter((i) => i.lowStock);

    if (error) return <div className="mx-auto max-w-3xl rounded-[20px] border border-red-200 bg-white p-8 text-center text-red-600 dark:bg-white/5">{error} <button onClick={load} className="font-semibold underline">Try again</button></div>;
    if (!dash || !profile) return <div className="flex justify-center p-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" /></div>;

    const { receivableMinor, owingCount, overdueCount, overdueByBalance, topOwing } = dash.customerSummary;
    const overdue = overdueByBalance.map((customer) => ({ ...customer, days: daysBetween(customer.dueDate!, t) }));
    const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })();

    return (
        <div className="mx-auto max-w-7xl space-y-6">
            <AddCustomerModal isOpen={adding} onClose={() => setAdding(false)} onSuccess={() => { setAdding(false); load(); }} />

            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <p className="text-[13px] font-semibold text-brand">{greeting}</p>
                    <h1 className="mt-1 font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white sm:text-[30px]">{profile.businessName}</h1>
                    <p className="mt-1 text-sm text-slate-500">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button onClick={() => setAdding(true)} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-ink hover:bg-slate-50 dark:border-white/10 dark:bg-white/5 dark:text-white"><UserPlus className="h-4 w-4" /> Add customer</button>
                    <Link href="/dashboard/invoices/new" className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-white hover:bg-ink-soft dark:bg-white dark:text-ink"><Plus className="h-4 w-4" strokeWidth={2.5} /> New invoice</Link>
                </div>
            </header>

            {/* Headline balances */}
            <section className="grid gap-4 lg:grid-cols-3">
                <div className="relative overflow-hidden rounded-[24px] bg-ink p-6 text-white lg:col-span-2">
                    <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/30 blur-3xl" />
                    <div className="relative grid gap-6 sm:grid-cols-2">
                        <div>
                            <p className="flex items-center gap-1.5 text-sm text-slate-300"><ArrowDownLeft className="h-4 w-4 text-sun" /> Customers owe you</p>
                            <p className="mt-2 font-display text-4xl font-bold tracking-tight">{m(new Money(receivableMinor, currency).toMajor())}</p>
                            <p className="mt-1 text-sm text-slate-400">{owingCount ? `across ${owingCount} customers` : 'Nothing outstanding'}</p>
                            <Link href="/dashboard/collections" className="mt-4 inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/30 px-3 text-sm font-semibold hover:bg-white/10">Open collections <ArrowUpRight className="size-4" aria-hidden="true" /></Link>
                        </div>
                        <div>
                            <p className="flex items-center gap-1.5 text-sm text-slate-300"><ArrowUpRight className="h-4 w-4 text-brand-wash" /> You owe suppliers</p>
                            <p className="mt-2 font-display text-4xl font-bold tracking-tight">{m(payable)}</p>
                            <p className="mt-1 text-sm text-slate-400">{suppliers.filter((s) => s.currentPayable > 0).length} suppliers with a balance</p>
                        </div>
                    </div>
                </div>
                <div className="rounded-[24px] border border-slate-200/80 bg-white p-6 dark:border-white/5 dark:bg-white/[0.03]">
                    <p className="text-sm font-medium text-slate-500">Today</p>
                    <dl className="mt-4 space-y-3">
                        <div className="flex justify-between text-sm"><dt className="text-slate-600 dark:text-slate-400">Credit given</dt><dd className="font-semibold text-ink dark:text-white">{m(dash.todaysActivity.credits)}</dd></div>
                        <div className="flex justify-between text-sm"><dt className="text-slate-600 dark:text-slate-400">Payments received</dt><dd className="font-semibold text-emerald-600">{m(dash.todaysActivity.payments)}</dd></div>
                        <div className="flex justify-between border-t border-slate-100 pt-3 text-sm dark:border-white/5"><dt className="text-slate-600 dark:text-slate-400">Entries recorded</dt><dd className="font-semibold text-ink dark:text-white">{dash.todaysActivity.count}</dd></div>
                    </dl>
                </div>
            </section>

            {/* Attention */}
            <section className="grid gap-4 md:grid-cols-2 md:[&>*:last-child]:col-span-2 2xl:grid-cols-3 2xl:[&>*:last-child]:col-span-1">
                <Panel title="Overdue" icon={CalendarClock} count={overdueCount} href="/dashboard/collections" empty="No one is overdue.">
                    {overdue.map((c) => (
                        <Row key={c.id} onClick={() => openCustomer(c.id)} title={c.name || c.phoneNumber || 'Customer'} sub={`Overdue ${c.days} day${c.days === 1 ? '' : 's'}`} subTone="text-red-600" value={m(c.balance)} />
                    ))}
                </Panel>
                <Panel title="Suppliers due this week" icon={Truck} count={dueSoon.length} href="/dashboard/suppliers" empty="No supplier payments due this week.">
                    {dueSoon.slice(0, 5).map((s) => (
                        <Row key={s.id} href={`/dashboard/suppliers/${s.id}`} title={s.name} sub={s.dueDate! < t ? `Overdue since ${formatDay(s.dueDate)}` : s.dueDate === t ? 'Due today' : `Due ${formatDay(s.dueDate)}`} subTone={s.dueDate! < t ? 'text-red-600' : 'text-slate-500'} value={m(s.currentPayable)} />
                    ))}
                </Panel>
                <Panel title="Low stock" icon={Boxes} count={lowStock.length} href="/dashboard/inventory" empty={items.length ? 'Stock levels look fine.' : 'Add items to track stock.'}>
                    {lowStock.slice(0, 5).map((i) => (
                        <Row key={i.id} href="/dashboard/inventory" title={i.name} sub="At or below alert level" subTone="text-amber-600" value={`${i.stock} ${i.unit}`} />
                    ))}
                </Panel>
            </section>

            {/* Lists */}
            <section className="grid gap-4 xl:grid-cols-2">
                <Panel title="Who owes most" icon={Users} href="/dashboard/customers" empty="No outstanding balances." action={<button onClick={() => setAdding(true)} className="text-[13px] font-semibold text-brand-strong hover:underline">Add customer</button>}>
                    {topOwing.map((c) => <Row key={c.id} onClick={() => openCustomer(c.id)} title={c.name || c.phoneNumber || 'Customer'} sub={c.phoneNumber ?? ''} value={m(c.balance)} />)}
                </Panel>
                <Panel title="Recent invoices" icon={FileText} href="/dashboard/invoices" empty="No invoices yet." action={<Link href="/dashboard/invoices/new" className="text-[13px] font-semibold text-brand-strong hover:underline">New invoice</Link>}>
                    {invoices.slice(0, 5).map((i) => (
                        <Row key={i.id} href={`/dashboard/invoices/${i.id}`} title={i.invoiceNumber} sub={[i.buyer?.name ?? i.customerName, formatDay(i.issueDate)].filter(Boolean).join(' · ')} value={i.status === 'CANCELLED' ? 'Cancelled' : formatMoney(i.totalAmount, i.currency)} muted={i.status === 'CANCELLED'} />
                    ))}
                </Panel>
            </section>

            <Panel title="Latest entries" icon={AlertTriangle} href="/dashboard/transactions" empty="No entries yet — record credit or a payment from a customer’s page." hideIcon>
                {entries.slice(0, 8).map((e) => {
                    const isPayment = e.type === 'PAYMENT' || e.type === 'DEBIT';
                    return (
                        <Row key={e.id} onClick={() => (e.customer?.id || e.customerId) && openCustomer((e.customer?.id || e.customerId)!)}
                            title={e.customer?.name || 'Customer'} sub={`${e.description || (isPayment ? 'Payment received' : 'Credit given')} · ${new Date(e.date).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}${e.reversedBy ? ' · Undone' : e.reversalOf ? ' · Reversal' : ''}`}
                            value={`${isPayment ? '−' : '+'}${m(Number(e.amount))}`} valueTone={isPayment ? 'text-emerald-600' : 'text-ink dark:text-white'} muted={!!e.reversedBy} />
                    );
                })}
            </Panel>
        </div>
    );
}

function Panel({ title, icon: Icon, count, href, empty, action, children, hideIcon }: {
    title: string; icon: typeof Users; count?: number; href: string; empty: string; action?: React.ReactNode; children: React.ReactNode; hideIcon?: boolean;
}) {
    const rows = Array.isArray(children) ? children.filter(Boolean) : children ? [children] : [];
    return (
        <div className="flex flex-col rounded-[24px] border border-slate-200/80 bg-white dark:border-white/5 dark:bg-white/[0.03]">
            <div className="flex items-center justify-between gap-3 px-5 pb-2 pt-5">
                <h2 className="flex min-w-0 items-center gap-2 font-display text-base font-bold text-ink dark:text-white">
                    {!hideIcon && <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-brand-soft text-brand-strong dark:bg-brand/15 dark:text-brand-wash"><Icon className="h-4 w-4" /></span>}
                    <span className="truncate">{title}</span>
                    {count ? <span className="rounded-full bg-slate-100 px-2 text-xs font-semibold leading-5 text-slate-600 dark:bg-white/10 dark:text-slate-300">{count}</span> : null}
                </h2>
                <span className="shrink-0 whitespace-nowrap">{action ?? <Link href={href} className="text-[13px] font-semibold text-slate-500 hover:text-ink dark:hover:text-white">View all</Link>}</span>
            </div>
            {rows.length ? <ul className="divide-y divide-slate-100 px-2 pb-2 dark:divide-white/5">{children}</ul> : <p className="px-5 pb-6 pt-2 text-sm text-slate-500">{empty}</p>}
        </div>
    );
}

function Row({ title, sub, value, href, onClick, subTone = 'text-slate-500', valueTone = 'text-ink dark:text-white', muted }: {
    title: string; sub?: string; value: string; href?: string; onClick?: () => void; subTone?: string; valueTone?: string; muted?: boolean;
}) {
    const inner = (
        <>
            <span className="min-w-0">
                <span className={`block truncate text-sm font-medium text-ink dark:text-white ${muted ? 'line-through opacity-60' : ''}`}>{title}</span>
                {sub ? <span className={`block truncate text-xs ${subTone}`}>{sub}</span> : null}
            </span>
            <span className={`shrink-0 text-sm font-semibold tabular-nums ${muted ? 'text-slate-400' : valueTone}`}>{value}</span>
        </>
    );
    const cls = 'flex w-full items-center justify-between gap-4 rounded-xl px-3 py-3 text-left transition hover:bg-slate-50 dark:hover:bg-white/5';
    return <li>{href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>}</li>;
}
