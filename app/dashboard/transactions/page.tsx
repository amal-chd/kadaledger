'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Download, ReceiptText, Search } from 'lucide-react';
import toast from 'react-hot-toast';
import CustomerDetail from '@/components/dashboard/customer-detail';
import { SplitPanes, useWide } from '@/components/dashboard/list-detail';
import { DayGroups, EmptyState, EntryRow, LoadError, Pills, Spinner, isPayment, pageTitle, searchField, softBtn, type LedgerEntry } from '@/components/dashboard/ui';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';

type Filter = 'ALL' | 'CREDIT' | 'PAYMENT';
const idOf = (e: LedgerEntry) => (e.customer ? e.customer.id || e.customerId : undefined);

/** The latest 100 entries across all customers, with the chosen customer beside them. Export downloads every entry. */
export default function EntriesPage() {
    const router = useRouter();
    const wide = useWide();
    const { refreshTrigger } = useDataRefresh();
    const [entries, setEntries] = useState<LedgerEntry[] | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<Filter>('ALL');
    const [chosen, setChosen] = useState<string | null>(null);
    const [exporting, setExporting] = useState(false);

    const load = useCallback(async () => {
        try {
            const [list, profile] = await Promise.all([api<LedgerEntry[]>('/api/transactions'), api<{ currency?: string }>('/api/vendor/profile')]);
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
            (filter === 'ALL' || isPayment(tx.type) === (filter === 'PAYMENT')) &&
            (!q || tx.customer?.name?.toLowerCase().includes(q) || tx.description?.toLowerCase().includes(q) || String(tx.amount).includes(q) || tx.customer?.phoneNumber?.includes(q)));
    }, [entries, query, filter]);
    const open = chosen ?? entries?.map(idOf).find(Boolean) ?? null;

    const exportAll = async () => {
        if (exporting) return;
        setExporting(true);
        const id = toast.loading('Preparing every entry…');
        try {
            const res = await fetch('/api/vendor/export-data?format=transactions-csv', { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } });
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

    const money = (n: number) => formatMoney(n, currency);
    const pick = (id: string) => (wide ? setChosen(id) : router.push(`/dashboard/customers/${encodeURIComponent(id)}`));

    const list = (
        <section aria-label="Entries" data-empty-list={entries && !open ? true : undefined} className="flex h-full flex-col gap-3">
            <header className="flex items-center justify-between gap-3">
                <h1 className={pageTitle}>Entries</h1>
                <button type="button" onClick={exportAll} disabled={exporting} title="Download every entry as a spreadsheet" className={`${softBtn} !px-3.5`}><Download className="h-4 w-4" aria-hidden="true" /> {exporting ? 'Exporting…' : 'Export all'}</button>
            </header>
            {entries?.length !== 0 && <><label className="relative">
                <span className="sr-only">Search entries</span>
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Customer, note or amount" className={searchField} />
            </label>
            <Pills label="Entry type" value={filter} onChange={setFilter} options={[{ id: 'ALL', label: 'All' }, { id: 'CREDIT', label: 'Credit given' }, { id: 'PAYMENT', label: 'Payments' }]} /></>}
            {error ? <LoadError message={error} onRetry={load} /> : !entries ? <Spinner /> : visible.length ? (
                <div className="min-h-0 flex-1 overflow-y-auto pb-2">
                    <DayGroups entries={visible}>{(e) => <EntryRow key={e.id} entry={e} money={money} onOpen={pick} selected={wide && idOf(e) === open} />}</DayGroups>
                    {entries.length >= 100 && <p className="px-1 pt-4 text-center text-[13px] text-slate-500">These are your latest 100 entries. Export to get all of them.</p>}
                </div>
            ) : <div className="panel"><EmptyState icon={ReceiptText} title={entries.length ? 'No entries match' : 'No entries yet'} body={entries.length ? 'Try a different search or type.' : 'Record credit or a payment with New.'} /></div>}
        </section>
    );
    return <SplitPanes listOpen list={list}>{wide && open && <CustomerDetail key={open} id={open} onDeleted={() => setChosen(null)} />}</SplitPanes>;
}
