'use client';

import { Suspense, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Download, Search, SlidersHorizontal, X } from 'lucide-react';
import { toCsv } from '@/lib/backup/format';
import {
    adminApi, ago, Button, cx, date, EmptyState, ErrorState, initials, inputClass, money, selectClass, num, PageHeader, PlanBadge, SkeletonRows,
    StatusBadge, TableShell, td, th, useAdminData, useConfirm,
} from '@/components/admin/ui';
import { GRANT_COPY, GRANTABLE } from '@/components/admin/plan-copy';

type Vendor = {
    id: string; businessName?: string; phoneNumber?: string; email?: string; currency?: string; createdAt?: string;
    customerCount: number; transactionCount: number; totalPending: number; lastActivityAt?: string | null;
    subscription: { planType: string; status: string; endDate?: string | null };
};
type Page = { data: Vendor[]; meta: { total: number; page: number; limit: number; pages: number } };

const SEGMENTS = [
    { value: 'ALL', label: 'All shops' },
    { value: 'NEW', label: 'New this week' },
    { value: 'TRIAL_ENDING', label: 'Trial ending' },
    { value: 'PAID', label: 'Paying' },
    { value: 'EXPIRING', label: 'Renewal due' },
    { value: 'SUSPENDED', label: 'Suspended' },
];
const SORTS = [
    { value: 'createdAt', label: 'Joined' },
    { value: 'pending', label: 'To collect' },
    { value: 'customers', label: 'Customers' },
    { value: 'transactions', label: 'Entries' },
];

export default function VendorsPage() {
    return <Suspense fallback={null}><Vendors /></Suspense>;
}

