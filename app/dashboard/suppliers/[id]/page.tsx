'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowLeft, Phone, ReceiptText, ShoppingBag, Wallet } from 'lucide-react';
import GlassSheet, { fieldCls, labelCls } from '@/components/ui/glass-sheet';
import { EmptyState, LoadError, Spinner, brandBtn } from '@/components/dashboard/ui';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { formatDay } from '@/lib/client/dates';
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
    const { refreshTrigger, triggerRefresh } = useDataRefresh();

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
    }, [load, refreshTrigger]);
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
            triggerRefresh();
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
        triggerRefresh();
    };

    const saveDue = async (value: string | null) => {
        const res = await fetch(`/api/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json', ...auth() }, body: JSON.stringify({ dueDate: value }) });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return toast.error(data.error || 'Could not save the due date');
        toast.success(value ? 'Due date saved' : 'Due date cleared');
        triggerRefresh();
    };

    if (error && !s) return <LoadError message={error} onRetry={load} />;
    if (!s) return <Spinner />;

    const owe = Math.round(Number(s.currentPayable || 0) * 100);
    const money = (n: number) => formatMoney(n, currency);
    return (
        <article className="space-y-4">
            <header className="flex items-center gap-2">
                <Link href="/dashboard/suppliers" aria-label="Back to suppliers" className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-slate-200/60 lg:hidden dark:hover:bg-white/10"><ArrowLeft className="h-5 w-5" /></Link>
                <div className="min-w-0 flex-1">
                    <h1 className="truncate font-display text-2xl font-bold tracking-tight text-ink dark:text-white">{s.name}</h1>
                    <p className="truncate text-sm text-slate-500">{s.phoneNumber || 'No phone number'}</p>
                </div>
                {s.phoneNumber && <a href={`tel:${s.phoneNumber}`} aria-label="Call supplier" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/10"><Phone className="h-[18px] w-[18px]" /></a>}
            </header>

            <section className="ink-card p-5 sm:p-6" aria-label="Balance">
                <p className="text-sm text-white/75">{owe > 0 ? 'You owe' : owe < 0 ? 'Advance paid' : 'All settled'}</p>
                <p className="mt-1 font-display text-4xl font-bold tracking-tight tabular-nums sm:text-[44px]">{money(Math.abs(owe) / 100)}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-white/10 px-3 py-1 text-sm">
                    <label htmlFor="due" className="text-white/75">Pay by</label>
                    <input id="due" type="date" value={dueDraft} onChange={(e) => setDueDraft(e.target.value)} className="h-9 rounded-lg bg-transparent px-1 !text-sm font-semibold text-white outline-none [color-scheme:dark] focus:ring-2 focus:ring-white/60" />
                    {dueDraft !== (s.dueDate || '') && <button type="button" onClick={() => saveDue(dueDraft || null)} className="!min-h-9 rounded-xl bg-white px-3 font-semibold text-[#231813]">Save</button>}
                    {s.dueDate && dueDraft === s.dueDate && <button type="button" onClick={() => saveDue(null)} className="!min-h-9 rounded-xl px-2 text-white/80 underline">Clear</button>}
                </div>
            </section>

            <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => setForm({ type: 'PURCHASE', amount: '', note: '' })} className="fill-credit flex h-14 items-center justify-center gap-2 rounded-[22px] text-[15px] font-semibold transition"><ShoppingBag className="h-5 w-5" aria-hidden="true" /> You bought</button>
                <button type="button" onClick={() => setForm({ type: 'PAYMENT', amount: '', note: '' })} className="fill-payment flex h-14 items-center justify-center gap-2 rounded-[22px] text-[15px] font-semibold transition"><Wallet className="h-5 w-5" aria-hidden="true" /> You paid</button>
            </div>

            <GlassSheet open={!!form} onClose={() => setForm(null)} title={form?.type === 'PAYMENT' ? 'Payment made' : 'Purchase on credit'}>
                {form && <form onSubmit={save} className="space-y-4">
                    <div><label className={labelCls} htmlFor="se-amount">Amount ({currency})</label><input id="se-amount" required inputMode="decimal" autoComplete="off" placeholder="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value.replace(/[^\d.]/g, '') })} className={`${fieldCls} !h-16 font-display !text-3xl font-bold tabular-nums`} /></div>
                    <div><label className={labelCls} htmlFor="se-note">Note (optional)</label><input id="se-note" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={fieldCls} /></div>
                    <button disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : 'Save'}</button>
                </form>}
            </GlassSheet>

            <section className="panel p-1.5" aria-label="Entries">
                <h2 className="px-3 pb-1 pt-3 font-display text-base font-bold text-ink dark:text-white">Entries</h2>
                {s.entries.length === 0 ? <EmptyState icon={ReceiptText} title="No entries yet" body="Record a purchase or a payment." /> : (
                    <ul>
                        {s.entries.map((en) => {
                            const payment = en.type === 'PAYMENT';
                            return (
                                <li key={en.id} className="flex items-start gap-3 rounded-[18px] px-3 py-3">
                                    <span aria-hidden="true" className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full ${payment ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15' : 'bg-red-50 text-red-600 dark:bg-red-500/15'}`}>{payment ? <Wallet className="h-5 w-5" /> : <ShoppingBag className="h-5 w-5" />}</span>
                                    <div className="min-w-0 flex-1">
                                        <p className={`break-words text-[15px] font-semibold text-ink dark:text-white ${en.reversedBy ? 'line-through opacity-60' : ''}`}>{en.description || (payment ? 'Payment made' : 'Purchase on credit')}</p>
                                        <p className="text-[13px] text-slate-500">{formatDay(en.date)}{en.reversedBy ? ' · Undone' : en.reversalOf ? ' · Reversal' : ''}</p>
                                        <EntryAttachments kind="supplier" partyId={id} entryId={en.id} attachments={en.attachments} onChange={load} />
                                    </div>
                                    <div className="shrink-0 text-right">
                                        <p className={`text-[15px] font-bold tabular-nums ${en.reversedBy ? 'text-slate-400 line-through' : payment ? 'text-emerald-600' : 'text-red-600'}`}>{payment ? '−' : '+'}{money(Number(en.amount))}</p>
                                        {!en.reversedBy && !en.reversalOf && <button type="button" onClick={() => undo(en)} className="!min-h-8 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10">Undo</button>}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                )}
            </section>
        </article>
    );
}
