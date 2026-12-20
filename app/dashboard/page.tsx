'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowUpRight, Boxes, CalendarCheck2, Check, ChevronRight, FileText, QrCode, Truck, UserPlus } from 'lucide-react';
import { Avatar, LoadError, Spinner, pageTitle } from '@/components/dashboard/ui';
import { useQuickAdd } from '@/contexts/quick-add-context';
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
    const [entries, setEntries] = useState<Entry[] | null>([]);
    const [hasCustomer, setHasCustomer] = useState(false);
    const [invoices, setInvoices] = useState<Invoice[]>([]);
    const [items, setItems] = useState<Item[]>([]);
    const [error, setError] = useState<string | null>(null);
    const { addEntry, addCustomer } = useQuickAdd();

    const load = useCallback(async () => {
        try {
            const [p, d, s, e, i, it] = await Promise.all([
                api('/api/vendor/profile'), api<Dash>('/api/vendor/dashboard?view=home', { headers: getDeviceTimeHeaders() }),
                api<Supplier[]>('/api/suppliers').catch(() => []), api<Entry[]>('/api/transactions').catch(() => null),
                api<Invoice[]>('/api/invoices').catch(() => []), api<Item[]>('/api/items').catch(() => []),
            ]);
            // Only the first-steps list needs to know, so only a shop without entries asks.
            if (e?.length === 0) setHasCustomer((await api<unknown[]>('/api/customers').catch(() => [])).length > 0);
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

    if (error && !dash) return <LoadError message={error} onRetry={load} />;
    if (!dash || !profile) return <Spinner />;

    const { receivableMinor, owingCount, overdueCount, overdueByBalance, topOwing } = dash.customerSummary;
    const overdue = overdueByBalance.map((customer) => ({ ...customer, days: daysBetween(customer.dueDate!, t) }));
    const greeting = (() => { const h = new Date().getHours(); return h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'; })();

    const isNew = entries?.length === 0;
    const owingSuppliers = suppliers.filter((x) => x.currentPayable > 0).length;

    return (
        <div className="mx-auto max-w-7xl">
            <header className="mb-5">
                <p className="text-sm text-slate-500">{greeting}</p>
                <h1 className={pageTitle}>{profile.businessName}</h1>
            </header>

            <div className="grid gap-6 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-6">
                    <section className="ink-card p-5 sm:p-7" aria-label="Balances">
                        <p className="text-sm text-white/75">Total to collect</p>
                        <p className="mt-1 break-words font-display text-[40px] font-bold leading-none tracking-tight tabular-nums sm:text-[52px]">{m(new Money(receivableMinor, currency).toMajor())}</p>
                        <p className="mt-2 text-sm text-white/75">{owingCount ? `from ${owingCount} customer${owingCount === 1 ? '' : 's'}` : 'Nobody owes you right now'}</p>
                        <dl className="mt-5 grid grid-cols-2 gap-x-4 gap-y-3 rounded-[22px] bg-white/10 px-4 py-3 sm:grid-cols-3">
                            <Figure label="Given today" value={m(dash.todaysActivity.credits)} tone="text-[#ffb4ad]" />
                            <Figure label="Collected today" value={m(dash.todaysActivity.payments)} tone="text-[#8fe0b1]" />
                            <Figure label={owingSuppliers ? `You owe ${owingSuppliers} supplier${owingSuppliers === 1 ? '' : 's'}` : 'You owe'} value={m(payable)} />
                        </dl>
                    </section>

                    <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2">
                        <Action label="Credit" onClick={() => addEntry('CREDIT')}><ArrowUpRight className="h-6 w-6 text-red-600" /></Action>
                        <Action label="Payment" onClick={() => addEntry('PAYMENT')}><ArrowDownLeft className="h-6 w-6 text-emerald-600" /></Action>
                        <Action label="Customer" onClick={addCustomer}><UserPlus className="h-6 w-6" /></Action>
                        <Action label="Invoice" href="/dashboard/invoices/new"><FileText className="h-6 w-6" /></Action>
                    </nav>

                    {isNew ? (
                        <Panel title="Start your ledger">
                            <Step icon={UserPlus} title="Add a customer" body="A name is enough to begin" done={hasCustomer} onClick={addCustomer} />
                            <Step icon={ArrowUpRight} title="Record your first credit" body="What they took and have not paid for" onClick={() => addEntry('CREDIT')} />
                            {currency === 'INR' && <Step icon={QrCode} title="Add your UPI ID" body="Reminders then carry a payment link" done={!!profile.upiId} href="/dashboard/settings" />}
                        </Panel>
                    ) : (
                        <Panel title="Latest entries" href="/dashboard/transactions">
                            {!entries && <li className="px-3 pb-4 text-sm text-slate-500">Could not load your entries. <button type="button" onClick={load} className="font-semibold text-brand-strong underline">Try again</button></li>}
                            {(entries ?? []).slice(0, 8).map((e) => {
                                const isPayment = e.type === 'PAYMENT' || e.type === 'DEBIT';
                                const customerId = e.customer?.id || e.customerId;
                                return (
                                    <Row key={e.id} onClick={() => customerId && openCustomer(customerId)} leading={<Avatar name={e.customer?.name} tone={isPayment ? 'payment' : 'credit'} />}
                                        title={e.customer?.name || 'Customer'} sub={`${e.description || (isPayment ? 'Payment received' : 'Credit given')} · ${formatDay(e.date)}${e.reversedBy ? ' · Undone' : e.reversalOf ? ' · Reversal' : ''}`}
                                        value={`${isPayment ? '−' : '+'}${m(Number(e.amount))}`} valueTone={isPayment ? 'text-emerald-600' : 'text-red-600'} muted={!!e.reversedBy} />
                                );
                            })}
                        </Panel>
                    )}
                </div>

                <div className="min-w-0 space-y-6">
                    <Panel title="To do">
                        <Todo icon={CalendarCheck2} href="/dashboard/collections" title="Collections" body={overdueCount ? `${overdueCount} customer${overdueCount === 1 ? ' is' : 's are'} overdue` : 'Nobody is overdue'} alert={overdueCount > 0} />
                        <Todo icon={Truck} href="/dashboard/suppliers" title="Supplier payments" body={dueSoon.length ? `${dueSoon.length} due this week` : 'None due this week'} alert={dueSoon.length > 0} />
                        <Todo icon={Boxes} href="/dashboard/inventory" title="Stock" body={lowStock.length ? `${lowStock.length} item${lowStock.length === 1 ? '' : 's'} running low` : items.length ? 'Nothing is running low' : 'Add items to track stock'} alert={lowStock.length > 0} />
                    </Panel>
                    {overdue.length > 0 && (
                        <Panel title="Overdue" href="/dashboard/collections">
                            {overdue.map((c) => <Row key={c.id} onClick={() => openCustomer(c.id)} leading={<Avatar name={c.name} tone="credit" />} title={c.name || c.phoneNumber || 'Customer'} sub={`${c.days} day${c.days === 1 ? '' : 's'} late`} subTone="text-red-600" value={m(c.balance)} />)}
                        </Panel>
                    )}
                    {topOwing.length > 0 && (
                        <Panel title="Owes most" href="/dashboard/customers">
                            {topOwing.map((c) => <Row key={c.id} onClick={() => openCustomer(c.id)} leading={<Avatar name={c.name} />} title={c.name || c.phoneNumber || 'Customer'} sub={c.phoneNumber ?? undefined} value={m(c.balance)} />)}
                        </Panel>
                    )}
                    {invoices.length > 0 && (
                        <Panel title="Recent invoices" href="/dashboard/invoices">
                            {invoices.slice(0, 4).map((i) => <Row key={i.id} href={`/dashboard/invoices/${i.id}`} title={i.buyer?.name ?? i.customerName ?? i.invoiceNumber} sub={`${i.invoiceNumber} · ${formatDay(i.issueDate)}`} value={formatMoney(i.totalAmount, i.currency)} muted={i.status === 'CANCELLED'} />)}
                        </Panel>
                    )}
                </div>
            </div>
        </div>
    );
}

function Figure({ label, value, tone = 'text-white' }: { label: string; value: string; tone?: string }) {
    return <div className="min-w-0"><dt className="truncate text-[13px] text-white/75">{label}</dt><dd className={`truncate text-base font-bold tabular-nums ${tone}`}>{value}</dd></div>;
}

function Action({ label, href, onClick, children }: { label: string; href?: string; onClick?: () => void; children: React.ReactNode }) {
    const cls = 'group flex flex-col items-center gap-2 rounded-2xl py-1 text-[13px] font-semibold text-ink dark:text-white';
    const inner = <><span aria-hidden="true" className="grid h-14 w-14 place-items-center rounded-full bg-panel transition group-hover:bg-slate-100 sm:h-16 sm:w-16 dark:group-hover:bg-white/10">{children}</span>{label}</>;
    return href ? <Link href={href} className={cls}>{inner}</Link> : <button type="button" onClick={onClick} className={cls}>{inner}</button>;
}

function Panel({ title, href, children }: { title: string; href?: string; children: React.ReactNode }) {
    return (
        <section className="panel p-1.5">
            <div className="flex min-h-12 items-center justify-between gap-3 pl-3 pr-1">
                <h2 className="truncate font-display text-base font-bold text-ink dark:text-white">{title}</h2>
                {href && <Link href={href} aria-label={`See all: ${title}`} className="flex items-center rounded-xl px-3 text-[13px] font-semibold text-brand-strong hover:bg-brand-soft">See all</Link>}
            </div>
            <ul>{children}</ul>
        </section>
    );
}

const rowCls = 'flex w-full items-center gap-3 rounded-[18px] px-3 py-2.5 text-left transition hover:bg-slate-50 dark:hover:bg-white/5';

function Todo({ icon: Icon, href, title, body, alert }: { icon: React.ElementType; href: string; title: string; body: string; alert: boolean }) {
    return (
        <li><Link href={href} className={rowCls}>
            <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${alert ? 'bg-brand-soft text-brand-strong' : 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300'}`}><Icon className="h-5 w-5" /></span>
            <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-ink dark:text-white">{title}</span><span className="block text-[13px] text-slate-500">{body}</span></span>
            <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" />
        </Link></li>
    );
}

function Step({ icon: Icon, title, body, done, href, onClick }: { icon: React.ElementType; title: string; body: string; done?: boolean; href?: string; onClick?: () => void }) {
    const inner = <>
        <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${done ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15' : 'bg-brand-soft text-brand-strong'}`}>{done ? <Check className="h-5 w-5" /> : <Icon className="h-5 w-5" />}</span>
        <span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold text-ink dark:text-white">{title}</span><span className="block text-[13px] text-slate-500">{done ? 'Done' : body}</span></span>
        {!done && <ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" />}
    </>;
    return <li>{done ? <div className="flex items-center gap-3 px-3 py-2.5">{inner}</div> : href ? <Link href={href} className={rowCls}>{inner}</Link> : <button type="button" onClick={onClick} className={rowCls}>{inner}</button>}</li>;
}

function Row({ title, sub, value, href, onClick, leading, subTone = 'text-slate-500', valueTone = 'text-ink dark:text-white', muted }: {
    title: string; sub?: string; value: string; href?: string; onClick?: () => void; leading?: React.ReactNode; subTone?: string; valueTone?: string; muted?: boolean;
}) {
    const inner = (
        <>
            {leading}
            <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-ink dark:text-white">{title}</span>
                {sub ? <span className={`block truncate text-[13px] ${subTone}`}>{sub}</span> : null}
            </span>
            <span className={`shrink-0 text-[15px] font-bold tabular-nums ${muted ? 'text-slate-400 line-through' : valueTone}`}>{value}</span>
        </>
    );
    return <li>{href ? <Link href={href} className={rowCls}>{inner}</Link> : <button type="button" onClick={onClick} className={rowCls}>{inner}</button>}</li>;
}
