'use client';

import { legacyMoney, partyMoney } from '@/lib/ledger/balances';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { ArrowDownLeft, ArrowUpRight, Clock3, FileText, MessageCircle, MessageSquare, Phone, ReceiptText, Share2 } from 'lucide-react';
import { getDeviceTimeHeaders, getLocalDateInputValue } from '@/lib/client-time';
import { buildReminder, formatMoney, whatsAppNumber } from '@/lib/client/reminder';
import { downloadStatement } from '@/lib/client/statement-pdf';
import { useConfirm } from '@/contexts/confirm-context';
import { api } from '@/lib/client/api';
import AddCustomerModal from '@/components/dashboard/add-customer-modal';
import EntryAttachments from '@/components/dashboard/entry-attachments';
import GlassSheet from '@/components/ui/glass-sheet';
import { DayGroups, EmptyState, HERO_CREDIT, Hero, HeroPill, IconTile, LoadError, RoundAction, Row, SectionHeader, Spinner, dueStatus, isPayment } from '@/components/dashboard/ui';
import { RecordActions, RecordBar, RecordEntry, recordActionCls } from '@/components/dashboard/party-record';
import { markRemoved } from '@/components/dashboard/list-detail';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { useQuickAdd } from '@/contexts/quick-add-context';

const WARN = 'text-[#ffcf87]';

