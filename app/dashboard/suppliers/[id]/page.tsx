'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import toast, { Toaster } from 'react-hot-toast';
import { ArrowLeft, Phone, ShoppingBag, Wallet } from 'lucide-react';
import { formatMoney } from '@/lib/client/reminder';
import EntryAttachments, { type Attachment } from '@/components/dashboard/entry-attachments';
import { newIdempotencyKey } from '@/lib/client/khata-entry';

type Entry = { id: string; type: 'PURCHASE' | 'PAYMENT'; amount: number; description?: string | null; date: string; reversalOf?: string; reversedBy?: string; attachments?: Attachment[] };
type Supplier = { id: string; name: string; phoneNumber?: string | null; currentPayable: number; dueDate?: string | null; entries: Entry[] };

const auth = () => ({ Authorization: `Bearer ${localStorage.getItem('token')}` });

/** Supplier khata on the web: purchases on credit, payments made, undo, due date. */
export default function SupplierDetailPage() {
    const { id } = useParams<{ id: string }>();
    const [s, setS] = useState<Supplier | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [form, setForm] = useState<{ type: 'PURCHASE' | 'PAYMENT'; amount: string; note: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const [dueDraft, setDueDraft] = useState('');
    const key = useRef<string | null>(null);

    const load = useCallback(async () => {
        try {
            const res = await fetch(`/api/suppliers/${encodeURIComponent(id)}?limit=200`, { headers: auth() });
            const data = await res.json();
            if (!res.ok) throw new Error(data.error || 'Could not load supplier');
            setS(data);
            setDueDraft(data.dueDate || '');
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, [id]);

    useEffect(() => {
        load();
        fetch('/api/vendor/profile', { headers: auth() }).then((r) => (r.ok ? r.json() : null)).then((p) => p?.currency && setCurrency(p.currency)).catch(() => undefined);
    }, [load]);
    useEffect(() => { key.current = null; }, [form?.type, form?.amount]);

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form || busy) return;
        if (!/^\d+(\.\d{1,3})?$/.test(form.amount.trim()) || Number(form.amount) <= 0) {
            return toast.error('Enter an amount like 1250 or 1250.50 (no commas)');
        }
        setBusy(true);
        key.current ??= newIdempotencyKey();
        try {
            const res = await fetch(`/api/suppliers/${encodeURIComponent(id)}/entries`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key.current, ...auth() },
                body: JSON.stringify({ type: form.type, amount: form.amount.trim(), description: form.note.trim() || undefined }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) {
                if (res.status < 500) key.current = null; // retry is safe with the same key only for server/network errors
                throw new Error(data.error || 'Could not save the entry');
            }
            key.current = null;
            toast.success(form.type === 'PURCHASE' ? 'Purchase saved' : 'Payment saved');
            setForm(null);
            load();
        } catch (err: any) {
            toast.error(err.message || 'Network error — try again; the entry will not be saved twice');
        } finally {
            setBusy(false);
        }
    };

    const undo = async (en: Entry) => {
        if (!window.confirm(`Undo this entry of ${formatMoney(en.amount, currency)}?\n\nAn opposite entry will be added; both stay in the history.`)) return;
        const res = await fetch(`/api/suppliers/${encodeURIComponent(id)}/entries/${encodeURIComponent(en.id)}/reverse`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: '{}' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return toast.error(data.error || 'Could not undo');
        toast.success('Entry undone — a reversal was added');
        load();
    };

    const saveDue = async (value: string | null) => {
        const res = await fetch(`/api/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ dueDate: value }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return toast.error(data.error || 'Could not save the due date');
        toast.success(value ? 'Due date saved' : 'Due date cleared');
        load();
    };

    if (error) return <div className="max-w-3xl mx-auto p-8 text-center"><p className="text-red-600 mb-4">{error}</p><button onClick={load} className="underline">Try again</button></div>;
    if (!s) return <div className="flex justify-center p-16"><div className="h-8 w-8 animate-spin rounded-full border-b-2 border-slate-500" aria-label="Loading" /></div>;

    const owe = Number(s.currentPayable || 0);
    return (
        <div className="max-w-4xl mx-auto space-y-6">
            <Toaster position="bottom-right" />
            <div className="flex items-center gap-4">
                <Link href="/dashboard/suppliers" className="rounded-full p-2 hover:bg-slate-100 dark:hover:bg-white/5" aria-label="Back to suppliers"><ArrowLeft className="text-slate-500" /></Link>
                <div>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{s.name}</h1>
                    {s.phoneNumber && <a href={`tel:${s.phoneNumber}`} className="flex items-center gap-1 text-sm text-slate-500"><Phone size={14} /> {s.phoneNumber}</a>}
                </div>
            </div>

            <div className="rounded-3xl bg-gradient-to-br from-amber-700 to-orange-800 p-8 text-white">
                <p className="text-white/80">{owe > 0 ? 'You owe' : owe < 0 ? 'Advance paid' : 'Settled'}</p>
                <p className="mt-1 text-5xl font-bold">{formatMoney(Math.abs(owe), currency)}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                    <label htmlFor="due" className="text-white/80">Pay by</label>
                    <input id="due" type="date" value={dueDraft} onChange={(e) => setDueDraft(e.target.value)} className="rounded-lg bg-white/15 px-2 py-1 [color-scheme:dark]" />
                    {dueDraft !== (s.dueDate || '') && <button onClick={() => saveDue(dueDraft || null)} className="rounded-lg bg-white px-3 py-1 font-semibold text-orange-800">Save</button>}
                    {s.dueDate && dueDraft === s.dueDate && <button onClick={() => saveDue(null)} className="px-2 py-1 underline">Clear</button>}
                </div>
                <div className="mt-6 flex gap-3">
                    <button onClick={() => setForm({ type: 'PURCHASE', amount: '', note: '' })} className="flex items-center gap-2 rounded-xl bg-white/15 px-5 py-3 font-semibold hover:bg-white/25"><ShoppingBag size={18} /> Purchase on credit</button>
                    <button onClick={() => setForm({ type: 'PAYMENT', amount: '', note: '' })} className="flex items-center gap-2 rounded-xl bg-white px-5 py-3 font-semibold text-orange-800 hover:bg-orange-50"><Wallet size={18} /> Payment made</button>
                </div>
            </div>

            {form && (
                <form onSubmit={save} className="space-y-4 rounded-2xl border border-slate-200 p-6 dark:border-white/10" aria-label="New supplier entry">
                    <h2 className="font-bold text-slate-900 dark:text-white">{form.type === 'PURCHASE' ? 'Purchase on credit' : 'Payment made'}</h2>
                    <input autoFocus inputMode="decimal" placeholder="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d.]/g, '') })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-2xl font-bold dark:border-white/10 dark:bg-white/5 dark:text-white" />
                    <input placeholder="Note (optional)" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })}
                        className="w-full rounded-xl border border-slate-200 bg-white px-4 py-3 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                    <div className="flex justify-end gap-3">
                        <button type="button" onClick={() => setForm(null)} className="px-4 py-2 text-slate-500">Cancel</button>
                        <button disabled={busy} className="rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-900">{busy ? 'Saving…' : 'Save'}</button>
                    </div>
                </form>
            )}

            <div className="overflow-hidden rounded-3xl border border-slate-200 dark:border-white/5">
                <h2 className="border-b border-slate-100 p-6 font-bold text-slate-900 dark:border-white/5 dark:text-white">Entries</h2>
                {s.entries.length === 0 ? (
                    <p className="p-12 text-center text-slate-500">No entries yet. Record a purchase or a payment.</p>
                ) : (
                    <ul className="divide-y divide-slate-100 dark:divide-white/5">
                        {s.entries.map((en) => (
                            <li key={en.id} className="flex items-center justify-between gap-4 p-5">
                                <div>
                                    <p className={`font-semibold text-slate-900 dark:text-white ${en.reversedBy ? 'line-through opacity-60' : ''}`}>{en.description || (en.type === 'PURCHASE' ? 'Purchase on credit' : 'Payment made')}</p>
                                    <p className="text-sm text-slate-500">{new Date(en.date).toLocaleString()}{en.reversedBy ? ' · Undone' : en.reversalOf ? ' · Reversal' : ''}</p>
                                    <EntryAttachments kind="supplier" partyId={id} entryId={en.id} attachments={en.attachments} onChange={load} />
                                </div>
                                <div className="flex items-center gap-3">
                                    <span className={`font-bold ${en.type === 'PAYMENT' ? 'text-emerald-600' : 'text-amber-700 dark:text-amber-400'} ${en.reversedBy ? 'line-through opacity-60' : ''}`}>
                                        {en.type === 'PAYMENT' ? '−' : '+'}{formatMoney(Number(en.amount), currency)}
                                    </span>
                                    {!en.reversedBy && !en.reversalOf && (
                                        <button onClick={() => undo(en)} className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10">Undo</button>
                                    )}
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    );
}
