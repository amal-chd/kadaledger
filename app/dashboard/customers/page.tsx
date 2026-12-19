'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { MessageCircle, Pencil, Phone, Plus, Search, Trash2, Users } from 'lucide-react';
import toast from 'react-hot-toast';
import AddCustomerModal from '@/components/dashboard/add-customer-modal';
import { useCustomerView } from '@/contexts/customer-view-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatDay } from '@/lib/client/dates';
import { formatMoney, whatsAppNumber } from '@/lib/client/reminder';

type Customer = { id: string; name?: string | null; phoneNumber?: string | null; balance: number; dueDate?: string | null };
type Sort = 'name' | 'owes' | 'advance' | 'due';
type Show = 'all' | 'owes' | 'advance' | 'settled';

const cents = (n: number) => Math.round(Number(n || 0) * 100);
const customersPerPage = 50;

/** Every customer, with what they owe (positive balance) or have paid in advance (negative). */
export default function CustomersPage() {
    const { openCustomer } = useCustomerView();
    const { refreshTrigger } = useDataRefresh();
    const [customers, setCustomers] = useState<Customer[] | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [sort, setSort] = useState<Sort>('owes');
    const [show, setShow] = useState<Show>('all');
    const [page, setPage] = useState(1);
    const [modal, setModal] = useState<{ open: boolean; customer?: Customer }>({ open: false });

    const load = useCallback(async () => {
        try {
            const [list, profile] = await Promise.all([api<Customer[]>('/api/customers'), api<any>('/api/vendor/profile').catch(() => null)]);
            setCustomers(list);
            if (profile?.currency) setCurrency(profile.currency);
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    const remove = async (c: Customer) => {
        if (cents(c.balance) !== 0) {
            toast.error(`${c.name || 'This customer'} still has a balance. Settle it before deleting.`);
            return;
        }
        if (!confirm(`Delete ${c.name || 'this customer'} and their entry history? This can't be undone.`)) return;
        try {
            await api(`/api/customers/${encodeURIComponent(c.id)}`, { method: 'DELETE' });
            toast.success('Customer deleted');
            load();
        } catch (e: any) {
            toast.error(e.message);
        }
    };

    const counts = useMemo(() => {
        const list = customers ?? [];
        return {
            all: list.length,
            owes: list.filter((c) => cents(c.balance) > 0).length,
            advance: list.filter((c) => cents(c.balance) < 0).length,
            settled: list.filter((c) => cents(c.balance) === 0).length,
        };
    }, [customers]);

    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        const digits = q.replace(/\D/g, '');
        return (customers ?? [])
            .filter((c) => show === 'all' || (show === 'owes' ? cents(c.balance) > 0 : show === 'advance' ? cents(c.balance) < 0 : cents(c.balance) === 0))
            .filter((c) => !q || c.name?.toLowerCase().includes(q) || (digits && c.phoneNumber?.replace(/\D/g, '').includes(digits)))
            .sort((a, b) => {
                if (sort === 'owes') return b.balance - a.balance;
                if (sort === 'advance') return a.balance - b.balance;
                if (sort === 'due') return (a.dueDate || '9999').localeCompare(b.dueDate || '9999');
                return (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' });
            });
    }, [customers, query, show, sort]);
    const pageCount = Math.max(1, Math.ceil(visible.length / customersPerPage));
    const currentPage = Math.min(page, pageCount);
    const first = (currentPage - 1) * customersPerPage;
    const pageCustomers = visible.slice(first, first + customersPerPage);

    if (error) return <div className="mx-auto max-w-3xl rounded-[20px] border border-red-200 bg-white p-8 text-center text-red-600 dark:bg-white/5">{error} <button onClick={load} className="font-semibold underline">Try again</button></div>;

    const today = new Date().toLocaleDateString('en-CA');
    const chips: { id: Show; label: string }[] = [
        { id: 'all', label: 'All' }, { id: 'owes', label: 'Owe you' }, { id: 'advance', label: 'Paid in advance' }, { id: 'settled', label: 'Settled' },
    ];

    return (
        <div className="mx-auto max-w-7xl space-y-5">
            <AddCustomerModal isOpen={modal.open} customer={modal.customer} onClose={() => setModal({ open: false })} onSuccess={() => { setModal({ open: false }); load(); }} />

            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white">Customers</h1>
                    <p className="mt-1 text-sm text-slate-500">{customers ? `${counts.all} customer${counts.all === 1 ? '' : 's'} · ${counts.owes} owe you` : 'Loading…'}</p>
                </div>
                <button onClick={() => setModal({ open: true })} className="inline-flex h-10 items-center gap-1.5 self-start rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-white hover:bg-ink-soft dark:bg-white dark:text-ink sm:self-auto">
                    <Plus className="h-4 w-4" strokeWidth={2.5} /> Add customer
                </button>
            </header>

            <div className="glass-bar z-10 -mx-1 flex flex-col gap-3 rounded-2xl p-1 md:flex-row md:items-center">
                <label className="relative flex-1">
                    <span className="sr-only">Search customers</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                    <input type="search" value={query} onChange={(e) => { setPage(1); setQuery(e.target.value); }} placeholder="Search by name or phone"
                        className="h-11 w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                </label>
                <div className="flex gap-1 overflow-x-auto" role="tablist" aria-label="Filter customers">
                    {chips.map((c) => (
                        <button key={c.id} role="tab" aria-selected={show === c.id} onClick={() => { setPage(1); setShow(c.id); }}
                            className={`h-9 shrink-0 rounded-full px-3 text-[13px] font-semibold transition ${show === c.id ? 'bg-ink text-white dark:bg-white dark:text-ink' : 'text-slate-600 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/10'}`}>
                            {c.label} <span className="opacity-60">{counts[c.id]}</span>
                        </button>
                    ))}
                </div>
                <label className="shrink-0">
                    <span className="sr-only">Sort</span>
                    <select value={sort} onChange={(e) => { setPage(1); setSort(e.target.value as Sort); }} className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-brand dark:border-white/10 dark:bg-[#141821] dark:text-white">
                        <option value="owes">Owes most first</option>
                        <option value="advance">Most advance first</option>
                        <option value="due">Due date</option>
                        <option value="name">Name A–Z</option>
                    </select>
                </label>
            </div>

            {!customers ? (
                <div className="flex justify-center p-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" /></div>
            ) : visible.length ? (
                <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                    {pageCustomers.map((c) => {
                        const bal = cents(c.balance);
                        const overdue = bal > 0 && c.dueDate && c.dueDate < today;
                        const status = bal > 0 ? { label: 'Owes you', tone: 'text-ink dark:text-white', badge: 'bg-brand-soft text-brand-strong dark:bg-brand/15 dark:text-brand-wash' }
                            : bal < 0 ? { label: 'Advance', tone: 'text-emerald-600 dark:text-emerald-400', badge: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400' }
                                : { label: 'Settled', tone: 'text-slate-400', badge: 'bg-slate-100 text-slate-600 dark:bg-white/10 dark:text-slate-300' };
                        const phone = c.phoneNumber?.trim();
                        return (
                            <li key={c.id} className="group flex flex-col rounded-[20px] border border-slate-200/80 bg-white transition hover:border-slate-300 hover:shadow-sm dark:border-white/5 dark:bg-white/[0.03] dark:hover:border-white/15">
                                <button type="button" onClick={() => openCustomer(c.id)} className="flex items-start justify-between gap-3 p-4 text-left">
                                    <span className="flex min-w-0 items-center gap-3">
                                        <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-full text-base font-bold ${status.badge}`}>{(c.name || '?').trim().charAt(0).toUpperCase()}</span>
                                        <span className="min-w-0">
                                            <span className="block truncate font-semibold text-ink dark:text-white">{c.name || 'Unnamed customer'}</span>
                                            <span className="block truncate text-xs text-slate-500">{phone || 'No phone number'}</span>
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-right">
                                        <span className={`block font-display text-lg font-bold tabular-nums ${status.tone}`}>{formatMoney(Math.abs(c.balance), currency)}</span>
                                        <span className={`block text-xs font-semibold ${overdue ? 'text-red-600' : 'text-slate-500'}`}>
                                            {overdue ? `Overdue since ${formatDay(c.dueDate)}` : bal > 0 && c.dueDate ? `Due ${formatDay(c.dueDate)}` : status.label}
                                        </span>
                                    </span>
                                </button>
                                <div className="mt-auto flex items-center justify-between border-t border-slate-100 px-2 py-1.5 dark:border-white/5">
                                    <div className="flex">
                                        {phone ? (
                                            <>
                                                <a href={`tel:${phone}`} aria-label={`Call ${c.name}`} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-ink dark:hover:bg-white/10 dark:hover:text-white"><Phone className="h-4 w-4" /></a>
                                                <a href={`https://wa.me/${whatsAppNumber(phone)}`} target="_blank" rel="noreferrer" aria-label={`WhatsApp ${c.name}`} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-emerald-50 hover:text-emerald-600 dark:hover:bg-emerald-500/10"><MessageCircle className="h-4 w-4" /></a>
                                            </>
                                        ) : <span className="px-2 text-xs text-slate-400">Add a phone number to call or remind</span>}
                                    </div>
                                    <div className="flex">
                                        <button type="button" onClick={() => setModal({ open: true, customer: c })} aria-label={`Edit ${c.name}`} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-ink dark:hover:bg-white/10 dark:hover:text-white"><Pencil className="h-4 w-4" /></button>
                                        <button type="button" onClick={() => remove(c)} aria-label={`Delete ${c.name}`} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-500/10"><Trash2 className="h-4 w-4" /></button>
                                    </div>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <div className="rounded-[24px] border border-dashed border-slate-200 px-6 py-16 text-center dark:border-white/10">
                    <Users className="mx-auto h-10 w-10 text-slate-300" />
                    <p className="mt-3 font-semibold text-ink dark:text-white">{customers.length ? 'No customers match' : 'No customers yet'}</p>
                    <p className="mt-1 text-sm text-slate-500">{customers.length ? 'Try a different name, number or filter.' : 'Add your first customer to start their khata.'}</p>
                    {!customers.length && <button onClick={() => setModal({ open: true })} className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-semibold text-white dark:bg-white dark:text-ink"><Plus className="h-4 w-4" /> Add customer</button>}
                </div>
            )}
            {customers && pageCount > 1 && (
                <nav aria-label="Customer pages" className="flex flex-wrap items-center justify-between gap-3">
                    <span className="text-sm text-slate-500">Customers {first + 1}–{first + pageCustomers.length} of {visible.length}</span>
                    <div className="flex gap-2">
                        <button type="button" disabled={currentPage === 1} onClick={() => setPage(currentPage - 1)}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10">Previous</button>
                        <button type="button" disabled={currentPage === pageCount} onClick={() => setPage(currentPage + 1)}
                            className="rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold disabled:opacity-50 dark:border-white/10">Next</button>
                    </div>
                </nav>
            )}
        </div>
    );
}
