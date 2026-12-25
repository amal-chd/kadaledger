'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, RefreshCw } from 'lucide-react';
import {
    Badge, Button, cx, date, EmptyState, ErrorState, money, num, PageHeader, selectClass, SkeletonRows, TableShell, td, th, useAdminData,
} from '@/components/admin/ui';

type Entry = {
    id: string; type: string; amount?: number; amountMinor?: string; description?: string; date?: unknown; source?: string;
    reversedBy?: string; reversalOf?: string;
    vendor: { id: string; businessName?: string; currency?: string };
    customer: { name?: string; phoneNumber?: string } | null;
};
type Page = { data: Entry[]; meta: { total: number; page: number; limit: number; pages: number } };

const minor = (m: string, cur: string) => Number(m) / (['KWD', 'BHD', 'OMR'].includes(cur) ? 1000 : 100);

export default function TransactionsPage() {
    const [page, setPage] = useState(1);
    const [type, setType] = useState('ALL');
    const [limit, setLimit] = useState(25);
    const { data, error, loading, reload } = useAdminData<Page>(`/api/admin/transactions?page=${page}&limit=${limit}&type=${type}`);
    const rows = data?.data ?? [];
    const meta = data?.meta;

    return (
        <>
            <PageHeader
                title="Ledger activity"
                description="Every credit and payment shops record, newest first. Use it to spot unusual entries and check a shop's activity."
                actions={<Button onClick={reload} loading={loading && Boolean(data)} icon={<RefreshCw className="h-4 w-4" aria-hidden />}>Refresh</Button>}
            />
            {error && <div className="mb-4"><ErrorState message={error} onRetry={reload} /></div>}
            <TableShell
                toolbar={
                    <div className="flex flex-wrap items-center gap-2">
                        <div role="tablist" aria-label="Entry type" className="flex gap-1 rounded-lg bg-slate-100 p-1">
                            {[['ALL', 'All entries'], ['CREDIT', 'Credit given'], ['PAYMENT', 'Payments']].map(([v, l]) => (
                                <button key={v} type="button" role="tab" aria-selected={type === v} onClick={() => { setType(v); setPage(1); }}
                                    className={cx('rounded-md px-3 py-1 text-[13px] font-medium transition', type === v ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900')}>{l}</button>
                            ))}
                        </div>
                        {meta && <span className="ml-auto text-[13px] text-slate-500">{num(meta.total)} entries</span>}
                    </div>
                }
                footer={meta && (
                    <>
                        <span>{meta.total ? `${num((meta.page - 1) * meta.limit + 1)}–${num(Math.min(meta.page * meta.limit, meta.total))} of ${num(meta.total)}` : 'No entries'}</span>
                        <div className="flex items-center gap-2">
                            <select aria-label="Rows per page" value={limit} onChange={e => { setLimit(Number(e.target.value)); setPage(1); }} className={cx(selectClass, 'h-8 text-[13px]')}>
                                {[25, 50, 100].map(n => <option key={n} value={n}>{n} per page</option>)}
                            </select>
                            <Button size="sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(p => p - 1)} icon={<ChevronLeft className="h-4 w-4" aria-hidden />} />
                            <span className="tabular-nums">Page {meta.page} of {Math.max(1, meta.pages)}</span>
                            <Button size="sm" aria-label="Next page" disabled={page >= meta.pages} onClick={() => setPage(p => p + 1)} icon={<ChevronRight className="h-4 w-4" aria-hidden />} />
                        </div>
                    </>
                )}
            >
                <thead className="bg-slate-50">
                    <tr>
                        <th className={th}>Date</th>
                        <th className={th}>Shop</th>
                        <th className={th}>Customer</th>
                        <th className={th}>Type</th>
                        <th className={th}>Note</th>
                        <th className={cx(th, 'text-right')}>Amount</th>
                    </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 bg-white">
                    {loading && !data ? <SkeletonRows cols={6} /> : rows.length === 0 ? (
                        <tr><td colSpan={6}><EmptyState title="No entries" description={type === 'ALL' ? 'Shops have not recorded any credit or payments yet.' : 'Nothing of this type yet.'} /></td></tr>
                    ) : rows.map(t => {
                        const cur = t.vendor?.currency || 'INR';
                        const amount = t.amountMinor != null ? minor(t.amountMinor, cur) : Number(t.amount ?? 0);
                        const credit = t.type === 'CREDIT';
                        return (
                            <tr key={`${t.vendor?.id}-${t.id}`} className={cx('hover:bg-slate-50', loading && 'opacity-60')}>
                                <td className={cx(td, 'text-slate-500')}>{date(t.date, true)}</td>
                                <td className={td}>
                                    {t.vendor?.id ? <Link href={`/admin/vendors/${t.vendor.id}`} className="font-medium text-slate-900 hover:text-[#a8431f]">{t.vendor.businessName || 'Unnamed shop'}</Link> : '—'}
                                </td>
                                <td className={td}>
                                    <span className="block">{t.customer?.name || <span className="text-slate-400">Removed customer</span>}</span>
                                    {t.customer?.phoneNumber && <span className="block text-xs text-slate-500">{t.customer.phoneNumber}</span>}
                                </td>
                                <td className={td}>
                                    <span className="flex gap-1">
                                        <Badge tone={credit ? 'amber' : 'green'}>{credit ? 'Credit given' : 'Payment'}</Badge>
                                        {(t.reversedBy || t.reversalOf) && <Badge>Undone</Badge>}
                                        {t.source === 'INVOICE' && <Badge tone="blue">Invoice</Badge>}
                                    </span>
                                </td>
                                <td className={cx(td, 'max-w-[280px] truncate text-slate-500')}>{t.description || '—'}</td>
                                <td className={cx(td, 'text-right font-medium tabular-nums', credit ? 'text-slate-900' : 'text-emerald-700')}>{credit ? '' : '−'}{money(amount, cur, false, true)}</td>
                            </tr>
                        );
                    })}
                </tbody>
            </TableShell>
        </>
    );
}
