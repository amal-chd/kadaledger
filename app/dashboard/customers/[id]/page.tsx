'use client';
import EntryAttachments from '@/components/dashboard/entry-attachments';

import { useCallback, useEffect, useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowLeft, ArrowUpRight, Download, MessageCircle, MessageSquare, Pencil, Phone, ReceiptText, Trash2 } from 'lucide-react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { getDeviceTimeHeaders, getLocalDateInputValue } from '@/lib/client-time';
import { buildReminder, formatMoney, whatsAppNumber } from '@/lib/client/reminder';
import { api } from '@/lib/client/api';
import { formatDay } from '@/lib/client/dates';
import AddCustomerModal from '@/components/dashboard/add-customer-modal';
import { EmptyState, LoadError, Spinner } from '@/components/dashboard/ui';
import { markRemoved } from '@/components/dashboard/list-detail';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { useQuickAdd } from '@/contexts/quick-add-context';

export default function CustomerDetailsPage() {
    const params = useParams();
    const router = useRouter();
    const [customer, setCustomer] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);
    const [editing, setEditing] = useState(false);
    const { refreshTrigger, triggerRefresh } = useDataRefresh();
    const { addEntry } = useQuickAdd();
    const [profile, setProfile] = useState<{ businessName?: string; upiId?: string | null; currency?: string }>({});
    const [dueDraft, setDueDraft] = useState('');

    const fetchCustomer = useCallback(() => api(`/api/customers/${encodeURIComponent(String(params.id))}`)
        .then((c) => { setCustomer(c); setError(null); })
        .catch((e) => setError(e.message)), [params.id]);
    useEffect(() => { fetchCustomer(); }, [fetchCustomer, refreshTrigger]);

    useEffect(() => {
        fetch('/api/vendor/profile', { headers: { Authorization: `Bearer ${localStorage.getItem('token')}` } })
            .then((r) => (r.ok ? r.json() : null))
            .then((p) => p && setProfile(p))
            .catch(() => undefined);
    }, []);
    useEffect(() => { setDueDraft(customer?.dueDate || ''); }, [customer?.dueDate]);

    const currency = profile.currency || 'INR';
    const reminderText = customer
        ? buildReminder({ business: profile.businessName || 'us', customerName: customer.name, balance: Number(customer.balance || 0), currency, dueDate: customer.dueDate, upiId: profile.upiId })
        : '';

    const saveDueDate = async (value: string | null) => {
        const res = await fetch(`/api/customers/${params.id}`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
            body: JSON.stringify({ dueDate: value }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return toast.error(data.error || 'Could not save the due date');
        toast.success(value ? 'Due date saved' : 'Due date cleared');
        triggerRefresh('customer');
    };

    const undoEntry = async (tx: any) => {
        if (!window.confirm(`Undo this entry of ${formatMoney(Number(tx.amount), currency)}?\n\nAn opposite entry will be added and the balance corrected. Both stay in the history.`)) return;
        const res = await fetch(`/api/transactions/${encodeURIComponent(tx.id)}/reverse`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${localStorage.getItem('token')}` },
            body: JSON.stringify({ customerId: params.id }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) return toast.error(data.error || 'Could not undo the entry');
        toast.success('Entry undone — a reversal was added');
        triggerRefresh();
    };

    const remove = async () => {
        if (Math.round(Number(customer.balance || 0) * 100) !== 0) return toast.error('This khata still has a balance. Settle it before deleting.');
        if (!window.confirm(`Delete ${customer.name || 'this customer'} and their entry history? This can't be undone.`)) return;
        try {
            await api(`/api/customers/${encodeURIComponent(customer.id)}`, { method: 'DELETE' });
            markRemoved(customer.id);
            toast.success('Customer deleted');
            triggerRefresh();
            router.replace('/dashboard/customers');
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not delete the customer');
        }
    };

    const downloadCustomerPDF = async () => {
        const toastId = toast.loading('Generating report...');
        try {
            // Fetch full transaction history
            const token = localStorage.getItem('token');
            const res = await fetch('/api/transactions/report', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`,
                    ...getDeviceTimeHeaders()
                },
                body: JSON.stringify({
                    customerId: customer.id,
                    startDate: '2000-01-01', // Start from beginning
                    endDate: getLocalDateInputValue() // Until today (device local date)
                })
            });

            if (!res.ok) {
                const errData = await res.json().catch(() => ({}));
                throw new Error(errData.error || 'Failed to fetch full report data');
            }

            const reportData = await res.json();
            const allTransactions = reportData.transactions || [];

            // Dynamic import for jspdf and jspdf-autotable
            const { jsPDF } = await import('jspdf');
            const autoTable = (await import('jspdf-autotable')).default;

            const doc: any = new jsPDF();

            doc.setFontSize(20);
            doc.text('Customer Transaction Report', 14, 22);
            doc.setFontSize(11);
            doc.text(`Customer: ${customer.name}`, 14, 30);
            doc.text(`Phone: ${customer.phoneNumber || '-'}`, 14, 36);
            doc.text(`Generated on: ${new Date().toLocaleDateString()}`, 14, 42);

            // Balance summary
            doc.setFontSize(12);
            doc.text(`Current Balance: Rs. ${Math.abs(customer.balance).toLocaleString('en-IN')}`, 14, 50);
            doc.text(`Status: ${customer.balance < 0 ? 'You will Give' : customer.balance > 0 ? 'You will Get' : 'Settled'}`, 14, 56);

            // Prepare table data
            const headers = [['Date', 'Description', 'Type', 'Amount']];
            const data = allTransactions.map((tx: any) => [
                new Date(tx.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }),
                (tx.description || ((tx.type === 'PAYMENT' || tx.type === 'DEBIT') ? 'Payment Received' : 'Credit Given')) + (tx.reversedBy ? ' (reversed)' : ''),
                tx.type,
                `Rs. ${tx.amount.toLocaleString('en-IN')}`
            ]);

            autoTable(doc, {
                startY: 65,
                head: headers,
                body: data,
                theme: 'grid' as any,
                headStyles: { fillColor: [184, 74, 34] as [number, number, number] },
                alternateRowStyles: { fillColor: [250, 247, 244] as [number, number, number] },
                styles: { fontSize: 9 }
            });

            doc.save(`${customer.name}_Report_${getLocalDateInputValue()}.pdf`);
            toast.success('Report downloaded successfully', { id: toastId });
        } catch (error: any) {
            console.error('PDF Generation Error:', error);
            toast.error(`Failed: ${error.message || 'Unknown error'}`, { id: toastId });
        }
    };

    if (error && !customer) return <LoadError message={error} onRetry={fetchCustomer} />;
    if (!customer) return <Spinner />;

    const balance = Math.round(Number(customer.balance || 0) * 100);
    const phone = String(customer.phoneNumber || '').trim();
    const money = (n: number) => formatMoney(n, currency);
    const overdue = balance > 0 && customer.dueDate && customer.dueDate < getLocalDateInputValue();
    const entries: any[] = customer.transactions ?? [];
    const round = 'inline-flex h-11 items-center gap-2 rounded-2xl bg-panel px-3.5 text-sm font-semibold text-ink transition hover:bg-slate-100 dark:text-white dark:hover:bg-white/10';

    return (
        <article className="space-y-4">
            <AddCustomerModal isOpen={editing} customer={customer} onClose={() => setEditing(false)} onSuccess={() => triggerRefresh('customer')} />

            <header className="flex items-center gap-2">
                <Link href="/dashboard/customers" aria-label="Back to customers" className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-slate-200/60 lg:hidden dark:hover:bg-white/10"><ArrowLeft className="h-5 w-5" /></Link>
                <div className="min-w-0 flex-1">
                    <h1 className="truncate font-display text-2xl font-bold tracking-tight text-ink dark:text-white">{customer.name || 'Unnamed customer'}</h1>
                    <p className="truncate text-sm text-slate-500">{phone || 'No phone number'}</p>
                </div>
                <button type="button" onClick={() => setEditing(true)} aria-label="Edit customer" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-200/60 dark:text-slate-300 dark:hover:bg-white/10"><Pencil className="h-[18px] w-[18px]" /></button>
                <button type="button" onClick={remove} aria-label="Delete customer" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-red-50 hover:text-red-600 dark:text-slate-300 dark:hover:bg-red-500/10"><Trash2 className="h-[18px] w-[18px]" /></button>
            </header>

            <section className="ink-card p-5 sm:p-6" aria-label="Balance">
                <p className="text-sm text-white/75">{balance > 0 ? 'Owes you' : balance < 0 ? 'Paid in advance' : 'All settled'}</p>
                <p className="mt-1 font-display text-4xl font-bold tracking-tight tabular-nums sm:text-[44px]">{money(Math.abs(balance) / 100)}</p>
                <div className="mt-4 flex flex-wrap items-center gap-2 rounded-2xl bg-white/10 px-3 py-1 text-sm">
                    <label htmlFor="due" className={overdue ? 'font-semibold text-[#ffb4ad]' : 'text-white/75'}>{overdue ? 'Was due' : 'Payment due'}</label>
                    <input id="due" type="date" value={dueDraft} onChange={(e) => setDueDraft(e.target.value)} className="h-9 rounded-lg bg-transparent px-1 !text-sm font-semibold text-white outline-none [color-scheme:dark] focus:ring-2 focus:ring-white/60" />
                    {dueDraft !== (customer.dueDate || '') && <button type="button" onClick={() => saveDueDate(dueDraft || null)} className="!min-h-9 rounded-xl bg-white px-3 font-semibold text-[#231813]">Save</button>}
                    {customer.dueDate && dueDraft === customer.dueDate && <button type="button" onClick={() => saveDueDate(null)} className="!min-h-9 rounded-xl px-2 text-white/80 underline">Clear</button>}
                </div>
            </section>

            <div className="grid grid-cols-2 gap-3">
                <button type="button" onClick={() => addEntry('CREDIT', customer)} className="fill-credit flex h-14 items-center justify-center gap-2 rounded-[22px] text-[15px] font-semibold transition"><ArrowUpRight className="h-5 w-5" aria-hidden="true" /> You gave</button>
                <button type="button" onClick={() => addEntry('PAYMENT', customer)} className="fill-payment flex h-14 items-center justify-center gap-2 rounded-[22px] text-[15px] font-semibold transition"><ArrowDownLeft className="h-5 w-5" aria-hidden="true" /> You got</button>
            </div>

            <div className="flex flex-wrap gap-2">
                {phone && <>
                    <a href={`https://wa.me/${whatsAppNumber(phone)}?text=${encodeURIComponent(reminderText)}`} target="_blank" rel="noopener noreferrer" className={round}><MessageCircle className="h-4 w-4 text-emerald-600" aria-hidden="true" /> WhatsApp</a>
                    <a href={`sms:${phone}?body=${encodeURIComponent(reminderText)}`} className={round}><MessageSquare className="h-4 w-4 text-slate-500" aria-hidden="true" /> SMS</a>
                    <a href={`tel:${phone}`} className={round}><Phone className="h-4 w-4 text-slate-500" aria-hidden="true" /> Call</a>
                </>}
                <button type="button" onClick={downloadCustomerPDF} className={round}><Download className="h-4 w-4 text-slate-500" aria-hidden="true" /> Statement PDF</button>
            </div>

            <section className="panel p-1.5" aria-label="Entries">
                <h2 className="px-3 pb-1 pt-3 font-display text-base font-bold text-ink dark:text-white">Entries</h2>
                {entries.length ? (
                    <ul>
                        {entries.map((tx) => {
                            const payment = tx.type === 'PAYMENT' || tx.type === 'DEBIT';
                            return (
                                <li key={tx.id} className="flex items-start gap-3 rounded-[18px] px-3 py-3">
                                    <span aria-hidden="true" className={`mt-0.5 grid h-10 w-10 shrink-0 place-items-center rounded-full ${payment ? 'bg-emerald-50 text-emerald-600 dark:bg-emerald-500/15' : 'bg-red-50 text-red-600 dark:bg-red-500/15'}`}>{payment ? <ArrowDownLeft className="h-5 w-5" /> : <ArrowUpRight className="h-5 w-5" />}</span>
                                    <div className="min-w-0 flex-1">
                                        <p className={`break-words text-[15px] font-semibold text-ink dark:text-white ${tx.reversedBy ? 'line-through opacity-60' : ''}`}>{tx.description || (payment ? 'Payment received' : 'Credit given')}</p>
                                        <p className="text-[13px] text-slate-500">{formatDay(tx.date)}, {new Date(tx.date).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}{tx.reversedBy ? ' · Undone' : tx.reversalOf ? ' · Reversal' : ''}</p>
                                        {tx.invoiceId && <Link href={`/dashboard/invoices/${tx.invoiceId}`} className="text-[13px] font-semibold text-brand-strong hover:underline">View invoice</Link>}
                                        <EntryAttachments kind="customer" partyId={String(params.id)} entryId={tx.id} attachments={tx.attachments} onChange={fetchCustomer} />
                                    </div>
                                    <div className="shrink-0 text-right">
                                        <p className={`text-[15px] font-bold tabular-nums ${tx.reversedBy ? 'text-slate-400 line-through' : payment ? 'text-emerald-600' : 'text-red-600'}`}>{payment ? '−' : '+'}{money(Number(tx.amount))}</p>
                                        {!tx.reversedBy && !tx.reversalOf && tx.source !== 'INVOICE' && <button type="button" onClick={() => undoEntry(tx)} className="!min-h-8 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10">Undo</button>}
                                    </div>
                                </li>
                            );
                        })}
                    </ul>
                ) : <EmptyState icon={ReceiptText} title="No entries yet" body="Record what they took or paid with the buttons above." />}
            </section>
        </article>
    );
}
