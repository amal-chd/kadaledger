'use client';

import { useCallback, useEffect, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Users, Wallet } from 'lucide-react';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useCustomerView } from '@/contexts/customer-view-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { getDeviceTimeHeaders } from '@/lib/client-time';
import { formatMoney } from '@/lib/client/reminder';

type Metrics = {
    toCollect: number; advances: number; totalOutstanding: number; currency: string;
    todaysCollection: number; todaysCredit: number; totalCustomers: number;
    chartData: { date: string; name: string; credit: number; payment: number }[];
    topDefaulters: { id: string; name?: string; phoneNumber?: string; balance: number }[];
    recentTransactions: { id: string; type: string; amount: number; date: string; description?: string; reversedBy?: string; reversalOf?: string; customer?: { id?: string; name?: string } | null }[];
};

const card = 'rounded-[22px] border border-slate-200/80 bg-white dark:border-white/5 dark:bg-panel';

/** Last 30 days of credit and collections, plus who owes most. Totals exclude undone entries. */
export default function AnalyticsPage() {
    const { openCustomer } = useCustomerView();
    const { refreshTrigger } = useDataRefresh();
    const [m, setM] = useState<Metrics | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(async () => {
        try {
            setM(await api<Metrics>('/api/analytics', { headers: getDeviceTimeHeaders() }));
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    if (error) return <div className="mx-auto max-w-3xl rounded-[22px] border border-red-200 bg-white p-8 text-center text-red-600 dark:bg-white/5">{error} <button onClick={load} className="font-semibold underline">Try again</button></div>;
    if (!m) return <div className="flex justify-center p-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" /></div>;

    const money = (n: number) => formatMoney(n, m.currency);
    const total30 = m.chartData.reduce((s, d) => ({ credit: s.credit + d.credit, payment: s.payment + d.payment }), { credit: 0, payment: 0 });
    const tiles = [
        { label: 'Customers owe you', value: money(m.toCollect), sub: m.advances > 0 ? `${money(m.advances)} paid in advance` : 'Across all customers', icon: Wallet, tone: 'text-brand-strong bg-brand-soft dark:bg-brand/15 dark:text-brand-wash' },
        { label: 'Collected today', value: money(m.todaysCollection), sub: `${money(total30.payment)} in 30 days`, icon: ArrowDownLeft, tone: 'text-emerald-700 bg-emerald-50 dark:bg-emerald-500/10 dark:text-emerald-400' },
        { label: 'Credit given today', value: money(m.todaysCredit), sub: `${money(total30.credit)} in 30 days`, icon: ArrowUpRight, tone: 'text-red-700 bg-red-50 dark:bg-red-500/10 dark:text-amber-400' },
        { label: 'Customers', value: String(m.totalCustomers), sub: `${m.topDefaulters.length ? 'See who owes most below' : 'No one owes you'}`, icon: Users, tone: 'text-slate-700 bg-slate-100 dark:bg-white/10 dark:text-slate-200' },
    ];
    const hasChart = m.chartData.some((d) => d.credit || d.payment);

    return (
        <div className="mx-auto max-w-7xl space-y-6">
            <header>
                <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white">Reports</h1>
                <p className="mt-1 text-sm text-slate-500">Credit and collections over the last 30 days. Undone entries are left out.</p>
            </header>

            <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
                {tiles.map((t) => (
                    <div key={t.label} className={`${card} p-5`}>
                        <span className={`grid h-9 w-9 place-items-center rounded-full ${t.tone}`}><t.icon className="h-4 w-4" /></span>
                        <p className="mt-4 text-sm text-slate-500">{t.label}</p>
                        <p className="mt-1 truncate font-display text-2xl font-bold tracking-tight text-ink tabular-nums dark:text-white">{t.value}</p>
                        <p className="mt-1 truncate text-xs text-slate-500">{t.sub}</p>
                    </div>
                ))}
            </section>

            <section className="grid gap-4 xl:grid-cols-3">
                <div className={`${card} p-5 xl:col-span-2`}>
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 className="font-display text-base font-bold text-ink dark:text-white">Credit and collections, by day</h2>
                        <div className="flex items-center gap-4 text-xs font-medium text-slate-600 dark:text-slate-300">
                            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-emerald-500" /> Collected</span>
                            <span className="flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-red-600" /> Credit given</span>
                        </div>
                    </div>
                    {hasChart ? (
                        <div className="mt-4 h-[300px] w-full">
                            <ResponsiveContainer width="100%" height="100%">
                                <AreaChart data={m.chartData} margin={{ top: 10, right: 8, left: 0, bottom: 0 }}>
                                    <defs>
                                        <linearGradient id="gCredit" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--color-red-600)" stopOpacity={0.25} /><stop offset="95%" stopColor="var(--color-red-600)" stopOpacity={0} /></linearGradient>
                                        <linearGradient id="gPayment" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="var(--color-emerald-600)" stopOpacity={0.25} /><stop offset="95%" stopColor="var(--color-emerald-600)" stopOpacity={0} /></linearGradient>
                                    </defs>
                                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="currentColor" className="text-slate-100 dark:text-white/5" />
                                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: 'var(--color-slate-500)' }} tickLine={false} axisLine={false} tickMargin={10} minTickGap={30} />
                                    <YAxis width={56} tick={{ fontSize: 12, fill: 'var(--color-slate-500)' }} tickLine={false} axisLine={false} tickFormatter={(v: number) => (v >= 1000 ? `${(v / 1000).toFixed(v >= 10000 ? 0 : 1)}k` : String(v))} />
                                    <Tooltip contentStyle={{ backgroundColor: 'rgba(35,24,19,0.94)', border: 'none', borderRadius: 12, color: '#fff', backdropFilter: 'blur(12px)' }} labelStyle={{ color: '#cbd5e1' }} formatter={(v: any, name: any) => [money(Number(v)), name]} />
                                    <Area type="monotone" dataKey="payment" name="Collected" stroke="var(--color-emerald-600)" strokeWidth={2.5} fill="url(#gPayment)" />
                                    <Area type="monotone" dataKey="credit" name="Credit given" stroke="var(--color-red-600)" strokeWidth={2.5} strokeDasharray="6 4" fill="url(#gCredit)" />
                                </AreaChart>
                            </ResponsiveContainer>
                        </div>
                    ) : <p className="py-16 text-center text-sm text-slate-500">No entries in the last 30 days yet.</p>}
                </div>

                <div className="space-y-4">
                    <List title="Who owes most" empty="No outstanding balances.">
                        {m.topDefaulters.map((c) => (
                            <Row key={c.id} onClick={() => openCustomer(c.id)} title={c.name || c.phoneNumber || 'Customer'} sub={c.phoneNumber ?? ''} value={money(c.balance)} />
                        ))}
                    </List>
                    <List title="Recent entries" empty="No entries yet.">
                        {m.recentTransactions.map((tx) => {
                            const isPayment = tx.type === 'PAYMENT' || tx.type === 'DEBIT';
                            const tag = tx.reversedBy ? ' · Undone' : tx.reversalOf ? ' · Reversal' : '';
                            return (
                                <Row key={tx.id} onClick={tx.customer?.id ? () => openCustomer(tx.customer!.id!) : undefined}
                                    title={tx.customer?.name || 'Customer'}
                                    sub={`${isPayment ? 'Payment received' : 'Credit given'} · ${new Date(tx.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}${tag}`}
                                    value={`${isPayment ? '−' : '+'}${money(Number(tx.amount))}`}
                                    tone={isPayment ? 'text-emerald-600' : 'text-ink dark:text-white'} muted={!!tx.reversedBy} />
                            );
                        })}
                    </List>
                </div>
            </section>
        </div>
    );
}

