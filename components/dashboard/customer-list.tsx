'use client';

import { legacyMoney, sumMoney } from '@/lib/ledger/balances';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Search, Users } from 'lucide-react';
import { Avatar, Chip, DueChip, EmptyState, KHATA_TABS, LoadError, Pills, RecordRow, SectionTabs, Spinner, brandBtn, inkBtn, pageTitle, searchField, softBtn } from '@/components/dashboard/ui';
import { useSelectedId, useSuggestRecord } from '@/components/dashboard/list-detail';
import { useQuickAdd } from '@/contexts/quick-add-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';

type Customer = { id: string; name?: string | null; phoneNumber?: string | null; balance: number; creditLimit?: number | null; dueDate?: string | null };
type Sort = 'name' | 'owes' | 'advance' | 'due';
type Show = 'all' | 'owes' | 'advance' | 'settled';

const customersPerPage = 50;
const ROOT = '/dashboard/customers';

/** Every customer, with what they owe (positive balance) or have paid in advance (negative). */
export default function CustomerList() {
    const { addCustomer } = useQuickAdd();
    const selected = useSelectedId(ROOT);
    const { refreshTrigger } = useDataRefresh();
    const [customers, setCustomers] = useState<Customer[] | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<Sort>('owes');
    const [show, setShow] = useState<Show>('all');
    const [page, setPage] = useState(1);

    const load = useCallback(async () => {
        try {
            const [list, profile] = await Promise.all([api<Customer[]>('/api/customers'), api<{ currency?: string }>('/api/vendor/profile')]);
            setCustomers(list);
            if (profile?.currency) setCurrency(profile.currency);
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    const counts = useMemo(() => {
        const list = customers ?? [];
        return {
            all: list.length,
            owes: list.filter((c) => legacyMoney(c.balance, currency).toMajor() > 0).length,
            advance: list.filter((c) => legacyMoney(c.balance, currency).toMajor() < 0).length,
            settled: list.filter((c) => legacyMoney(c.balance, currency).toMajor() === 0).length,
        };
    }, [customers, currency]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        const digits = q.replace(/\D/g, '');
        return (customers ?? [])
            .filter((c) => show === 'all' || (show === 'owes' ? legacyMoney(c.balance, currency).toMajor() > 0 : show === 'advance' ? legacyMoney(c.balance, currency).toMajor() < 0 : legacyMoney(c.balance, currency).toMajor() === 0))
            .filter((c) => !q || c.name?.toLowerCase().includes(q) || (digits && c.phoneNumber?.replace(/\D/g, '').includes(digits)))
            .sort((a, b) => {
                if (sort === 'owes') return b.balance - a.balance;
                if (sort === 'advance') return a.balance - b.balance;
                if (sort === 'due') return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
                return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
            });
    }, [customers, query, show, sort, currency]);
    const pageCount = Math.max(1, Math.ceil(visible.length / customersPerPage));
    const currentPage = Math.min(page, pageCount);
    const first = (currentPage - 1) * customersPerPage;
    const pageCustomers = visible.slice(first, first + customersPerPage);

    useSuggestRecord(ROOT, visible);

    const receivable = sumMoney((customers ?? []).map(c => c.balance), currency, true);
    const money = (n: number) => formatMoney(n, currency);

    return (
        <section aria-label="Customers" data-empty-list={customers?.length === 0 ? true : undefined} className="flex h-full flex-col gap-3">
            <h1 className={pageTitle}>Khata</h1>
            <SectionTabs label="Khata" items={KHATA_TABS} />
            <div className="flex gap-2">
                <label className="relative min-w-0 flex-1">
                    <span className="sr-only">Search customers</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input type="search" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} placeholder="Name or phone" className={searchField} />
                </label>
                <button type="button" onClick={addCustomer} aria-label="Add customer" className={`${inkBtn} w-11 !px-0`}><Plus className="h-5 w-5" strokeWidth={2.4} /></button>
            </div>
            {customers?.length !== 0 && <Pills label="Show" value={show} onChange={(v) => { setPage(1); setShow(v); }} options={[
                { id: 'all', label: 'All', count: counts.all }, { id: 'owes', label: 'Owe you', count: counts.owes },
                { id: 'advance', label: 'Advance', count: counts.advance }, { id: 'settled', label: 'Settled', count: counts.settled },
            ]} />}
            {error ? <LoadError message={error} onRetry={load} /> : !customers ? <Spinner /> : (
                <div className="panel flex min-h-0 flex-1 flex-col overflow-hidden p-1.5">
                    <label className="flex items-center justify-between gap-2 pl-3 pr-1 text-[13px] text-slate-500">
                        <span><span className="font-semibold text-ink dark:text-white">To collect {money(receivable)}</span> · {visible.length} shown</span>
                        <select aria-label="Sort" value={sort} onChange={(e) => { setPage(1); setSort(e.target.value as Sort); }} className="rounded-xl bg-transparent px-1 text-right !text-[13px] font-semibold text-ink outline-none focus:ring-2 focus:ring-brand/30 dark:text-white [&>option]:text-black">
                            <option value="owes">Owes most</option>
                            <option value="advance">Most advance</option>
                            <option value="due">Due date</option>
                            <option value="name">Name A–Z</option>
                        </select>
                    </label>
                    {visible.length ? (
                        <ul className="min-h-0 flex-1 overflow-y-auto">
                            {pageCustomers.map((c) => {
                                const bal = legacyMoney(c.balance, currency).toMajor();
                                return (
                                    <RecordRow key={c.id} href={`${ROOT}/${encodeURIComponent(c.id)}`} selected={selected === c.id}
                                        leading={<Avatar name={c.name} />}
                                        title={c.name || 'Unnamed customer'} sub={c.phoneNumber?.trim() || 'No phone number'}
                                        value={money(Math.abs(bal))} valueTone={bal > 0 ? 'text-red-600' : bal < 0 ? 'text-emerald-600' : 'text-slate-500'}
                                        note={bal > 0 ? 'To collect' : bal < 0 ? 'Advance' : 'Settled'}
                                        chips={bal > 0 && <><DueChip date={c.dueDate} />{!!c.creditLimit && bal > legacyMoney(c.creditLimit, currency).toMajor() && <Chip tone="warn">Over limit</Chip>}</>} />
                                );
                            })}
                        </ul>
                    ) : (
                        <EmptyState icon={Users} title={customers.length ? 'No customers match' : 'No customers yet'} body={customers.length ? 'Try a different name, number or filter.' : 'Add your first customer to start their khata.'}>
                            {!customers.length && <button type="button" onClick={addCustomer} className={brandBtn}><Plus className="h-4 w-4" /> Add customer</button>}
                        </EmptyState>
                    )}
                    {pageCount > 1 && (
                        <nav aria-label="Customer pages" className="flex items-center justify-between gap-2 border-t border-slate-100 pl-3 pt-1.5 text-[13px] text-slate-500 dark:border-white/5">
                            {first + 1}–{first + pageCustomers.length} of {visible.length}
                            <span className="flex gap-1">
                                <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)} className={`${softBtn} !px-3`}>Previous</button>
                                <button type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)} className={`${softBtn} !px-3`}>Next</button>
                            </span>
                        </nav>
                    )}
                </div>
            )}
        </section>
    );
}
