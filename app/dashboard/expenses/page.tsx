'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Plus, Receipt, Trash2, Wallet } from 'lucide-react';
import { Money } from '@/lib/accounting/money';
import { api, ApiError } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import GlassSheet, { fieldCls, labelCls, primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';

interface Expense { id: string; category: string; amountMinor: string; date: string; paymentMode: string; note: string | null }
interface ExpenseList {
    from: string; to: string; currency: string;
    categories: { code: string; label: string }[];
    expenses: Expense[];
    summary: { totalMinor: string; count: number; byCategory: { category: string; label: string; totalMinor: string; count: number }[] };
}

const panel = 'rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.04]';
const muted = 'text-slate-600 dark:text-slate-300';
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateLabel = (date: string) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date));
const MODES = [['CASH', 'Cash'], ['UPI', 'UPI'], ['BANK', 'Bank'], ['CARD', 'Card']] as const;

type Period = 'this' | 'last' | 'custom';
function rangeFor(p: Period, custom: { from: string; to: string }) {
    const now = new Date();
    if (p === 'this') return { from: ymd(new Date(now.getFullYear(), now.getMonth(), 1)), to: ymd(now) };
    if (p === 'last') return { from: ymd(new Date(now.getFullYear(), now.getMonth() - 1, 1)), to: ymd(new Date(now.getFullYear(), now.getMonth(), 0)) };
    return custom;
}

export default function ExpensesPage() {
    const [period, setPeriod] = useState<Period>('this');
    const [custom, setCustom] = useState(() => rangeFor('this', { from: '', to: '' }));
    const [data, setData] = useState<ExpenseList>();
    const [error, setError] = useState('');
    const [adding, setAdding] = useState(false);
    const request = useRef<AbortController>(null);
    const range = useMemo(() => rangeFor(period, custom), [period, custom]);

    const load = useCallback(async () => {
        request.current?.abort();
        const c = new AbortController();
        request.current = c;
        setError('');
        try {
            const res = await api<ExpenseList>(`/api/expenses?from=${range.from}&to=${range.to}`, { signal: c.signal, cache: 'no-store', headers: { 'X-Timezone': tz() } });
            if (!c.signal.aborted) setData(res);
        } catch (e) {
            if (!c.signal.aborted) setError(e instanceof Error ? e.message : 'Please try again.');
        }
    }, [range]);
    useEffect(() => { void load(); return () => request.current?.abort(); }, [load]);

    const money = (minor: string) => data ? formatMoney(new Money(minor, data.currency).toMajor(), data.currency) : '';
    const label = (code: string) => data?.categories.find((c) => c.code === code)?.label ?? code;
    const total = data ? Number(data.summary.totalMinor) : 0;

    async function remove(e: Expense) {
        if (!confirm(`Delete this ${label(e.category).toLowerCase()} expense of ${money(e.amountMinor)}?`)) return;
        try {
            await api(`/api/expenses/${encodeURIComponent(e.id)}`, { method: 'DELETE' });
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not delete it.');
        }
    }

    return <div className="mx-auto max-w-6xl space-y-6 text-ink dark:text-white">
        <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white">Expenses</h1>
                <p className={`mt-1 text-sm ${muted}`}>Rent, salaries, bills and other money the shop spends.</p>
            </div>
            <button type="button" className={primaryBtn} onClick={() => setAdding(true)}><Plus className="size-4" /> Add expense</button>
        </header>

        <div className="flex flex-wrap items-end gap-2" role="group" aria-label="Period">
            {(['this', 'last', 'custom'] as Period[]).map((p) => (
                <button key={p} type="button" aria-pressed={period === p} onClick={() => setPeriod(p)}
                    className={`h-10 rounded-xl px-4 text-sm font-semibold transition ${period === p ? 'bg-ink text-white dark:bg-white dark:text-ink' : 'border border-slate-200 hover:bg-slate-100 dark:border-white/15 dark:hover:bg-white/10'}`}>
                    {p === 'this' ? 'This month' : p === 'last' ? 'Last month' : 'Custom'}
                </button>
            ))}
            {period === 'custom' && <>
                <label className="text-sm">From <input type="date" className={`${fieldCls} ml-1 w-auto`} value={custom.from} max={custom.to} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} /></label>
                <label className="text-sm">To <input type="date" className={`${fieldCls} ml-1 w-auto`} value={custom.to} min={custom.from} max={ymd(new Date())} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} /></label>
            </>}
        </div>

        {error && <div role="alert" className={`${panel} flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-red-700 dark:text-red-300`}>
            {error} <button className={secondaryBtn} onClick={() => void load()}>Try again</button>
        </div>}
        {!data && !error && <p role="status" className={muted}>Loading expenses…</p>}

        {data && <>
            <div className="grid gap-3 md:grid-cols-[1fr_2fr]">
                <div className="ink-card p-5">
                    <p className="flex items-center gap-2 text-sm text-slate-200"><Wallet className="size-4 text-sun" /> Spent</p>
                    <p className="mt-2 break-all font-display text-3xl font-bold">{money(data.summary.totalMinor)}</p>
                    <p className="mt-1 text-sm text-slate-300">{data.summary.count} {data.summary.count === 1 ? 'expense' : 'expenses'} · {dateLabel(data.from)} – {dateLabel(data.to)}</p>
                </div>
                <div className={`${panel} p-5`}>
                    <p className={`text-sm font-semibold ${muted}`}>By category</p>
                    {data.summary.byCategory.length === 0
                        ? <p className={`mt-3 text-sm ${muted}`}>Nothing recorded in this period.</p>
                        : <ul className="mt-3 space-y-2.5">
                            {data.summary.byCategory.map((c) => {
                                const pct = total > 0 ? Math.max(2, Math.round((Number(c.totalMinor) / total) * 100)) : 0;
                                return <li key={c.category}>
                                    <div className="flex justify-between gap-3 text-sm"><span>{c.label}</span><span className="font-semibold tabular-nums">{money(c.totalMinor)}</span></div>
                                    <div className="mt-1 h-2 rounded-full bg-slate-100 dark:bg-white/10" aria-hidden="true">
                                        <div className="h-2 rounded-full bg-brand" style={{ width: `${pct}%` }} />
                                    </div>
                                </li>;
                            })}
                        </ul>}
                </div>
            </div>

            <section className={panel} aria-label="Expenses">
                {data.expenses.length === 0
                    ? <div className="flex flex-col items-center gap-3 p-10 text-center">
                        <Receipt className="size-8 text-slate-400" />
                        <p className={muted}>No expenses in this period.</p>
                        <button type="button" className={secondaryBtn} onClick={() => setAdding(true)}>Add your first expense</button>
                    </div>
                    : <ul className="divide-y divide-slate-100 dark:divide-white/10">
                        {data.expenses.map((e) => <li key={e.id} className="flex items-center gap-3 px-4 py-3">
                            <div className="min-w-0 flex-1">
                                <p className="truncate font-semibold">{label(e.category)}</p>
                                <p className={`truncate text-xs ${muted}`}>{dateLabel(e.date)} · {MODES.find((m) => m[0] === e.paymentMode)?.[1] ?? e.paymentMode}{e.note ? ` · ${e.note}` : ''}</p>
                            </div>
                            <span className="font-semibold tabular-nums">{money(e.amountMinor)}</span>
                            <button type="button" onClick={() => void remove(e)} aria-label={`Delete ${label(e.category)} expense`} className="grid size-9 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"><Trash2 className="size-4" /></button>
                        </li>)}
                    </ul>}
            </section>
        </>}

        <AddExpense open={adding} onClose={() => setAdding(false)} categories={data?.categories ?? []} currency={data?.currency ?? 'INR'} onSaved={() => { setAdding(false); void load(); }} />
    </div>;
}

