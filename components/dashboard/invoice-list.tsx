'use client';
import { formatDay } from '@/lib/client/dates';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FileText, Plus, Search } from 'lucide-react';
import { Avatar, BILLING_TABS, EmptyState, LoadError, Pills, RecordRow, SectionTabs, Spinner, brandBtn, inkBtn, pageTitle, searchField } from '@/components/dashboard/ui';
import { useSelectedId, useSuggestRecord } from '@/components/dashboard/list-detail';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';

type Invoice = {
    id: string; invoiceNumber: string; customerName?: string | null; buyer?: { name?: string | null; gstin?: string | null };
    issueDate: string; dueDate: string; totalAmount: number; taxAmount: number; currency: string; status: string; documentType?: string;
};

const ROOT = '/dashboard/invoices';

/** All invoices (newest first), with search and status filter. Totals come from the server, never recomputed here. */
export default function InvoiceList() {
    const { refreshTrigger } = useDataRefresh();
    const selected = useSelectedId(ROOT);
    const [invoices, setInvoices] = useState<Invoice[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [q, setQ] = useState('');
    const [status, setStatus] = useState<'ALL' | 'ACTIVE' | 'CANCELLED'>('ALL');

    const load = useCallback(() => api<Invoice[]>('/api/invoices').then((d) => { setInvoices(d); setError(null); }).catch((e) => setError(e.message)), []);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    const shown = useMemo(() => (invoices ?? []).filter((i) => {
        if (status === 'ACTIVE' && i.status === 'CANCELLED') return false;
        if (status === 'CANCELLED' && i.status !== 'CANCELLED') return false;
        const s = q.trim().toLowerCase();
        return !s || i.invoiceNumber?.toLowerCase().includes(s) || (i.buyer?.name ?? i.customerName ?? '').toLowerCase().includes(s) || (i.buyer?.gstin ?? '').toLowerCase().includes(s);
    }), [invoices, q, status]);

    useSuggestRecord(ROOT, shown);

    return (
        <section aria-label="Invoices" data-empty-list={invoices?.length === 0 ? true : undefined} className="flex h-full flex-col gap-3">
            <h1 className={pageTitle}>Billing</h1>
            <SectionTabs label="Billing" items={BILLING_TABS} />
            {invoices?.length !== 0 && <><div className="flex gap-2">
                <label className="relative min-w-0 flex-1">
                    <span className="sr-only">Search invoices</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input type="search" placeholder="Number, customer or GSTIN" value={q} onChange={(e) => setQ(e.target.value)} className={searchField} />
                </label>
                <Link href="/dashboard/invoices/new" aria-label="New invoice" className={`${inkBtn} w-11 !px-0`}><Plus className="h-5 w-5" strokeWidth={2.4} /></Link>
            </div>
            <Pills label="Show" value={status} onChange={setStatus} options={[{ id: 'ALL', label: 'All' }, { id: 'ACTIVE', label: 'Issued' }, { id: 'CANCELLED', label: 'Cancelled' }]} /></>}
            {error ? <LoadError message={error} onRetry={load} /> : !invoices ? <Spinner /> : (
                <div className="panel flex min-h-0 flex-1 flex-col p-1.5">
                    {shown.length ? (
                        <ul className="min-h-0 flex-1 overflow-y-auto">
                            {shown.map((i) => {
                                const cancelled = i.status === 'CANCELLED';
                                return <RecordRow key={i.id} leading={<Avatar name={i.buyer?.name ?? i.customerName} />} href={`${ROOT}/${encodeURIComponent(i.id)}`} selected={selected === i.id} title={i.buyer?.name ?? i.customerName ?? 'Customer'}
                                    sub={`${i.invoiceNumber} · ${formatDay(i.issueDate)}`} value={formatMoney(i.totalAmount, i.currency)} struck={cancelled} note={cancelled ? 'Cancelled' : `Tax ${formatMoney(i.taxAmount, i.currency)}`} />;
                            })}
                        </ul>
                    ) : (
                        <EmptyState icon={FileText} title={invoices.length ? 'No invoices match' : 'No invoices yet'} body={invoices.length ? 'Try a different number, customer or filter.' : 'Issuing one adds it to the customer’s khata and reduces stock.'}>
                            {!invoices.length && <Link href="/dashboard/invoices/new" className={brandBtn}><Plus className="h-4 w-4" /> New invoice</Link>}
                        </EmptyState>
                    )}
                </div>
            )}
        </section>
    );
}
