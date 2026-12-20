'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Plus, Receipt, Trash2, Wallet } from 'lucide-react';
import { Money } from '@/lib/accounting/money';
import { useConfirm } from '@/contexts/confirm-context';
import { api, ApiError } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { EmptyState, Hero, HeroPill, IconTile, LoadError, Row, SectionHeader, Spinner, brandBtn, inkBtn, pageTitle } from '@/components/dashboard/ui';
import GlassSheet, { fieldCls, labelCls, primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';

interface Expense { id: string; category: string; amountMinor: string; date: string; paymentMode: string; note: string | null }
interface ExpenseList {
    from: string; to: string; currency: string;
    categories: { code: string; label: string }[];
    expenses: Expense[];
    summary: { totalMinor: string; count: number; byCategory: { category: string; label: string; totalMinor: string; count: number }[] };
}

const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const dateLabel = (date: string) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date));
const stepCls = 'grid h-11 w-11 place-items-center rounded-full bg-panel text-ink hover:bg-slate-100 disabled:opacity-40 dark:text-white dark:hover:bg-white/10';
const MODES = [['CASH', 'Cash'], ['UPI', 'UPI'], ['BANK', 'Bank'], ['CARD', 'Card']] as const;

const monthRange = (m: Date) => {
    const now = new Date(), end = new Date(m.getFullYear(), m.getMonth() + 1, 0);
    return { from: ymd(m), to: ymd(end > now ? now : end) };
};
const thisMonth = () => new Date(new Date().getFullYear(), new Date().getMonth(), 1);

export default function ExpensesPage() {
    const confirm = useConfirm();
    const [month, setMonth] = useState(thisMonth);
    const [data, setData] = useState<ExpenseList>();
    const [error, setError] = useState('');
    const [adding, setAdding] = useState(false);
    const request = useRef<AbortController>(null);
    const range = useMemo(() => monthRange(month), [month]);
    const isThisMonth = month.getTime() === thisMonth().getTime();
    const step = (by: number) => { setData(undefined); setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1)); };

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
        if (!await confirm({ title: 'Delete expense?', body: `${label(e.category)}, ${money(e.amountMinor)}`, action: 'Delete', danger: true })) return;
        try {
            await api(`/api/expenses/${encodeURIComponent(e.id)}`, { method: 'DELETE' });
            await load();
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not delete it.');
        }
    }

    return <div className="mx-auto max-w-[720px] space-y-4 text-ink dark:text-white">
        <header className="flex items-center justify-between gap-3">
            <h1 className={pageTitle}>Expenses</h1>
            <button type="button" className={inkBtn} onClick={() => setAdding(true)}><Plus className="h-4 w-4" aria-hidden="true" /> Add expense</button>
        </header>
        <div className="flex items-center justify-between" role="group" aria-label="Month">
            <button type="button" onClick={() => step(-1)} aria-label="Previous month" className={stepCls}><ChevronLeft className="h-5 w-5" /></button>
            <p className="font-semibold" aria-live="polite">{month.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</p>
            <button type="button" onClick={() => step(1)} disabled={isThisMonth} aria-label="Next month" className={stepCls}><ChevronRight className="h-5 w-5" /></button>
        </div>
        {error && <LoadError message={error} onRetry={() => void load()} />}
        {!data && !error && <Spinner />}
        {data && <>
            <Hero label="Spent" value={money(data.summary.totalMinor)} pill={<HeroPill>{data.summary.count} {data.summary.count === 1 ? 'expense' : 'expenses'}</HeroPill>} />
            {data.expenses.length === 0 ? <div className="panel"><EmptyState icon={Receipt} title="No expenses this month" body="Rent, salaries, bills and other money the shop spends."><button type="button" className={brandBtn} onClick={() => setAdding(true)}>Add an expense</button></EmptyState></div> : <>
                <section>
                    <SectionHeader title="By category" />
                    <ul className="panel space-y-4 p-5">{data.summary.byCategory.map((c) => <li key={c.category}>
                        <div className="flex justify-between gap-3 text-sm"><span>{c.label}</span><span className="font-bold tabular-nums">{money(c.totalMinor)}</span></div>
                        <div className="mt-2 h-1.5 rounded-full bg-slate-500/10" aria-hidden="true"><div className="h-full rounded-full bg-brand" style={{ width: `${total > 0 ? Math.max(2, Math.round((Number(c.totalMinor) / total) * 100)) : 0}%` }} /></div>
                    </li>)}</ul>
                </section>
                <section>
                    <SectionHeader title="All expenses" count={data.expenses.length} />
                    <ul className="panel rows">{data.expenses.map((e) => <Row key={e.id} leading={<IconTile icon={Wallet} />} title={label(e.category)}
                        sub={`${dateLabel(e.date)} · ${MODES.find((m) => m[0] === e.paymentMode)?.[1] ?? e.paymentMode}${e.note ? ` · ${e.note}` : ''}`}
                        trailing={<><span className="shrink-0 text-[15px] font-bold tabular-nums">{money(e.amountMinor)}</span><button type="button" onClick={() => void remove(e)} aria-label={`Delete ${label(e.category)} expense`} className="-mr-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-500 hover:bg-red-600/10 hover:text-red-600"><Trash2 className="h-4 w-4" /></button></>} />)}</ul>
                </section>
            </>}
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
