'use client';

import Link from 'next/link';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Phone, Plus, Search, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSheet, { fieldCls, labelCls, primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatDay } from '@/lib/client/dates';
import { formatMoney } from '@/lib/client/reminder';

type Supplier = { id: string; name: string; phoneNumber?: string | null; email?: string | null; taxId?: string | null; currentPayable?: number; dueDate?: string | null };

const todayIso = () => new Date().toLocaleDateString('en-CA');
const cents = (n: unknown) => Math.round(Number(n || 0) * 100);

/** Suppliers you buy from, what you owe each, and bills to record. */
export default function SuppliersPage() {
    const { refreshTrigger } = useDataRefresh();
    const [suppliers, setSuppliers] = useState<Supplier[] | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [error, setError] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const [addOpen, setAddOpen] = useState(false);
    const [billFor, setBillFor] = useState<string | null>(null); // '' = choose supplier
    const [saving, setSaving] = useState(false);
    const [sup, setSup] = useState({ name: '', phoneNumber: '', email: '', taxId: '' });
    const [bill, setBill] = useState({ supplierId: '', billNumber: '', amount: '', billDate: todayIso(), dueDate: '' });

    const load = useCallback(async () => {
        try {
            const [list, profile] = await Promise.all([api<Supplier[]>('/api/suppliers'), api<any>('/api/vendor/profile').catch(() => null)]);
            setSuppliers(list);
            if (profile?.currency) setCurrency(profile.currency);
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    const money = (n: number) => formatMoney(n, currency);
    const owed = useMemo(() => (suppliers ?? []).reduce((s, x) => s + Math.max(0, cents(x.currentPayable)), 0) / 100, [suppliers]);
    const withBalance = (suppliers ?? []).filter((s) => cents(s.currentPayable) > 0).length;
    const visible = useMemo(() => {
        const q = query.trim().toLowerCase();
        return (suppliers ?? [])
            .filter((s) => !q || s.name?.toLowerCase().includes(q) || s.phoneNumber?.includes(q) || s.taxId?.toLowerCase().includes(q))
            .sort((a, b) => cents(b.currentPayable) - cents(a.currentPayable) || a.name.localeCompare(b.name));
    }, [suppliers, query]);

    const openBill = (supplierId = '') => { setBill({ supplierId, billNumber: '', amount: '', billDate: todayIso(), dueDate: '' }); setBillFor(supplierId); };

    const saveSupplier = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!sup.name.trim()) return toast.error('Enter the supplier’s name');
        setSaving(true);
        try {
            await api('/api/suppliers', { method: 'POST', json: { ...sup, name: sup.name.trim() } });
            toast.success('Supplier added');
            setAddOpen(false);
            setSup({ name: '', phoneNumber: '', email: '', taxId: '' });
            load();
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    const saveBill = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!bill.supplierId) return toast.error('Choose a supplier');
        if (!/^\d+(\.\d{1,2})?$/.test(bill.amount.trim()) || Number(bill.amount) <= 0) return toast.error('Enter an amount like 1250 or 1250.50');
        if (bill.dueDate && bill.dueDate < bill.billDate) return toast.error('The due date can’t be before the bill date');
        setSaving(true);
        try {
            await api('/api/suppliers/bills', { method: 'POST', json: { ...bill, amount: bill.amount.trim(), billNumber: bill.billNumber.trim(), dueDate: bill.dueDate || undefined, description: `Bill ${bill.billNumber.trim()}` } });
            toast.success('Bill recorded');
            setBillFor(null);
            load();
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (error) return <div className="mx-auto max-w-3xl rounded-[20px] border border-red-200 bg-white p-8 text-center text-red-600 dark:bg-white/5">{error} <button onClick={load} className="font-semibold underline">Try again</button></div>;
    const t = todayIso();

    return (
        <div className="mx-auto max-w-7xl space-y-5">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white">Suppliers</h1>
                    <p className="mt-1 text-sm text-slate-500">Who you buy from and what you owe them.</p>
                </div>
                <div className="flex flex-wrap gap-2">
                    <button onClick={() => openBill()} disabled={!suppliers?.length} className="inline-flex h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3.5 text-[13px] font-semibold text-ink hover:bg-slate-50 disabled:opacity-50 dark:border-white/10 dark:bg-white/5 dark:text-white"><FileText className="h-4 w-4" /> Record bill</button>
                    <button onClick={() => setAddOpen(true)} className="inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-white hover:bg-ink-soft dark:bg-white dark:text-ink"><Plus className="h-4 w-4" strokeWidth={2.5} /> Add supplier</button>
                </div>
            </header>

            <section className="relative overflow-hidden rounded-[24px] bg-ink p-6 text-white">
                <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/30 blur-3xl" />
                <p className="relative text-sm text-slate-300">You owe suppliers</p>
                <p className="relative mt-2 font-display text-4xl font-bold tracking-tight tabular-nums">{suppliers ? money(owed) : '—'}</p>
                <p className="relative mt-1 text-sm text-slate-400">{suppliers ? `${withBalance} of ${suppliers.length} supplier${suppliers.length === 1 ? '' : 's'} with a balance` : 'Loading…'}</p>
            </section>

            <label className="glass-bar z-10 flex items-center rounded-2xl p-1">
                <span className="sr-only">Search suppliers</span>
                <Search className="pointer-events-none ml-3 h-4 w-4 text-slate-400" />
                <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search by name, phone or GSTIN" className="h-11 w-full bg-transparent px-3 text-sm text-ink outline-none dark:text-white" />
            </label>

            {!suppliers ? (
                <div className="flex justify-center p-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" /></div>
            ) : visible.length ? (
                <ul className="grid gap-3 md:grid-cols-2 2xl:grid-cols-3">
                    {visible.map((s) => {
                        const bal = cents(s.currentPayable);
                        const overdue = bal > 0 && s.dueDate && s.dueDate < t;
                        return (
                            <li key={s.id} className="flex flex-col rounded-[20px] border border-slate-200/80 bg-white transition hover:border-slate-300 hover:shadow-sm dark:border-white/5 dark:bg-white/[0.03] dark:hover:border-white/15">
                                <Link href={`/dashboard/suppliers/${s.id}`} className="flex items-start justify-between gap-3 p-4">
                                    <span className="flex min-w-0 items-center gap-3">
                                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-slate-100 text-base font-bold text-slate-700 dark:bg-white/10 dark:text-slate-200">{s.name.trim().charAt(0).toUpperCase()}</span>
                                        <span className="min-w-0">
                                            <span className="block truncate font-semibold text-ink dark:text-white">{s.name}</span>
                                            <span className="block truncate text-xs text-slate-500">{s.phoneNumber || s.taxId || 'No phone number'}</span>
                                        </span>
                                    </span>
                                    <span className="shrink-0 text-right">
                                        <span className={`block font-display text-lg font-bold tabular-nums ${bal > 0 ? 'text-ink dark:text-white' : bal < 0 ? 'text-emerald-600' : 'text-slate-400'}`}>{money(Math.abs(bal) / 100)}</span>
                                        <span className={`block text-xs font-semibold ${overdue ? 'text-red-600' : 'text-slate-500'}`}>
                                            {overdue ? `Overdue since ${formatDay(s.dueDate)}` : bal > 0 && s.dueDate ? `Due ${formatDay(s.dueDate)}` : bal > 0 ? 'You owe' : bal < 0 ? 'Paid in advance' : 'Settled'}
                                        </span>
                                    </span>
                                </Link>
                                <div className="mt-auto flex items-center justify-between border-t border-slate-100 px-2 py-1.5 dark:border-white/5">
                                    {s.phoneNumber ? <a href={`tel:${s.phoneNumber}`} aria-label={`Call ${s.name}`} className="grid h-9 w-9 place-items-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-ink dark:hover:bg-white/10 dark:hover:text-white"><Phone className="h-4 w-4" /></a> : <span />}
                                    <button type="button" onClick={() => openBill(s.id)} className="h-9 rounded-lg px-3 text-[13px] font-semibold text-brand-strong hover:bg-brand-soft dark:text-brand-wash dark:hover:bg-brand/15">Record bill</button>
                                </div>
                            </li>
                        );
                    })}
                </ul>
            ) : (
                <div className="rounded-[24px] border border-dashed border-slate-200 px-6 py-16 text-center dark:border-white/10">
                    <Truck className="mx-auto h-10 w-10 text-slate-300" />
                    <p className="mt-3 font-semibold text-ink dark:text-white">{suppliers.length ? 'No suppliers match' : 'No suppliers yet'}</p>
                    <p className="mt-1 text-sm text-slate-500">{suppliers.length ? 'Try a different name or number.' : 'Add the wholesalers you buy from to track what you owe them.'}</p>
                </div>
            )}

            <GlassSheet open={addOpen} onClose={() => setAddOpen(false)} title="Add supplier">
                <form onSubmit={saveSupplier} className="space-y-4">
                    <div><label className={labelCls} htmlFor="s-name">Name</label><input id="s-name" required maxLength={120} value={sup.name} onChange={(e) => setSup({ ...sup, name: e.target.value })} placeholder="e.g. Malabar Wholesale" className={fieldCls} /></div>
                    <div><label className={labelCls} htmlFor="s-phone">Phone (optional)</label><input id="s-phone" type="tel" inputMode="tel" value={sup.phoneNumber} onChange={(e) => setSup({ ...sup, phoneNumber: e.target.value })} placeholder="98460 12345" className={fieldCls} /></div>
                    <div><label className={labelCls} htmlFor="s-email">Email (optional)</label><input id="s-email" type="email" value={sup.email} onChange={(e) => setSup({ ...sup, email: e.target.value })} className={fieldCls} /></div>
                    <div><label className={labelCls} htmlFor="s-gst">GSTIN (optional)</label><input id="s-gst" value={sup.taxId} onChange={(e) => setSup({ ...sup, taxId: e.target.value.toUpperCase() })} placeholder="29AAAAA0000A1Z5" className={`${fieldCls} uppercase`} /></div>
                    <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setAddOpen(false)} className={secondaryBtn}>Cancel</button><button disabled={saving} className={primaryBtn}>{saving ? 'Saving…' : 'Add supplier'}</button></div>
                </form>
            </GlassSheet>

            <GlassSheet open={billFor !== null} onClose={() => setBillFor(null)} title="Record a bill">
                <form onSubmit={saveBill} className="space-y-4">
                    <div><label className={labelCls} htmlFor="b-sup">Supplier</label>
                        <select id="b-sup" required value={bill.supplierId} onChange={(e) => setBill({ ...bill, supplierId: e.target.value })} className={fieldCls}>
                            <option value="">Choose a supplier</option>
                            {(suppliers ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                        <div><label className={labelCls} htmlFor="b-no">Bill number</label><input id="b-no" required maxLength={60} value={bill.billNumber} onChange={(e) => setBill({ ...bill, billNumber: e.target.value })} placeholder="INV-2041" className={fieldCls} /></div>
                        <div><label className={labelCls} htmlFor="b-amt">Amount</label><input id="b-amt" required inputMode="decimal" value={bill.amount} onChange={(e) => setBill({ ...bill, amount: e.target.value.replace(/[^\d.]/g, '') })} placeholder="0.00" className={`${fieldCls} tabular-nums`} /></div>
                        <div><label className={labelCls} htmlFor="b-date">Bill date</label><input id="b-date" type="date" required max={todayIso()} value={bill.billDate} onChange={(e) => setBill({ ...bill, billDate: e.target.value })} className={fieldCls} /></div>
                        <div><label className={labelCls} htmlFor="b-due">Pay by (optional)</label><input id="b-due" type="date" min={bill.billDate} value={bill.dueDate} onChange={(e) => setBill({ ...bill, dueDate: e.target.value })} className={fieldCls} /></div>
                    </div>
                    <p className="text-xs text-slate-500">The bill is added to this supplier’s khata as a purchase, so what you owe them goes up.</p>
                    <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setBillFor(null)} className={secondaryBtn}>Cancel</button><button disabled={saving} className={primaryBtn}>{saving ? 'Saving…' : 'Record bill'}</button></div>
                </form>
            </GlassSheet>
        </div>
    );
}
