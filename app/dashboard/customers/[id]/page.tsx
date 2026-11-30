'use client';
import EntryAttachments from '@/components/dashboard/entry-attachments';

import { useState, useEffect, useRef } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { ArrowLeft, Phone, Plus, Minus, Calendar, Download, MessageSquare, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import toast, { Toaster } from 'react-hot-toast';
import { getDeviceTimeHeaders, getLocalDateInputValue } from '@/lib/client-time';
import { buildReminder, formatMoney, whatsAppNumber } from '@/lib/client/reminder';
import { postKhataEntry, newIdempotencyKey } from '@/lib/client/khata-entry';

export default function CustomerDetailsPage() {
    const params = useParams();
    const router = useRouter();
    const [customer, setCustomer] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [modal, setModal] = useState<{ isOpen: boolean; type: 'CREDIT' | 'PAYMENT' }>({ isOpen: false, type: 'CREDIT' });
    const [amount, setAmount] = useState('');
    const [description, setDescription] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const [profile, setProfile] = useState<{ businessName?: string; upiId?: string | null; currency?: string }>({});
    const [dueDraft, setDueDraft] = useState('');
    // One key per entry attempt: reused on retry, reset when the entry changes or succeeds.
    const entryKey = useRef<string | null>(null);
    useEffect(() => { entryKey.current = null; }, [amount, modal.type, customer?.id]);

    useEffect(() => {
        if (params.id) {
            fetchCustomer();
        }
    }, [params.id]);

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
        fetchCustomer();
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
        fetchCustomer();
    };

    const fetchCustomer = async () => {
        try {
            const token = localStorage.getItem('token');
            const res = await fetch(`/api/customers/${params.id}`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setCustomer(data);
            } else {
                router.push('/dashboard/customers');
            }
        } catch (error) {
            console.error(error);
        } finally {
            setLoading(false);
        }
    };

    const handleTransaction = async (e: React.FormEvent) => {
        e.preventDefault();
        if (submitting) return;
        setSubmitting(true);
        entryKey.current ??= newIdempotencyKey();

        try {
            const result = await postKhataEntry(
                {
                    customerId: customer.id,
                    amount,
                    type: modal.type,
                    description: description || (modal.type === 'CREDIT' ? 'Credit Added' : 'Payment Received'),
                },
                { token: localStorage.getItem('token'), idempotencyKey: entryKey.current }
            );

            if (result.ok) {
                entryKey.current = null;
                toast.success('Transaction added successfully!');
                setModal({ ...modal, isOpen: false });
                setAmount('');
                setDescription('');
                fetchCustomer(); // Refresh data
            } else {
                // Keep the key on retryable errors so a retry cannot double-post.
                if (!result.retryable) entryKey.current = null;
                toast.error(result.error);
            }
        } finally {
            setSubmitting(false);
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
            doc.text(`Phone: ${customer.phoneNumber}`, 14, 36);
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
                headStyles: { fillColor: [37, 99, 235] as [number, number, number] },
                alternateRowStyles: { fillColor: [240, 250, 255] as [number, number, number] },
                styles: { fontSize: 9 }
            });

            doc.save(`${customer.name}_Report_${getLocalDateInputValue()}.pdf`);
            toast.success('Report downloaded successfully', { id: toastId });
        } catch (error: any) {
            console.error('PDF Generation Error:', error);
            toast.error(`Failed: ${error.message || 'Unknown error'}`, { id: toastId });
        }
    };

    if (loading) {
        return (
            <div className="flex items-center justify-center min-h-[400px]">
                <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-600"></div>
            </div>
        );
    }

    if (!customer) return null;

    return (
        <div className="space-y-8 max-w-5xl mx-auto">
            <Toaster position="bottom-right" />

            {/* Header */}
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
                <div className="flex items-center gap-4">
                    <Link href="/dashboard/customers" className="p-2 hover:bg-slate-100 dark:hover:bg-white/5 rounded-full transition-colors">
                        <ArrowLeft className="text-slate-500 dark:text-slate-400" />
                    </Link>
                    <div>
                        <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{customer.name}</h1>
                        <p className="text-slate-500 dark:text-slate-400 text-sm flex items-center gap-2">
                            <Phone size={14} /> {customer.phoneNumber}
                        </p>
                    </div>
                </div>

                <div className="flex items-center gap-3">
                    <a
                        href={`tel:${customer.phoneNumber}`}
                        className="bg-slate-100 dark:bg-white/5 hover:bg-slate-200 dark:hover:bg-white/10 p-3 rounded-xl text-slate-600 dark:text-slate-300 transition-colors"
                        title="Call"
                    >
                        <Phone size={20} />
                    </a>
                    <a
                        href={`sms:${customer.phoneNumber}?body=${encodeURIComponent(reminderText)}`}
                        className="bg-blue-50 dark:bg-blue-900/10 hover:bg-blue-100 dark:hover:bg-blue-900/20 p-3 rounded-xl text-blue-600 dark:text-blue-400 transition-colors"
                        title="SMS Reminder"
                    >
                        <MessageSquare size={20} />
                    </a>
                    <a
                        href={`https://wa.me/${whatsAppNumber(String(customer.phoneNumber || ''))}?text=${encodeURIComponent(reminderText)}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="bg-green-50 dark:bg-green-900/10 hover:bg-green-100 dark:hover:bg-green-900/20 p-3 rounded-xl text-green-600 dark:text-green-400 transition-colors"
                        title="WhatsApp Reminder"
                    >
                        <MessageCircle size={20} />
                    </a>
                </div>
            </div>

            {/* Balance Card */}
            <div className="bg-gradient-to-br from-blue-600 to-indigo-700 rounded-3xl p-8 text-white shadow-xl relative overflow-hidden">
                <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -translate-y-1/2 translate-x-1/2"></div>

                <div className="relative z-10 flex flex-col md:flex-row items-center justify-between gap-8">
                    <div>
                        <p className="text-blue-100/80 font-medium mb-2">Current Balance</p>
                        <h2 className="text-5xl font-bold mb-2">{formatMoney(Math.abs(Number(customer.balance || 0)), currency)}</h2>
                        <p className={`text-sm font-bold px-3 py-1 rounded-full w-fit ${customer.balance < 0 ? 'bg-red-500/20 text-red-100' : 'bg-emerald-500/20 text-emerald-100'}`}>
                            {customer.balance < 0 ? 'You will Give' : customer.balance > 0 ? 'You will Get' : 'Settled'}
                        </p>
                        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
                            <label htmlFor="due" className="text-blue-100/80">Payment due</label>
                            <input id="due" type="date" value={dueDraft} onChange={(e) => setDueDraft(e.target.value)}
                                className="rounded-lg bg-white/15 px-2 py-1 text-white [color-scheme:dark]" />
                            {dueDraft !== (customer.dueDate || '') && (
                                <button type="button" onClick={() => saveDueDate(dueDraft || null)} className="rounded-lg bg-white px-3 py-1 font-semibold text-blue-700">Save</button>
                            )}
                            {customer.dueDate && dueDraft === customer.dueDate && (
                                <button type="button" onClick={() => saveDueDate(null)} className="rounded-lg px-2 py-1 text-blue-100 underline">Clear</button>
                            )}
                        </div>
                    </div>

                    <div className="flex gap-4">
                        <button
                            onClick={() => setModal({ isOpen: true, type: 'CREDIT' })}
                            className="bg-red-500 hover:bg-red-600 text-white px-8 py-4 rounded-xl font-bold shadow-lg transition-all flex flex-col items-center gap-2 min-w-[140px]"
                        >
                            <Minus size={24} />
                            <span>Gave Credit</span>
                        </button>
                        <button
                            onClick={() => setModal({ isOpen: true, type: 'PAYMENT' })}
                            className="bg-emerald-500 hover:bg-emerald-600 text-white px-8 py-4 rounded-xl font-bold shadow-lg transition-all flex flex-col items-center gap-2 min-w-[140px]"
                        >
                            <Plus size={24} />
                            <span>Got Payment</span>
                        </button>
                    </div>
                </div>
            </div>

            {/* Transactions History */}
            <div className="bg-white dark:bg-[#0f172a] rounded-3xl border border-slate-200 dark:border-white/5 overflow-hidden">
                <div className="p-6 border-b border-slate-100 dark:border-white/5 flex items-center justify-between">
                    <h3 className="font-bold text-slate-900 dark:text-white text-lg">Transaction History</h3>
                    <button
                        onClick={downloadCustomerPDF}
                        className="text-blue-600 dark:text-blue-400 text-sm font-bold flex items-center gap-2 hover:bg-blue-50 dark:hover:bg-blue-900/20 px-4 py-2 rounded-lg transition-colors"
                    >
                        <Download size={16} /> PDF Report
                    </button>
                </div>

                <div className="divide-y divide-slate-100 dark:divide-white/5">
                    {customer.transactions?.length > 0 ? (
                        customer.transactions.map((tx: any) => (
                            <div key={tx.id} className="p-6 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-white/5 transition-colors">
                                <div className="flex items-center gap-4">
                                    <div className={`w-12 h-12 rounded-full flex items-center justify-center ${(tx.type === 'PAYMENT' || tx.type === 'DEBIT') ? 'bg-emerald-100 dark:bg-emerald-900/20 text-emerald-600 dark:text-emerald-400' : 'bg-red-100 dark:bg-red-900/20 text-red-600 dark:text-red-400'}`}>
                                        {(tx.type === 'PAYMENT' || tx.type === 'DEBIT') ? <Plus size={20} /> : <Minus size={20} />}
                                    </div>
                                    <div>
                                        <p className={`font-bold text-slate-900 dark:text-white ${tx.reversedBy ? 'line-through opacity-60' : ''}`}>{tx.description || ((tx.type === 'PAYMENT' || tx.type === 'DEBIT') ? 'Payment Received' : 'Credit Given')}</p>
                                        {(tx.reversedBy || tx.reversalOf) && (
                                            <span className="text-xs font-semibold text-slate-500">{tx.reversedBy ? 'Undone' : 'Reversal'}</span>
                                        )}
                                        <p className="text-sm text-slate-500 dark:text-slate-400 flex items-center gap-1">
                                            <Calendar size={12} /> {new Date(tx.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}
                                        </p>
                                        {tx.invoiceId && <Link href={`/dashboard/invoices/${tx.invoiceId}`} className="text-xs font-semibold text-[#C4532B] hover:underline">View invoice</Link>}
                                        <EntryAttachments kind="customer" partyId={String(params.id)} entryId={tx.id} attachments={tx.attachments} onChange={fetchCustomer} />
                                    </div>
                                </div>
                                <div className="flex items-center gap-3">
                                    <span className={`text-lg font-bold ${(tx.type === 'PAYMENT' || tx.type === 'DEBIT') ? 'text-emerald-600 dark:text-emerald-400' : 'text-red-600 dark:text-red-400'} ${tx.reversedBy ? 'line-through opacity-60' : ''}`}>
                                        {(tx.type === 'PAYMENT' || tx.type === 'DEBIT') ? '+' : '-'}{formatMoney(Number(tx.amount), currency)}
                                    </span>
                                    {!tx.reversedBy && !tx.reversalOf && tx.source !== 'INVOICE' && (
                                        <button type="button" onClick={() => undoEntry(tx)} title="Undo this entry"
                                            className="rounded-lg px-2 py-1 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10">
                                            Undo
                                        </button>
                                    )}
                                </div>
                            </div>
                        ))
                    ) : (
                        <div className="p-12 text-center text-slate-500">
                            No transactions yet. Start by adding one!
                        </div>
                    )}
                </div>
            </div>

            {/* Transaction Modal */}
            {modal.isOpen && (
                <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
                    <div className="bg-white dark:bg-[#0f172a] rounded-3xl w-full max-w-md p-8 relative shadow-2xl border border-slate-200 dark:border-white/10">
                        <h2 className={`text-2xl font-bold mb-6 ${modal.type === 'PAYMENT' ? 'text-emerald-600' : 'text-red-600'}`}>
                            {modal.type === 'PAYMENT' ? 'Record Payment' : 'Give Credit'}
                        </h2>

                        <form onSubmit={handleTransaction} className="space-y-6">
                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Amount (₹)</label>
                                <input
                                    type="number"
                                    required
                                    value={amount}
                                    onChange={(e) => setAmount(e.target.value)}
                                    className="w-full text-3xl font-bold bg-transparent border-b-2 border-slate-200 dark:border-white/10 focus:border-blue-500 focus:outline-none py-2 text-slate-900 dark:text-white placeholder:text-slate-300"
                                    placeholder="0"
                                    autoFocus
                                />
                            </div>

                            <div>
                                <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-2">Description (Optional)</label>
                                <input
                                    type="text"
                                    value={description}
                                    onChange={(e) => setDescription(e.target.value)}
                                    className="w-full bg-slate-50 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl px-4 py-3 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/50"
                                    placeholder="e.g. Rice, Sugar, etc."
                                />
                            </div>

                            <div className="flex gap-4 pt-4">
                                <button
                                    type="button"
                                    onClick={() => setModal({ ...modal, isOpen: false })}
                                    className="flex-1 py-3.5 rounded-xl font-bold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-white/5 transition-colors"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    disabled={submitting}
                                    className={`flex-1 py-3.5 rounded-xl font-bold text-white shadow-lg transition-all ${modal.type === 'PAYMENT' ? 'bg-emerald-600 hover:bg-emerald-500 shadow-emerald-600/20' : 'bg-red-600 hover:bg-red-500 shadow-red-600/20'}`}
                                >
                                    {submitting ? 'Saving...' : 'Confirm'}
                                </button>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
}