function List({ title, empty, children }: { title: string; empty: string; children: React.ReactNode[] }) {
    return (
        <div className={card}>
            <h2 className="px-5 pb-2 pt-5 font-display text-base font-bold text-ink dark:text-white">{title}</h2>
            {children.length ? <ul className="divide-y divide-slate-100 px-2 pb-2 dark:divide-white/5">{children}</ul> : <p className="px-5 pb-6 pt-2 text-sm text-slate-500">{empty}</p>}
        </div>
    );
}

function Row({ title, sub, value, onClick, tone = 'text-ink dark:text-white', muted }: { title: string; sub?: string; value: string; onClick?: () => void; tone?: string; muted?: boolean }) {
    return (
        <li>
            <button type="button" onClick={onClick} disabled={!onClick} className="flex w-full items-center justify-between gap-4 rounded-xl px-3 py-3 text-left transition enabled:hover:bg-slate-50 dark:enabled:hover:bg-white/5">
                <span className="min-w-0">
                    <span className={`block truncate text-sm font-medium text-ink dark:text-white ${muted ? 'line-through opacity-60' : ''}`}>{title}</span>
                    {sub ? <span className="block truncate text-xs text-slate-500">{sub}</span> : null}
                </span>
                <span className={`shrink-0 text-sm font-semibold tabular-nums ${muted ? 'text-slate-400' : tone}`}>{value}</span>
            </button>
        </li>
    );
}
