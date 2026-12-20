'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { FileText, Plus, Search, Truck } from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSheet, { fieldCls, labelCls, primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';
import { Avatar, EmptyState, KHATA_TABS, LoadError, RecordRow, SectionTabs, Spinner, brandBtn, searchField, softBtn } from '@/components/dashboard/ui';
import { useSelectedId, useSuggestRecord } from '@/components/dashboard/list-detail';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatDay } from '@/lib/client/dates';
import { formatMoney } from '@/lib/client/reminder';

type Supplier = { id: string; name: string; phoneNumber?: string | null; email?: string | null; taxId?: string | null; currentPayable?: number; dueDate?: string | null };

const todayIso = () => new Date().toLocaleDateString('en-CA');
const cents = (n: unknown) => Math.round(Number(n || 0) * 100);

const ROOT = '/dashboard/suppliers';

/** Suppliers you buy from, what you owe each, and bills to record. */
export default function SupplierList() {
    const { refreshTrigger, triggerRefresh } = useDataRefresh();
    const selected = useSelectedId(ROOT);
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
            triggerRefresh();
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    const t = todayIso();
    useSuggestRecord(ROOT, visible);

    return (
        <section aria-label="Suppliers" data-empty-list={suppliers?.length === 0 ? true : undefined} className="flex h-full flex-col gap-3">
            <SectionTabs label="Khata" items={KHATA_TABS} />
            <div className="flex gap-2">
                <label className="relative min-w-0 flex-1">
                    <span className="sr-only">Search suppliers</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                    <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name, phone or GSTIN" className={searchField} />
                </label>
                <button type="button" onClick={() => setAddOpen(true)} aria-label="Add supplier" className={`${brandBtn} w-11 !px-0`}><Plus className="h-5 w-5" strokeWidth={2.4} /></button>
            </div>
            {error ? <LoadError message={error} onRetry={load} /> : !suppliers ? <Spinner /> : (
                <>
                    <div className="panel flex items-center justify-between gap-3 px-4 py-3">
                        <p className="min-w-0"><span className="block text-[13px] text-slate-500">You owe {withBalance} of {suppliers.length}</span><span className="block font-display text-xl font-bold tabular-nums text-ink dark:text-white">{money(owed)}</span></p>
                        <button type="button" onClick={() => openBill()} disabled={!suppliers.length} className={`${softBtn} !bg-slate-100 dark:!bg-white/10`}><FileText className="h-4 w-4" aria-hidden="true" /> Record bill</button>
                    </div>
                    <div className="panel flex min-h-0 flex-1 flex-col p-1.5">
                        {visible.length ? (
                            <ul className="min-h-0 flex-1 overflow-y-auto">
                                {visible.map((s) => {
                                    const bal = cents(s.currentPayable);
                                    const overdue = bal > 0 && !!s.dueDate && s.dueDate < t;
                                    return (
                                        <RecordRow key={s.id} href={`${ROOT}/${encodeURIComponent(s.id)}`} selected={selected === s.id} leading={<Avatar name={s.name} />}
                                            title={s.name} sub={s.phoneNumber || s.taxId || 'No phone number'} value={money(Math.abs(bal) / 100)}
                                            valueTone={bal > 0 ? 'text-ink dark:text-white' : bal < 0 ? 'text-emerald-600' : 'text-slate-500'}
                                            note={overdue ? `Overdue since ${formatDay(s.dueDate)}` : bal > 0 && s.dueDate ? `Due ${formatDay(s.dueDate)}` : bal > 0 ? 'You owe' : bal < 0 ? 'Paid in advance' : 'Settled'}
                                            noteTone={overdue ? 'font-semibold text-red-600' : 'text-slate-500'} />
                                    );
                                })}
                            </ul>
                        ) : (
                            <EmptyState icon={Truck} title={suppliers.length ? 'No suppliers match' : 'No suppliers yet'} body={suppliers.length ? 'Try a different name or number.' : 'Add the wholesalers you buy from to track what you owe them.'}>
                                {!suppliers.length && <button type="button" onClick={() => setAddOpen(true)} className={brandBtn}><Plus className="h-4 w-4" /> Add supplier</button>}
                            </EmptyState>
                        )}
                    </div>
                </>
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
        </section>
    );
}
