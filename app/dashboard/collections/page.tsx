'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { ArrowUpRight, CalendarClock, ChevronRight, CircleDollarSign, Clock3, ListChecks, Search } from 'lucide-react';
import { Money } from '@/lib/accounting/money';
import { api, ApiError } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { type CollectionCustomer, type CollectionsOverview, followUpNoteLimit } from '@/lib/collections/overview';

type Filter = 'All balances' | 'Overdue' | 'Follow-ups due';
const pageSize = 30;
const panel = 'rounded-2xl border border-slate-200 bg-white dark:border-white/10 dark:bg-white/[0.04]';
const muted = 'text-slate-600 dark:text-slate-300';
const button = 'inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50 dark:border-white/15 dark:hover:bg-white/10';
const dateLabel = (date: string) => new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).format(new Date(date));
const message = (error: unknown) => error instanceof Error ? error.message : 'Please try again.';

export default function CollectionsPage() {
    const [data, setData] = useState<CollectionsOverview>();
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [filter, setFilter] = useState<Filter>('All balances');
    const [search, setSearch] = useState('');
    const [shown, setShown] = useState(pageSize);
    const [editing, setEditing] = useState<CollectionCustomer | null>(null);
    const request = useRef<AbortController>(null);
    const load = useCallback(async () => {
        request.current?.abort();
        const controller = new AbortController();
        request.current = controller;
        const { signal } = controller;
        setError('');
        try {
            const overview = await api<CollectionsOverview>('/api/collections', {
                signal, cache: 'no-store', headers: { 'X-Timezone': Intl.DateTimeFormat().resolvedOptions().timeZone },
            });
            if (!signal.aborted) setData(overview);
        } catch (failure) {
            if (!signal.aborted) setError(message(failure));
        }
    }, []);
    useEffect(() => {
        void load();
        return () => request.current?.abort();
    }, [load]);

    const filters: Filter[] = data?.isPro ? ['All balances', 'Overdue', 'Follow-ups due'] : ['All balances', 'Overdue'];
    const activeFilter = filters.includes(filter) ? filter : 'All balances';
    const rows = data?.customers.filter(row => {
        if (activeFilter === 'Overdue' && !row.daysOverdue) return false;
        if (activeFilter === 'Follow-ups due' && (!row.followUp?.nextDate || row.followUp.nextDate > data.today)) return false;
        return row.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase());
    }) ?? [];
    const money = (value: string) => data ? formatMoney(new Money(value, data.currency).toMajor(), data.currency) : '';

    return <div className="mx-auto max-w-6xl space-y-6 text-ink dark:text-white">
        <header className="flex flex-wrap items-end justify-between gap-3">
            <div>
                <h1 className="font-display text-3xl font-bold tracking-tight">Collections</h1>
                <p className={`mt-1 text-sm ${muted}`}>See who owes you and which balances need attention.</p>
            </div>
            {data && <button type="button" className={button} onClick={() => void load()}>Refresh</button>}
        </header>
        {notice && <p role="status" className="text-sm font-medium text-emerald-700 dark:text-emerald-300">{notice}</p>}
        {error && <div role="alert" className={`${panel} flex flex-wrap items-center justify-between gap-3 p-4 text-sm text-red-700 dark:text-red-300`}>
            {error} <button className={button} onClick={() => void load()}>Try again</button>
        </div>}
        {!data && !error && <p role="status" className={muted}>Loading collections…</p>}
        {data && <>
            <dl className={`grid gap-3 ${data.isPro ? 'md:grid-cols-3' : 'sm:grid-cols-2'}`}>
                <div className="rounded-2xl bg-ink p-5 text-white">
                    <dt className="flex items-center gap-2 text-sm text-slate-200"><CircleDollarSign className="size-4 text-sun" /> To collect</dt>
                    <dd className="mt-2 break-all font-display text-3xl font-bold">{money(data.outstanding.amountMinor)}</dd>
                    <dd className="mt-1 text-sm text-slate-300">{data.outstanding.count} customers with a balance</dd>
                </div>
                <div className={`${panel} p-5`}>
                    <dt className={`flex items-center gap-2 text-sm ${muted}`}><Clock3 className="size-4" /> Overdue</dt>
                    <dd className="mt-2 break-all font-display text-3xl font-bold">{money(data.overdue.amountMinor)}</dd>
                    <dd className={`mt-1 text-sm ${muted}`}>{data.overdue.count} customers past their due date</dd>
                </div>
                {data.isPro && <div className={`${panel} p-5`}>
                    <dt className={`flex items-center gap-2 text-sm ${muted}`}><ListChecks className="size-4" /> Follow-ups due</dt>
                    <dd className="mt-2 font-display text-3xl font-bold">{data.followUpsDue}</dd>
                    <dd className={`mt-1 text-sm ${muted}`}>Scheduled for today or earlier</dd>
                </div>}
            </dl>

            {data.aging ? <details className={`${panel} px-5 py-4`}>
                <summary className="cursor-pointer font-semibold">Balance aging</summary>
                <p className={`mt-2 text-sm ${muted}`}>Each customer’s outstanding balance is grouped by the due date in their khata.</p>
                <dl className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">{data.aging.map(bucket => <div key={bucket.label} className="rounded-xl bg-slate-50 p-3 dark:bg-white/5">
                    <dt className={`text-sm ${muted}`}>{bucket.label}</dt>
                    <dd className="mt-1 break-all font-semibold">{money(bucket.amountMinor)}</dd>
                    <dd className={`text-xs ${muted}`}>{bucket.count} customers</dd>
                </div>)}</dl>
            </details> : <div className={`${panel} flex flex-wrap items-center justify-between gap-3 p-4 sm:px-5`}>
                <div>
                    <h2 className="font-semibold">Plan your follow-ups with Pro</h2>
                    <p className={`mt-1 text-sm ${muted}`}>Schedule the next call, keep a note, and see how long balances have been overdue.</p>
                </div>
                <Link href="/dashboard/settings#billing" className={button}>View plan <ArrowUpRight className="size-4" aria-hidden="true" /></Link>
            </div>}

            <section className={panel} aria-labelledby="receivables-heading">
                <div className="space-y-3 p-4 sm:p-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <h2 id="receivables-heading" className="font-display text-xl font-bold">Customer balances</h2>
                        {data.customers.length > 0 && <label className="flex min-h-10 items-center gap-2 rounded-xl border border-slate-200 px-3 focus-within:ring-2 focus-within:ring-blue-500 dark:border-white/15">
                            <Search className="size-4" aria-hidden="true" />
                            <input type="search" className="w-44 bg-transparent text-sm outline-none" placeholder="Search by name" aria-label="Search customers by name" value={search}
                                onChange={event => { setSearch(event.target.value); setShown(pageSize); }} />
                        </label>}
                    </div>
                    {data.customers.length > 0 && <div className="flex flex-wrap gap-2" role="group" aria-label="Filter customer balances">{filters.map(value => <button key={value} type="button" aria-pressed={value === activeFilter}
                        onClick={() => { setFilter(value); setShown(pageSize); }}
                        className={`${button} ${value === activeFilter ? 'bg-ink text-white hover:bg-ink/90 dark:bg-white dark:text-ink dark:hover:bg-slate-100' : ''}`}>{value}</button>)}</div>}
                </div>
                {rows.length === 0 && <div className="border-t border-slate-100 px-5 py-8 text-center dark:border-white/10">
                    <p className="font-semibold">{data.customers.length ? 'No matching balances' : 'No outstanding balances'}</p>
                    <p className={`mt-1 text-sm ${muted}`}>{data.customers.length ? 'Try a different name or filter.' : 'Customer credit will appear here after you record it.'}</p>
                    {!data.customers.length && <Link href="/dashboard/customers" className={`${button} mt-4`}>Open customer khata</Link>}
                </div>}
                <ul className="divide-y divide-slate-100 dark:divide-white/10">
                    {rows.slice(0, shown).map(row => <li key={row.id} className="grid gap-3 border-slate-100 px-4 py-4 first:border-t dark:border-white/10 sm:px-5 md:grid-cols-[minmax(0,1fr)_auto] md:items-center">
                        <div className="min-w-0">
                            <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                                <Link className="break-words font-semibold hover:underline" href={`/dashboard/customers/${encodeURIComponent(row.id)}`}>{row.name}</Link>
                                <span className="font-medium tabular-nums">{money(row.balanceMinor)}</span>
                            </div>
                            <p className={`mt-1 text-sm ${row.daysOverdue ? 'text-amber-800 dark:text-amber-300' : muted}`}>
                                {row.daysOverdue ? `${row.daysOverdue} ${row.daysOverdue === 1 ? 'day' : 'days'} overdue` : row.dueDate === data.today ? 'Due today' : row.dueDate ? `Due ${dateLabel(row.dueDate)}` : 'No due date'}
                            </p>
                            {row.followUp?.nextDate && <p className={`mt-1 text-sm font-medium ${muted}`}>Follow up {row.followUp.nextDate === data.today ? 'today' : dateLabel(row.followUp.nextDate)}</p>}
                            {row.followUp?.note && <p className={`mt-1 break-words whitespace-pre-wrap text-sm ${muted}`}>{row.followUp.note}</p>}
                        </div>
                        <div className="flex flex-wrap gap-2">
                            {data.isPro && <button type="button" className={button} onClick={() => { setNotice(''); setEditing(row); }}><CalendarClock className="size-4" aria-hidden="true" />{row.followUp ? 'Edit follow-up' : 'Set follow-up'}</button>}
                            <Link className={button} href={`/dashboard/customers/${encodeURIComponent(row.id)}`}>Open khata <ChevronRight className="size-4" aria-hidden="true" /></Link>
                        </div>
                    </li>)}
                </ul>
                {shown < rows.length && <div className="p-4 text-center"><button type="button" className={button} onClick={() => setShown(shown + pageSize)}>Show more customers</button></div>}
            </section>
        </>}
        {editing && <FollowUpDialog key={editing.id} row={editing} onClose={() => setEditing(null)} onSaved={() => {
            setEditing(null);
            setNotice('Follow-up updated.');
            void load();
        }} onRefresh={() => { setEditing(null); void load(); }} />}
    </div>;
}

