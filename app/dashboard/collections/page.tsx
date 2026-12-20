'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { CalendarClock, ChevronDown, ChevronRight, Clock3, Search } from 'lucide-react';
import GlassSheet, { fieldCls, labelCls } from '@/components/ui/glass-sheet';
import { Avatar, BRAND_TILE, DueChip, EmptyState, HERO_CREDIT, Hero, HeroPill, IconTile, LoadError, Pills, Row, Spinner, brandBtn, pageTitle, searchField, softBtn } from '@/components/dashboard/ui';
import { Money } from '@/lib/accounting/money';
import { api, ApiError } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { type CollectionCustomer, type CollectionsOverview, followUpNoteLimit } from '@/lib/collections/overview';

type Filter = 'All balances' | 'Overdue' | 'Follow-ups due';
const pageSize = 30;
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

    return <div className="mx-auto max-w-[720px] space-y-4 text-ink dark:text-white">
        <h1 className={pageTitle}>Collections</h1>
        {notice && <p role="status" className="text-sm font-medium text-emerald-600">{notice}</p>}
        {error && <LoadError message={error} onRetry={() => void load()} />}
        {!data && !error && <Spinner />}
        {data && <>
            <Hero label="To collect" value={money(data.outstanding.amountMinor)} pill={<HeroPill>{data.outstanding.count} {data.outstanding.count === 1 ? 'customer' : 'customers'} with a balance</HeroPill>}
                figures={[
                    { label: `Overdue · ${data.overdue.count}`, value: money(data.overdue.amountMinor), tone: HERO_CREDIT },
                    data.isPro ? { label: 'Follow-ups due', value: String(data.followUpsDue) } : { label: 'Not overdue', value: money(String(BigInt(data.outstanding.amountMinor) - BigInt(data.overdue.amountMinor))) },
                ]} />

            {data.aging ? <details className="panel group">
                <summary className="flex min-h-[60px] cursor-pointer list-none items-center gap-3 px-4 py-2.5 [&::-webkit-details-marker]:hidden">
                    <IconTile icon={Clock3} /><span className="min-w-0 flex-1"><span className="block text-[15px] font-semibold">Balance aging</span><span className="block text-[13px] text-slate-500">How long balances have been due</span></span>
                    <ChevronDown className="h-5 w-5 text-slate-400 transition group-open:rotate-180" aria-hidden="true" />
                </summary>
                <dl className="space-y-1 border-t border-border px-4 py-3">{data.aging.map((bucket) => <div key={bucket.label} className="flex items-baseline justify-between gap-3 py-1.5">
                    <dt className="text-sm">{bucket.label} <span className="text-slate-500">· {bucket.count}</span></dt><dd className="text-sm font-bold tabular-nums">{money(bucket.amountMinor)}</dd>
                </div>)}</dl>
            </details> : <ul className="panel rows"><Row chevron href="/dashboard/settings#billing" leading={<IconTile icon={CalendarClock} tone={BRAND_TILE} />} title="Plan your follow-ups with Pro" sub="Set the next call, keep a note, see balance aging" /></ul>}

            {data.customers.length > 0 && <>
                <label className="relative block">
                    <span className="sr-only">Search customers by name</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                    <input type="search" className={searchField} placeholder="Search by name" value={search} onChange={(event) => { setSearch(event.target.value); setShown(pageSize); }} />
                </label>
                <Pills label="Filter customer balances" value={activeFilter} onChange={(value) => { setFilter(value); setShown(pageSize); }} options={filters.map((id) => ({ id, label: id }))} />
            </>}
            {rows.length === 0 && <div className="panel"><EmptyState icon={CalendarClock} title={data.customers.length ? 'No matching balances' : 'No outstanding balances'}
                body={data.customers.length ? 'Try a different name or filter.' : 'Customer credit will appear here after you record it.'} /></div>}
            <ul className="space-y-3">
                {rows.slice(0, shown).map((row) => <li key={row.id} className="panel overflow-hidden">
                    <Link href={`/dashboard/customers/${encodeURIComponent(row.id)}`} className="flex items-center gap-3 px-4 py-3 hover:bg-slate-50 dark:hover:bg-white/5">
                        <Avatar name={row.name} />
                        <span className="min-w-0 flex-1"><span className="block truncate text-[15px] font-semibold">{row.name}</span><span className="mt-0.5 block text-[13px] text-slate-500">{row.dueDate ? <DueChip date={row.dueDate} /> : 'No due date'}</span></span>
                        <span className="shrink-0 text-[15px] font-bold tabular-nums text-red-600">{money(row.balanceMinor)}</span>
                        <ChevronRight className="h-5 w-5 shrink-0 text-slate-400" aria-hidden="true" />
                    </Link>
                    {data.isPro && <div className="flex items-center justify-between gap-3 border-t border-border py-1 pl-4 pr-2">
                        <p className="min-w-0 break-words text-[13px] text-slate-500">{row.followUp?.nextDate && <span className="font-semibold text-ink dark:text-white">Follow up {row.followUp.nextDate === data.today ? 'today' : dateLabel(row.followUp.nextDate)}</span>}{row.followUp?.nextDate && row.followUp.note && ' · '}{row.followUp?.note || (!row.followUp?.nextDate && 'No follow-up planned')}</p>
                        <button type="button" className="shrink-0 rounded-xl px-3 text-[13px] font-semibold text-brand-strong hover:bg-brand-soft" onClick={() => { setNotice(''); setEditing(row); }}>{row.followUp ? 'Edit follow-up' : 'Set follow-up'}</button>
                    </div>}
                </li>)}
            </ul>
            {shown < rows.length && <div className="text-center"><button type="button" className={softBtn} onClick={() => setShown(shown + pageSize)}>Show more customers</button></div>}
        </>}
        {editing && <FollowUpDialog key={editing.id} row={editing} onClose={() => setEditing(null)} onSaved={() => {
            setEditing(null);
            setNotice('Follow-up updated.');
            void load();
        }} onRefresh={() => { setEditing(null); void load(); }} />}
    </div>;
}

function FollowUpDialog({ row, onClose, onSaved, onRefresh }: { row: CollectionCustomer; onClose: () => void; onSaved: () => void; onRefresh: () => void }) {
    const dateInput = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const [stale, setStale] = useState(false);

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

    return <GlassSheet open onClose={() => { if (!busy) onClose(); }} title={`Follow up with ${row.name}`}>
        <form className="space-y-4" onSubmit={save}>
            <div>
                <div className="flex items-baseline justify-between"><label htmlFor="fu-date" className={labelCls}>Next follow-up date</label>
                    <button type="button" disabled={busy} onClick={() => { if (dateInput.current) dateInput.current.value = ''; }} className="!min-h-8 text-[13px] font-semibold text-brand-strong">Clear</button></div>
                <input id="fu-date" ref={dateInput} type="date" name="nextDate" min="0001-01-01" max="9999-12-31" defaultValue={row.followUp?.nextDate ?? ''} disabled={busy} className={fieldCls} />
            </div>
            <div>
                <label htmlFor="fu-note" className={labelCls}>Private note</label>
                <textarea id="fu-note" name="note" defaultValue={row.followUp?.note ?? ''} maxLength={followUpNoteLimit} disabled={busy} rows={3} placeholder="Promised to pay after Friday’s delivery" className={`${fieldCls} !h-auto py-3`} />
            </div>
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            {stale ? <button type="button" onClick={onRefresh} className={`${brandBtn} w-full`}>Refresh collections</button>
                : <button type="submit" disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : 'Save follow-up'}</button>}
        </form>
    </GlassSheet>;
}
