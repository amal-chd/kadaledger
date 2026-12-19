'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Download, ListOrdered, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import { useCustomerView } from '@/contexts/customer-view-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { activityTotals } from '@/lib/ledger/activity';

type Entry = { id: string; type: string; amount: number; description?: string | null; date: string; customerId?: string; customer?: { id?: string; name?: string | null; phoneNumber?: string | null }; reversedBy?: string; reversalOf?: string };
type Filter = 'ALL' | 'CREDIT' | 'PAYMENT';

const isPay = (t: string) => t === 'PAYMENT' || t === 'DEBIT';
const dayLabel = (d: Date) => {
    const today = new Date(); today.setHours(0, 0, 0, 0);
    const day = new Date(d); day.setHours(0, 0, 0, 0);
    const diff = Math.round((today.getTime() - day.getTime()) / 86400000);
    if (diff === 0) return 'Today';
    if (diff === 1) return 'Yesterday';
    return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', ...(d.getFullYear() !== today.getFullYear() ? { year: 'numeric' } : {}) });
};

/** The latest 100 khata entries across all customers. Export downloads every entry. */
export default function TransactionsPage() {
    const { openCustomer } = useCustomerView();
    const { refreshTrigger } = useDataRefresh();
    const [entries, setEntries] = useState<Entry[] | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('ALL');
    const [exporting, setExporting] = useState(false);

    const load = useCallback(async () => {
        try {
            const [list, profile] = await Promise.all([api<Entry[]>('/api/transactions'), api<any>('/api/vendor/profile').catch(() => null)]);
            setEntries(list);
            if (profile?.currency) setCurrency(profile.currency);
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (entries ?? []).filter((tx) =>
            (filter === 'ALL' || (filter === 'CREDIT' ? tx.type === 'CREDIT' : isPay(tx.type))) &&
            (!q || tx.customer?.name?.toLowerCase().includes(q) || tx.description?.toLowerCase().includes(q) || String(tx.amount).includes(q) || tx.customer?.phoneNumber?.includes(q)));
    }, [entries, query, filter]);
    const totals = useMemo(() => activityTotals(visible), [visible]);
    const groups = useMemo(() => {
        const out: { label: string; items: Entry[] }[] = [];
        for (const tx of visible) {
            const label = dayLabel(new Date(tx.date));
            if (out[out.length - 1]?.label !== label) out.push({ label, items: [] });
            out[out.length - 1].items.push(tx);
        }
        return out;
    }, [visible]);

    const exportAll = async () => {
        if (exporting) return;
        setExporting(true);
        const id = toast.loading('Preparing every entry…');
        try {
            const token = localStorage.getItem('token');
            const res = await fetch('/api/vendor/export-data?format=transactions-csv', { headers: { Authorization: `Bearer ${token}` } });
            if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || 'Export failed');
            const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || 'KadaLedger_Entries.csv';
            const url = URL.createObjectURL(await res.blob());
            const a = Object.assign(document.createElement('a'), { href: url, download: name });
            document.body.appendChild(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 10000);
            toast.success('CSV downloaded', { id });
        } catch (e: any) {
            toast.error(e.message || 'Export failed', { id });
        } finally {
            setExporting(false);
        }
    };

    if (error) return <div className="mx-auto max-w-3xl rounded-[20px] border border-red-200 bg-white p-8 text-center text-red-600 dark:bg-white/5">{error} <button onClick={load} className="font-semibold underline">Try again</button></div>;
    const money = (n: number) => formatMoney(n, currency);
    const chips: { id: Filter; label: string }[] = [{ id: 'ALL', label: 'All' }, { id: 'CREDIT', label: 'Credit given' }, { id: 'PAYMENT', label: 'Payments' }];

    return (
        <div className="mx-auto max-w-4xl space-y-5">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white">All entries</h1>
                    <p className="mt-1 text-sm text-slate-500">Your latest 100 entries across every customer. Export to get all of them.</p>
                </div>
                <button onClick={exportAll} disabled={exporting} className="inline-flex h-10 items-center gap-1.5 self-start rounded-xl border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-ink hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-white sm:self-auto">
                    <Download className="h-4 w-4" /> {exporting ? 'Exporting…' : 'Export all (CSV)'}
                </button>
            </header>

            <div className="glass-bar z-10 flex flex-col gap-2 rounded-2xl p-1 sm:flex-row sm:items-center">
                <label className="relative flex flex-1 items-center">
                    <span className="sr-only">Search entries</span>
                    <Search className="pointer-events-none absolute left-3 h-4 w-4 text-slate-400" />
                    <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search customer, note or amount" className="h-11 w-full rounded-xl bg-transparent pl-9 pr-3 text-sm text-ink outline-none dark:text-white" />
                </label>
                <div className="flex gap-1" role="tablist" aria-label="Entry type">
                    {chips.map((c) => (
                        <button key={c.id} role="tab" aria-selected={filter === c.id} onClick={() => setFilter(c.id)}
                            className={`h-9 rounded-full px-3 text-[13px] font-semibold transition ${filter === c.id ? 'bg-ink text-white dark:bg-white dark:text-ink' : 'text-slate-600 hover:bg-slate-900/5 dark:text-slate-300 dark:hover:bg-white/10'}`}>{c.label}</button>
                    ))}
                </div>
            </div>

            {entries && visible.length > 0 && (
                <div className="grid grid-cols-2 gap-3 text-sm">
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/5 dark:bg-white/[0.03]"><p className="text-slate-500">Credit given</p><p className="mt-1 font-display text-xl font-bold tabular-nums text-ink dark:text-white">{money(totals.credit)}</p></div>
                    <div className="rounded-2xl border border-slate-200/80 bg-white p-4 dark:border-white/5 dark:bg-white/[0.03]"><p className="text-slate-500">Payments received</p><p className="mt-1 font-display text-xl font-bold tabular-nums text-emerald-600">{money(totals.payment)}</p></div>
                </div>
            )}

            {!entries ? (
                <div className="flex justify-center p-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" /></div>
            ) : groups.length ? (
                <div className="space-y-4">
                    {groups.map((g) => (
                        <section key={g.label}>
                            <h2 className="px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">{g.label}</h2>
                            <ul className="divide-y divide-slate-100 overflow-hidden rounded-[20px] border border-slate-200/80 bg-white dark:divide-white/5 dark:border-white/5 dark:bg-white/[0.03]">
                                {g.items.map((tx) => {
                                    const pay = isPay(tx.type);
                                    const cid = tx.customer?.id || tx.customerId;
                                    const undone = !!tx.reversedBy;
                                    return (
                                        <li key={tx.id}>
                                            <button type="button" onClick={() => cid && openCustomer(cid)} disabled={!cid} className="flex w-full items-center gap-3 px-4 py-3 text-left transition enabled:hover:bg-slate-50 dark:enabled:hover:bg-white/5">
                                                <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-full ${pay ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10' : 'bg-brand-soft text-brand-strong dark:bg-brand/15 dark:text-brand-wash'}`}>
                                                    {pay ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}
                                                </span>
                                                <span className="min-w-0 flex-1">
                                                    <span className={`block truncate text-sm font-semibold text-ink dark:text-white ${undone ? 'line-through opacity-60' : ''}`}>{tx.customer?.name || 'Deleted customer'}</span>
                                                    <span className="block truncate text-xs text-slate-500">
                                                        {tx.description || (pay ? 'Payment received' : 'Credit given')} · {new Date(tx.date).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                                                        {undone ? ' · Undone' : tx.reversalOf ? ' · Correction' : ''}
                                                    </span>
                                                </span>
                                                <span className={`shrink-0 text-sm font-semibold tabular-nums ${undone ? 'text-slate-400' : pay ? 'text-emerald-600' : 'text-ink dark:text-white'}`}>{pay ? '−' : '+'}{money(Number(tx.amount))}</span>
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        </section>
                    ))}
                </div>
            ) : (
                <div className="rounded-[24px] border border-dashed border-slate-200 px-6 py-16 text-center dark:border-white/10">
                    <ListOrdered className="mx-auto h-10 w-10 text-slate-300" />
                    <p className="mt-3 font-semibold text-ink dark:text-white">{entries.length ? 'No entries match' : 'No entries yet'}</p>
                    <p className="mt-1 text-sm text-slate-500">{entries.length ? 'Try a different search or type.' : 'Record credit or a payment from a customer’s page.'}</p>
                </div>
            )}
        </div>
    );
}