function Vendors() {
    const router = useRouter();
    const pathname = usePathname();
    const params = useSearchParams();
    const confirm = useConfirm();
    const get = (k: string, d: string) => params.get(k) || d;
    const filters = {
        search: get('search', ''), segment: get('segment', 'ALL'), plan: get('plan', 'ALL'), status: get('status', 'ALL'),
        sortBy: get('sortBy', 'createdAt'), sortOrder: get('sortOrder', 'desc'), page: get('page', '1'), limit: get('limit', '25'),
    };
    const [searchText, setSearchText] = useState(filters.search);
    const [selected, setSelected] = useState<Set<string>>(new Set());
    const [busy, setBusy] = useState(false);
    useEffect(() => setSearchText(filters.search), [filters.search]);

    const query = useMemo(() => new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '')).toString(), [params]);
    const { data, error, loading, reload } = useAdminData<Page>(`/api/admin/vendors?${query}`);
    useEffect(() => setSelected(new Set()), [query]);

    const set = (changes: Record<string, string>) => {
        const next = new URLSearchParams(params.toString());
        for (const [k, v] of Object.entries(changes)) {
            const defaults: Record<string, string> = { segment: 'ALL', plan: 'ALL', status: 'ALL', sortBy: 'createdAt', sortOrder: 'desc', page: '1', limit: '25' };
            if (!v || v === defaults[k]) next.delete(k); else next.set(k, v);
        }
        if (!('page' in changes)) next.delete('page');
        router.replace(`${pathname}${next.size ? `?${next}` : ''}`, { scroll: false });
    };

    // Search as you type, after a short pause.
    useEffect(() => {
        if (searchText === filters.search) return;
        const t = setTimeout(() => set({ search: searchText.trim() }), 300);
        return () => clearTimeout(t);
    }, [searchText]);

    const rows = data?.data ?? [];
    const meta = data?.meta;
    const allOnPage = rows.length > 0 && rows.every(r => selected.has(r.id));
    const activeFilters = [
        filters.plan !== 'ALL' && { key: 'plan', label: `Plan: ${filters.plan.toLowerCase()}` },
        filters.status !== 'ALL' && { key: 'status', label: `Status: ${filters.status.toLowerCase()}` },
        filters.search && { key: 'search', label: `“${filters.search}”` },
    ].filter(Boolean) as { key: string; label: string }[];

    const sortBy = (key: string) => set(filters.sortBy === key
        ? { sortOrder: filters.sortOrder === 'desc' ? 'asc' : 'desc' }
        : { sortBy: key, sortOrder: 'desc' });

    const bulk = async (action: 'SET_PLAN' | 'SET_STATUS', value: string) => {
        const n = selected.size;
        const ok = await confirm({
            title: action === 'SET_PLAN' ? `Change ${n} shop${n > 1 ? 's' : ''} to ${value.toLowerCase()}?` : `${value === 'SUSPENDED' ? 'Suspend' : 'Reactivate'} ${n} shop${n > 1 ? 's' : ''}?`,
            body: action === 'SET_PLAN' ? GRANT_COPY[value] : value === 'SUSPENDED'
                ? 'They will be signed out and cannot use Kada Ledger until reactivated. Their data is kept.'
                : 'They can sign in and use Kada Ledger again.',
            confirmLabel: action === 'SET_PLAN' ? 'Change plan' : value === 'SUSPENDED' ? 'Suspend' : 'Reactivate',
            danger: value === 'SUSPENDED',
        });
        if (!ok) return;
        setBusy(true);
        try {
            await adminApi('/api/admin/vendors/bulk', { method: 'PATCH', body: JSON.stringify({ vendorIds: [...selected], action, value }) });
            toast.success(`Updated ${n} shop${n > 1 ? 's' : ''}`);
            setSelected(new Set());
            reload();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not update');
        } finally {
            setBusy(false);
        }
    };

    const exportCsv = () => {
        const list = selected.size ? rows.filter(r => selected.has(r.id)) : rows;
        const csv = toCsv(['Shop ID', 'Shop', 'Phone', 'Email', 'Plan', 'Plan ends', 'Status', 'Customers', 'Entries', 'Currency', 'To collect', 'Last entry', 'Joined'],
            list.map(v => [v.id, v.businessName, v.phoneNumber, v.email, v.subscription?.planType, v.subscription?.endDate ?? '', v.subscription?.status,
                v.customerCount, v.transactionCount, v.currency || 'INR', v.totalPending, v.lastActivityAt ?? '', v.createdAt ?? '']));
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        const a = Object.assign(document.createElement('a'), { href: url, download: `kada-shops-${new Date().toISOString().slice(0, 10)}.csv` });
        a.click();
        URL.revokeObjectURL(url);
    };

    const sortHead = (k: string, children: React.ReactNode, right?: boolean) => (
        <th className={cx(th, right && 'text-right')} aria-sort={filters.sortBy === k ? (filters.sortOrder === 'asc' ? 'ascending' : 'descending') : 'none'}>
            <button type="button" onClick={() => sortBy(k)} className={cx('inline-flex items-center gap-1 hover:text-slate-900', filters.sortBy === k && 'text-slate-900')}>
                {children}
                {filters.sortBy === k && (filters.sortOrder === 'asc' ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden />)}
            </button>
        </th>
    );

    return (
        <>
            <PageHeader
                title="Shops"
                description={meta ? `${num(meta.total)} shop${meta.total === 1 ? '' : 's'} match` : 'Every business on Kada Ledger'}
                actions={<Button onClick={exportCsv} disabled={!rows.length} icon={<Download className="h-4 w-4" aria-hidden />}>{selected.size ? `Export ${selected.size}` : 'Export page'}</Button>}
            />

            {/* Saved views */}
            <div className="mb-3 flex gap-1.5 overflow-x-auto pb-1" role="tablist" aria-label="Views">
                {SEGMENTS.map(s => (
                    <button
                        key={s.value} type="button" role="tab" aria-selected={filters.segment === s.value}
                        onClick={() => set({ segment: s.value })}
                        className={cx('shrink-0 rounded-full px-3 py-1.5 text-[13px] font-medium transition',
                            filters.segment === s.value ? 'bg-slate-900 text-white' : 'bg-white text-slate-600 ring-1 ring-inset ring-slate-200 hover:bg-slate-100')}
                    >{s.label}</button>
                ))}
            </div>

            {error && <div className="mb-4"><ErrorState message={error} onRetry={reload} /></div>}

            <TableShell
                toolbar={
                    selected.size > 0 ? (
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="mr-2 text-sm font-medium text-slate-900">{selected.size} selected</span>
                            <select
                                aria-label="Change plan for selected shops" disabled={busy} value=""
                                onChange={e => e.target.value && bulk('SET_PLAN', e.target.value)}
                                className={selectClass}
                            >
                                <option value="">Change plan…</option>
                                {GRANTABLE.map(p => <option key={p} value={p}>{p[0] + p.slice(1).toLowerCase()}</option>)}
                            </select>
                            <Button size="sm" disabled={busy} onClick={() => bulk('SET_STATUS', 'ACTIVE')}>Reactivate</Button>
                            <Button size="sm" disabled={busy} onClick={() => bulk('SET_STATUS', 'SUSPENDED')} className="!text-red-700">Suspend</Button>
                            <Button size="sm" variant="ghost" onClick={() => setSelected(new Set())} className="ml-auto">Clear</Button>
                        </div>
                    ) : (
                        <div className="flex flex-wrap items-center gap-2">
                            <div className="relative min-w-[220px] flex-1">
                                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                                <input value={searchText} onChange={e => setSearchText(e.target.value)} placeholder="Name, phone or shop ID" aria-label="Search shops" className={cx(inputClass, 'pl-9')} />
                            </div>
                            <SlidersHorizontal className="ml-1 hidden h-4 w-4 text-slate-400 sm:block" aria-hidden />
                            <select aria-label="Plan" value={filters.plan} onChange={e => set({ plan: e.target.value })} className={selectClass}>
                                <option value="ALL">Any plan</option>
                                {['FREE', 'TRIAL', 'MONTHLY', 'YEARLY', 'LIFETIME'].map(p => <option key={p} value={p}>{p[0] + p.slice(1).toLowerCase()}</option>)}
                            </select>
                            <select aria-label="Status" value={filters.status} onChange={e => set({ status: e.target.value })} className={selectClass}>
                                <option value="ALL">Any status</option>
                                <option value="ACTIVE">Active</option>
                                <option value="SUSPENDED">Suspended</option>
                            </select>
                            <select aria-label="Sort by" value={filters.sortBy} onChange={e => set({ sortBy: e.target.value })} className={selectClass}>
                                {SORTS.map(s => <option key={s.value} value={s.value}>Sort: {s.label}</option>)}
                            </select>
                        </div>
                    )
                }
                footer={meta && (
                    <>
                        <span>
                            {meta.total ? `${num((meta.page - 1) * meta.limit + 1)}–${num(Math.min(meta.page * meta.limit, meta.total))} of ${num(meta.total)}` : 'No results'}
                        </span>
                        <div className="flex items-center gap-2">
                            <select aria-label="Rows per page" value={filters.limit} onChange={e => set({ limit: e.target.value })} className={cx(selectClass, 'h-8 text-[13px]')}>
                                {['10', '25', '50', '100'].map(n => <option key={n} value={n}>{n} per page</option>)}
                            </select>
                            <Button size="sm" aria-label="Previous page" disabled={meta.page <= 1} onClick={() => set({ page: String(meta.page - 1) })} icon={<ChevronLeft className="h-4 w-4" aria-hidden />} />
                            <span className="tabular-nums">Page {meta.page} of {Math.max(1, meta.pages)}</span>
                            <Button size="sm" aria-label="Next page" disabled={meta.page >= meta.pages} onClick={() => set({ page: String(meta.page + 1) })} icon={<ChevronRight className="h-4 w-4" aria-hidden />} />
                        </div>
                    </>
                )}
            >
                {activeFilters.length > 0 && (
                    <caption className="border-b border-slate-200 px-3 py-2 text-left">
                        <span className="flex flex-wrap items-center gap-1.5">
                            {activeFilters.map(f => (
                                <button key={f.key} type="button" onClick={() => set({ [f.key]: '' })}
                                    className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
                                    {f.label}<X className="h-3 w-3" aria-label="Remove filter" />
                                </button>
                            ))}
                            <button type="button" onClick={() => set({ plan: '', status: '', search: '' })} className="px-1 text-xs font-medium text-[#a8431f] hover:underline">Clear all</button>
                        </span>
                    </caption>
                )}
                <thead className="bg-slate-50">
                    <tr>
                        <th className="w-10 px-4 py-2.5">
                            <input type="checkbox" aria-label="Select all on this page" checked={allOnPage} disabled={!rows.length}
                                onChange={() => setSelected(allOnPage ? new Set() : new Set(rows.map(r => r.id)))} className="h-4 w-4 rounded border-slate-300 accent-[#c4532b]" />
                        </th>
                        <th className={th}>Shop</th>
                        <th className={th}>Plan</th>
                        <th className={th}>Status</th>
                        {sortHead('customers', 'Customers', true)}
                        {sortHead('transactions', 'Entries', true)}
                        {sortHead('pending', 'To collect', true)}
                        <th className={th}>Last entry</th>
                        {sortHead('createdAt', 'Joined')}
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                    {loading && !data ? <SkeletonRows cols={9} /> : rows.length === 0 ? (
                        <tr><td colSpan={9}>
                            <EmptyState title="No shops match" description="Try another view, or clear the search and filters."
                                action={<Button size="sm" onClick={() => router.replace(pathname)}>Reset</Button>} />
                        </td></tr>
                    ) : rows.map(v => {
                        const end = v.subscription?.endDate;
                        return (
                            <tr key={v.id} className={cx('group hover:bg-slate-50', selected.has(v.id) && 'bg-[#fff8f4]', loading && 'opacity-60')}>
                                <td className="px-4 py-3">
                                    <input type="checkbox" aria-label={`Select ${v.businessName || v.id}`} checked={selected.has(v.id)}
                                        onChange={() => setSelected(s => { const n = new Set(s); if (n.has(v.id)) n.delete(v.id); else n.add(v.id); return n; })}
                                        className="h-4 w-4 rounded border-slate-300 accent-[#c4532b]" />
                                </td>
                                <td className={cx(td, 'max-w-[280px]')}>
                                    <Link href={`/admin/vendors/${v.id}`} className="flex items-center gap-3">
                                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{initials(v.businessName)}</span>
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium text-slate-900 group-hover:text-[#a8431f]">{v.businessName || 'Unnamed shop'}</span>
                                            <span className="block truncate text-xs text-slate-500">{v.phoneNumber || v.email || v.id}</span>
                                        </span>
                                    </Link>
                                </td>
                                <td className={td}>
                                    <div className="flex flex-col items-start gap-0.5">
                                        <PlanBadge plan={v.subscription?.planType} />
                                        {end && v.subscription.planType !== 'FREE' && <span className="text-[11px] text-slate-500">ends {date(end)}</span>}
                                    </div>
                                </td>
                                <td className={td}><StatusBadge status={v.subscription?.status} /></td>
                                <td className={cx(td, 'text-right tabular-nums')}>{num(v.customerCount)}</td>
                                <td className={cx(td, 'text-right tabular-nums')}>{num(v.transactionCount)}</td>
                                <td className={cx(td, 'text-right tabular-nums font-medium', v.totalPending > 0 ? 'text-slate-900' : v.totalPending < 0 ? 'text-emerald-700' : 'text-slate-400')}>
                                    {money(v.totalPending, v.currency || 'INR', false, true)}
                                </td>
                                <td className={cx(td, 'text-slate-500')}>{v.lastActivityAt ? ago(v.lastActivityAt) : <span className="text-slate-400">Never</span>}</td>
                                <td className={cx(td, 'text-slate-500')}>{date(v.createdAt)}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </TableShell>
        </>
    );
}