/** One customer's khata: balance, credit limit, reminders and every entry. */
export default function CustomerDetail({ id, back, onDeleted }: { id: string; back?: string; onDeleted: () => void }) {
    const [loaded, setLoaded] = useState<{ id: string; customer: any } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const [reminding, setReminding] = useState(false);
    const { refreshTrigger, triggerRefresh } = useDataRefresh();
    const confirm = useConfirm();
    const { addEntry } = useQuickAdd();
    const [profile, setProfile] = useState<{ businessName?: string; upiId?: string | null; currency?: string }>({});

    const load = useCallback(() => Promise.all([api(`/api/customers/${encodeURIComponent(id)}`), api('/api/vendor/profile')])
        .then(([customer, profile]) => { setProfile(profile); setLoaded({ id, customer }); setError(null); })
        .catch((e) => setError(e.message)), [id]);
    useEffect(() => { load(); }, [load, refreshTrigger]);

    // A record still loading must not show the one that was open before it.
    const customer = loaded?.id === id ? loaded.customer : null;
    if (error && !customer) return <LoadError message={error} onRetry={load} />;
    if (!customer) return <Spinner />;

    const currency = profile.currency || 'INR';
    const money = (n: number) => formatMoney(n, currency);
    const name = customer.name || 'Unnamed customer';
    const balance = partyMoney(customer, currency).toMajor();
    const phone = String(customer.phoneNumber || '').trim();
    const due = balance > 0 ? dueStatus(customer.dueDate) : null;
    const limit = legacyMoney(customer.creditLimit, currency).toMajor();
    const over = limit > 0 && balance > limit;
    const used = limit > 0 && balance > 0 ? Math.min(1, balance / limit) : 0;
    const entries: any[] = customer.transactions ?? [];
    const reminder = buildReminder({ business: profile.businessName || 'us', customerName: name, balance: Number(customer.balance || 0), currency, dueDate: customer.dueDate, upiId: profile.upiId });

    const undo = async (tx: any) => {
        if (!await confirm({ title: 'Undo this entry?', body: `An opposite entry of ${money(Number(tx.amount))} will be added and the balance corrected. Both stay in the history.`, action: 'Undo entry' })) return;
        try {
            await api(`/api/transactions/${encodeURIComponent(tx.id)}/reverse`, { method: 'POST', json: { customerId: id } });
            toast.success('Entry undone. A reversal was added.');
            triggerRefresh();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not undo the entry');
        }
    };
    const remove = async () => {
        if (balance !== 0) return toast.error(balance > 0 ? `${name} still owes ${money(balance)}. Record the payment first, then delete.` : `${name} has an advance of ${money(-balance)}. Settle it first, then delete.`);
        if (!await confirm({ title: `Delete ${name}?`, body: 'The contact will be removed. Entries and notes stay in reports under Removed customer.', action: 'Delete', danger: true })) return;
        try {
            await api(`/api/customers/${encodeURIComponent(id)}`, { method: 'DELETE' });
            markRemoved(id);
            toast.success('Customer deleted');
            triggerRefresh();
            onDeleted();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not delete the customer');
        }
    };
    const statement = async () => {
        const toastId = toast.loading('Preparing the statement…');
        try {
            const report = await api<{ transactions?: any[] }>('/api/transactions/report', {
                method: 'POST', headers: getDeviceTimeHeaders(), json: { customerId: id, startDate: '2000-01-01', endDate: getLocalDateInputValue() },
            });
            await downloadStatement({
                title: 'Customer statement', name, phone, balance: balance, currency,
                status: balance > 0 ? 'to collect' : balance < 0 ? 'advance received' : 'settled',
                lines: (report.transactions ?? []).map((tx) => ({ date: tx.date, amount: tx.amount, type: isPayment(tx.type) ? 'Payment' : 'Credit', description: `${tx.description || (isPayment(tx.type) ? 'Payment received' : 'Credit given')}${tx.reversedBy ? ' (undone)' : ''}` })),
            });
            toast.success('Statement downloaded', { id: toastId });
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not prepare the statement', { id: toastId });
        }
    };
    const send = (url: string) => { setReminding(false); window.open(url, '_blank', 'noopener,noreferrer'); };

    return (
        <article className="flex flex-col gap-4 lg:min-h-[calc(100dvh-40px)]">
            <AddCustomerModal isOpen={editing} customer={customer} onClose={() => setEditing(false)} onSuccess={() => triggerRefresh('customer')} />
            <GlassSheet open={reminding} onClose={() => setReminding(false)} title={`Send reminder to ${name}`}>
                <ul className="rows -mx-2 rounded-2xl">
                    <Row leading={<IconTile icon={MessageCircle} tone="bg-emerald-600/10 text-emerald-600" />} title="WhatsApp" onClick={() => send(`https://wa.me/${whatsAppNumber(phone)}?text=${encodeURIComponent(reminder)}`)} />
                    <Row leading={<IconTile icon={MessageSquare} />} title="SMS" onClick={() => { setReminding(false); window.location.href = `sms:${phone}?body=${encodeURIComponent(reminder)}`; }} />
                    <Row leading={<IconTile icon={Share2} />} title="Copy the message" onClick={() => { setReminding(false); navigator.clipboard.writeText(reminder).then(() => toast.success('Reminder copied'), () => toast.error('Could not copy the reminder')); }} />
                </ul>
            </GlassSheet>

            <RecordBar kind="customer" back={back} onEdit={() => setEditing(true)} onDelete={remove} />
            <Hero party={{ name, phone }} label={balance > 0 ? 'To collect' : balance < 0 ? 'Advance received' : 'All settled'} value={money(Math.abs(balance))}
                pill={due && <HeroPill tone={due.overdue ? HERO_CREDIT : WARN}><Clock3 className="h-3.5 w-3.5" aria-hidden="true" />{due.label}</HeroPill>}
                actions={<>
                    {phone && <RoundAction onInk icon={Phone} label="Call" href={`tel:${phone}`} />}
                    {phone && <RoundAction onInk icon={MessageCircle} label="Remind" onClick={() => setReminding(true)} />}
                    <RoundAction onInk icon={ReceiptText} label="Invoice" href={`/dashboard/invoices/new?customer=${encodeURIComponent(id)}`} />
                    <RoundAction onInk icon={FileText} label="Statement" onClick={statement} />
                </>}>
                {limit > 0 && <div className="mt-4">
                    <div className="h-1.5 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-label="Credit limit used" aria-valuenow={Math.round(used * 100)} aria-valuemin={0} aria-valuemax={100}><div className={`h-full rounded-full ${over ? 'bg-[#f2b95f]' : 'bg-white'}`} style={{ width: `${used * 100}%` }} /></div>
                    <p className={`mt-2 text-[13px] ${over ? WARN : 'text-white/75'}`}>{over ? `Over the ${money(limit)} credit limit by ${money(partyMoney(customer, currency).subtract(legacyMoney(limit, currency)).toMajor())}` : `${Math.round(used * 100)}% of ${money(limit)} credit limit used`}</p>
                </div>}
            </Hero>

            <section aria-label="Entries">
                <SectionHeader title="Recent entries" count={entries.length} />
                {entries.length ? (
                    <DayGroups entries={entries}>
                        {(tx) => {
                            const payment = isPayment(tx.type);
                            return (
                                <RecordEntry key={tx.id} entry={tx} payment={payment} icon={payment ? ArrowDownLeft : ArrowUpRight} title={tx.description || (payment ? 'Payment received' : 'Credit given')}
                                    amount={money(Number(tx.amount))} onUndo={tx.source === 'INVOICE' ? undefined : () => undo(tx)}>
                                    {tx.invoiceId && <Link href={`/dashboard/invoices/${tx.invoiceId}`} className="text-[13px] font-semibold text-brand-strong hover:underline">View invoice</Link>}
                                    <EntryAttachments kind="customer" partyId={id} entryId={tx.id} attachments={tx.attachments} onChange={load} />
                                </RecordEntry>
                            );
                        }}
                    </DayGroups>
                ) : <div className="panel"><EmptyState icon={ReceiptText} title="No entries yet" body="Record what they took or paid with the buttons below." /></div>}
            </section>

            <RecordActions>
                <button type="button" onClick={() => addEntry('CREDIT', customer)} className={`fill-credit ${recordActionCls}`}><ArrowUpRight className="h-5 w-5" aria-hidden="true" /> Credit</button>
                <button type="button" onClick={() => addEntry('PAYMENT', customer)} className={`fill-payment ${recordActionCls}`}><ArrowDownLeft className="h-5 w-5" aria-hidden="true" /> Payment</button>
            </RecordActions>
        </article>
    );
}