function AddExpense({ open, onClose, onSaved, categories, currency }: {
    open: boolean; onClose: () => void; onSaved: () => void; categories: { code: string; label: string }[]; currency: string;
}) {
    const [category, setCategory] = useState('RENT');
    const [amount, setAmount] = useState('');
    const [date, setDate] = useState(() => ymd(new Date()));
    const [mode, setMode] = useState('CASH');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [key, setKey] = useState(() => crypto.randomUUID());

    useEffect(() => {
        if (!open) return;
        setAmount(''); setNote(''); setError(''); setDate(ymd(new Date())); setKey(crypto.randomUUID());
    }, [open]);

    async function submit(e: FormEvent) {
        e.preventDefault();
        setBusy(true); setError('');
        try {
            await api('/api/expenses', {
                method: 'POST', idempotencyKey: key, headers: { 'X-Timezone': tz() },
                json: { category, amount: amount.trim(), date, paymentMode: mode, note: note.trim() || null },
            });
            onSaved();
        } catch (err) {
            setError(err instanceof ApiError || err instanceof Error ? err.message : 'Could not save it.');
        } finally {
            setBusy(false);
        }
    }

    return <GlassSheet open={open} onClose={onClose} title="Add expense">
        <form onSubmit={submit} className="space-y-4">
            <div>
                <label className={labelCls} htmlFor="exp-cat">Category</label>
                <select id="exp-cat" className={fieldCls} value={category} onChange={(e) => setCategory(e.target.value)}>
                    {categories.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}
                </select>
            </div>
            <div className="grid grid-cols-2 gap-3">
                <div>
                    <label className={labelCls} htmlFor="exp-amt">Amount ({currency})</label>
                    <input id="exp-amt" className={fieldCls} inputMode="decimal" required autoComplete="off" placeholder="0.00"
                        value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} />
                </div>
                <div>
                    <label className={labelCls} htmlFor="exp-date">Date</label>
                    <input id="exp-date" type="date" className={fieldCls} required value={date} max={ymd(new Date())} onChange={(e) => setDate(e.target.value)} />
                </div>
            </div>
            <fieldset>
                <legend className={labelCls}>Paid by</legend>
                <div className="grid grid-cols-4 gap-2">
                    {MODES.map(([code, name]) => <button key={code} type="button" aria-pressed={mode === code} onClick={() => setMode(code)}
                        className={`h-10 rounded-xl text-sm font-semibold transition ${mode === code ? 'bg-ink text-white dark:bg-white dark:text-ink' : 'border border-slate-200 hover:bg-slate-50 dark:border-white/10 dark:hover:bg-white/5'}`}>{name}</button>)}
                </div>
            </fieldset>
            <div>
                <label className={labelCls} htmlFor="exp-note">Note (optional)</label>
                <input id="exp-note" className={fieldCls} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. December shop rent" />
            </div>
            {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>}
            <div className="flex justify-end gap-2">
                <button type="button" className={secondaryBtn} onClick={onClose}>Cancel</button>
                <button type="submit" className={primaryBtn} disabled={busy || !amount}>{busy ? 'Saving…' : 'Save expense'}</button>
            </div>
        </form>
    </GlassSheet>;
}