function FollowUpDialog({ row, onClose, onSaved, onRefresh }: { row: CollectionCustomer; onClose: () => void; onSaved: () => void; onRefresh: () => void }) {
    const dialog = useRef<HTMLDialogElement>(null);
    const dateInput = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [stale, setStale] = useState(false);
    useEffect(() => { dialog.current?.showModal(); }, []);

    async function save(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const fields = new FormData(event.currentTarget);
        setBusy(true);
        setError('');
        try {
            await api('/api/collections', { method: 'PATCH', json: { customerId: row.id, nextDate: fields.get('nextDate') || null, note: fields.get('note'), revision: row.followUp?.revision ?? null } });
            onSaved();
        } catch (failure) {
            setError(message(failure));
            setStale(failure instanceof ApiError && failure.status === 409);
            setBusy(false);
        }
    }

    return <dialog ref={dialog} aria-labelledby="follow-up-heading" className={`${panel} m-auto w-[min(32rem,calc(100%-2rem))] p-5 text-ink backdrop:bg-slate-950/60 dark:bg-slate-900 dark:text-white sm:p-6`}
        onCancel={event => { event.preventDefault(); if (!busy) onClose(); }}>
        <form className="space-y-4" onSubmit={save}>
            <h2 id="follow-up-heading" className="font-display text-xl font-bold">Follow up with {row.name}</h2>
            <label className="block text-sm font-medium">Next follow-up date
                <input ref={dateInput} type="date" name="nextDate" min="0001-01-01" max="9999-12-31" defaultValue={row.followUp?.nextDate ?? ''} disabled={busy} className={`${button} mt-1 block w-full justify-start font-normal`} />
            </label>
            <button type="button" disabled={busy} onClick={() => { if (dateInput.current) dateInput.current.value = ''; }} className="text-sm font-medium underline">Clear date</button>
            <label className="block text-sm font-medium">Private note
                <textarea name="note" defaultValue={row.followUp?.note ?? ''} maxLength={followUpNoteLimit} disabled={busy} rows={3} placeholder="Promised to pay after Friday’s delivery" className="mt-1 block w-full rounded-xl border border-slate-200 bg-transparent p-3 font-normal dark:border-white/15" />
            </label>
            {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
            <div className="flex flex-wrap justify-end gap-2">
                <button type="button" disabled={busy} onClick={onClose} className={button}>Cancel</button>
                {stale ? <button type="button" onClick={onRefresh} className={button}>Refresh collections</button> :
                    <button type="submit" disabled={busy} className={`${button} bg-ink text-white hover:bg-ink/90 dark:bg-white dark:text-ink dark:hover:bg-slate-100`}>{busy ? 'Saving…' : 'Save follow-up'}</button>}
            </div>
        </form>
    </dialog>;
}
