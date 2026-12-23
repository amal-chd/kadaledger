'use client';

import { partyMoney, validPositiveAmount } from '@/lib/ledger/balances';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Clock3, FileText, Phone, ReceiptText, ShoppingBag, Wallet } from 'lucide-react';
import GlassSheet, { fieldCls, labelCls } from '@/components/ui/glass-sheet';
import { DayGroups, EmptyState, HERO_CREDIT, Hero, HeroPill, LoadError, RoundAction, SectionHeader, Spinner, brandBtn, dueStatus } from '@/components/dashboard/ui';
import { RecordActions, RecordBar, RecordEntry, recordActionCls } from '@/components/dashboard/party-record';
import { markRemoved } from '@/components/dashboard/list-detail';
import { useConfirm } from '@/contexts/confirm-context';
import { api } from '@/lib/client/api';
import { downloadStatement } from '@/lib/client/statement-pdf';
import { useDataRefresh } from '@/contexts/data-refresh-context';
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
    const [edit, setEdit] = useState<{ name: string; phoneNumber: string; dueDate: string } | null>(null);
    const router = useRouter();
    const key = useRef<string | null>(null);
    const { refreshTrigger, triggerRefresh } = useDataRefresh();
    const confirm = useConfirm();

    const load = useCallback(async () => {
        try {
            const [data, profile] = await Promise.all([
                api<Supplier>(`/api/suppliers/${encodeURIComponent(id)}?limit=200`),
                api<{ currency?: string }>('/api/vendor/profile'),
            ]);
            setCurrency(profile.currency || 'INR');
            setS(data);
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, [id]);

    useEffect(() => {
        load();
    }, [load, refreshTrigger]);
    useEffect(() => { key.current = null; }, [form?.type, form?.amount, form?.note]);

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!form || busy) return;
        if (!validPositiveAmount(form.amount, currency)) return toast.error(`Enter a positive amount in ${currency} with no commas.`);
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
            if (!data.id) throw new Error('No confirmation received. Retry this same entry to check it.');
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
        if (!await confirm({ title: 'Undo this entry?', body: `An opposite entry of ${formatMoney(en.amount, currency)} will be added and the balance corrected. Both stay in the history.`, action: 'Undo entry' })) return;
        const res = await fetch(`/api/suppliers/${encodeURIComponent(id)}/entries/${encodeURIComponent(en.id)}/reverse`, { method: 'POST', headers: { 'Content-Type': 'application/json', ...auth() }, body: '{}' });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return toast.error(data.error || 'Could not undo');
        toast.success('Entry undone. A reversal was added.');
        triggerRefresh();
    };

    const saveEdit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!edit || busy) return;
        setBusy(true);
        try {
            await api(`/api/suppliers/${encodeURIComponent(id)}`, { method: 'PATCH', json: { ...edit, dueDate: edit.dueDate || null } });
            toast.success('Supplier saved');
            setEdit(null);
            triggerRefresh();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not save the supplier');
        } finally {
            setBusy(false);
        }
    };
    const remove = async () => {
        if (!s) return;
        if (partyMoney(s, currency, true).amount !== 0n) return toast.error(`${s.name} still has a balance. Settle it first, then delete.`);
        if (!await confirm({ title: `Delete ${s.name}?`, body: 'The contact will be removed. Entries stay in backups. Download the statement first if you need a copy.', action: 'Delete', danger: true })) return;
        try {
            await api(`/api/suppliers/${encodeURIComponent(id)}`, { method: 'DELETE' });
            markRemoved(id);
            toast.success('Supplier deleted');
            triggerRefresh();
            router.replace('/dashboard/suppliers');
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not delete the supplier');
        }
    };

    if (error && !s) return <LoadError message={error} onRetry={load} />;
    if (!s) return <Spinner />;

    const owe = partyMoney(s, currency, true).toMajor();
    const due = owe > 0 ? dueStatus(s.dueDate) : null;
    const money = (n: number) => formatMoney(n, currency);
    const titleOf = (en: Entry) => en.description || (en.type === 'PAYMENT' ? 'Payment made' : 'Purchase on credit');
    const statement = () => downloadStatement({
        title: 'Supplier statement', name: s.name, phone: s.phoneNumber, balance: owe, currency, status: owe > 0 ? 'you owe' : owe < 0 ? 'advance paid' : 'settled',
        lines: s.entries.map((en) => ({ date: en.date, amount: en.amount, type: en.type === 'PAYMENT' ? 'Payment' : 'Purchase', description: `${titleOf(en)}${en.reversedBy ? ' (undone)' : ''}` })),
    }).then(() => toast.success('Statement downloaded'), () => toast.error('Could not prepare the statement'));

    return (
        <article className="flex flex-col gap-4 lg:min-h-[calc(100dvh-40px)]">
            <RecordBar kind="supplier" back="/dashboard/suppliers" onEdit={() => setEdit({ name: s.name, phoneNumber: s.phoneNumber || '', dueDate: s.dueDate || '' })} onDelete={remove} />
            <Hero party={{ name: s.name, phone: s.phoneNumber }} label={owe > 0 ? 'You owe' : owe < 0 ? 'Advance paid' : 'All settled'} value={money(Math.abs(owe))}
                pill={due && <HeroPill tone={due.overdue ? HERO_CREDIT : 'text-[#ffcf87]'}><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{due.label}</HeroPill>}
                actions={<>
                    {s.phoneNumber && <RoundAction onInk icon={Phone} label="Call" href={`tel:${s.phoneNumber}`} />}
                    <RoundAction onInk icon={FileText} label="Statement" onClick={statement} />
                </>} />

            <GlassSheet open={!!form} onClose={() => setForm(null)} title={form?.type === 'PAYMENT' ? 'Payment made' : 'Purchase on credit'}>
                {form && <form onSubmit={save} className="space-y-4">
                    <div><label className={labelCls} htmlFor="se-amount">Amount ({currency})</label><input id="se-amount" required inputMode="decimal" autoComplete="off" placeholder="0" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} className={`${fieldCls} !h-16 font-display !text-3xl font-bold tabular-nums`} /></div>
                    <div><label className={labelCls} htmlFor="se-note">Note (optional)</label><input id="se-note" maxLength={200} value={form.note} onChange={(e) => setForm({ ...form, note: e.target.value })} className={fieldCls} /></div>
                    <button disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : 'Save'}</button>
                </form>}
            </GlassSheet>
            <GlassSheet open={!!edit} onClose={() => setEdit(null)} title="Edit supplier">
                {edit && <form onSubmit={saveEdit} className="space-y-4">
                    <div><label className={labelCls} htmlFor="sd-name">Supplier name</label><input id="sd-name" required maxLength={120} value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={fieldCls} /></div>
                    <div><label className={labelCls} htmlFor="sd-phone">Phone (optional)</label><input id="sd-phone" type="tel" value={edit.phoneNumber} onChange={(e) => setEdit({ ...edit, phoneNumber: e.target.value })} className={fieldCls} /></div>
                    <div><label className={labelCls} htmlFor="sd-due">Pay by (optional)</label><input id="sd-due" type="date" value={edit.dueDate} onChange={(e) => setEdit({ ...edit, dueDate: e.target.value })} className={fieldCls} /></div>
                    <button disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : 'Save changes'}</button>
                </form>}
            </GlassSheet>

            <section aria-label="Entries">
                <SectionHeader title="Recent entries" count={s.entries.length} />
                {s.entries.length ? (
                    <DayGroups entries={s.entries}>
                        {(en) => {
                            const payment = en.type === 'PAYMENT';
                            return (
                                <RecordEntry key={en.id} entry={en} payment={payment} icon={payment ? Wallet : ShoppingBag} title={titleOf(en)} amount={money(Number(en.amount))} onUndo={() => undo(en)}>
                                    <EntryAttachments kind="supplier" partyId={id} entryId={en.id} attachments={en.attachments} onChange={load} />
                                </RecordEntry>
                            );
                        }}
                    </DayGroups>
                ) : <div className="panel"><EmptyState icon={ReceiptText} title="No entries yet" body="Record a purchase or a payment with the buttons below." /></div>}
            </section>

            <RecordActions>
                <button type="button" onClick={() => setForm({ type: 'PURCHASE', amount: '', note: '' })} className={`fill-purchase ${recordActionCls}`}><ShoppingBag className="h-5 w-5" aria-hidden="true" /> Purchase</button>
                <button type="button" onClick={() => setForm({ type: 'PAYMENT', amount: '', note: '' })} className={`fill-payment ${recordActionCls}`}><Wallet className="h-5 w-5" aria-hidden="true" /> Payment</button>
            </RecordActions>
        </article>
    );
}
