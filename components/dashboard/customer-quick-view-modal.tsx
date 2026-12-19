'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { ArrowDownLeft, ArrowRight, ArrowUpRight, Loader2, MessageCircle, Phone, X } from 'lucide-react';
import toast from 'react-hot-toast';
import { useCustomerView } from '@/contexts/customer-view-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatDay } from '@/lib/client/dates';
import { newIdempotencyKey, postKhataEntry } from '@/lib/client/khata-entry';
import { buildReminder, formatMoney, whatsAppNumber } from '@/lib/client/reminder';

type Tx = { id: string; type: string; amount: number; description?: string; date: string; reversedBy?: string; reversalOf?: string };
type Customer = { id: string; name?: string; phoneNumber?: string | null; balance: number; dueDate?: string | null; transactions?: Tx[] };

/** Opens over any page when a customer is picked: balance, quick credit/payment entry, last entries. */
export default function CustomerQuickViewModal() {
    const { selectedCustomerId, closeCustomer } = useCustomerView();
    const { triggerRefresh } = useDataRefresh();
    const [customer, setCustomer] = useState<Customer | null>(null);
    const [profile, setProfile] = useState<{ businessName?: string; currency?: string; upiId?: string | null } | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [mode, setMode] = useState<'CREDIT' | 'PAYMENT' | null>(null);
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [submitting, setSubmitting] = useState(false);
    const amountRef = useRef<HTMLInputElement>(null);
    // One key per entry attempt: reused on retry, reset when the entry changes or succeeds.
    const entryKey = useRef<string | null>(null);
    useEffect(() => { entryKey.current = null; }, [amount, mode, customer?.id]);

    const load = async (id: string) => {
        setError(null);
        try {
            const [c, p] = await Promise.all([api<Customer>(`/api/customers/${encodeURIComponent(id)}`), profile ? Promise.resolve(profile) : api('/api/vendor/profile').catch(() => null)]);
            setCustomer(c);
            if (p) setProfile(p);
        } catch (e: any) {
            setError(e.message);
        }
    };

    useEffect(() => {
        setCustomer(null); setMode(null); setAmount(''); setNote('');
        if (!selectedCustomerId) return;
        load(selectedCustomerId);
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') closeCustomer(); };
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
    }, [selectedCustomerId]);

    useEffect(() => { if (mode) amountRef.current?.focus(); }, [mode]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!mode || !customer || submitting) return;
        const typed = amount.trim();
        if (!/^\d+(\.\d{1,2})?$/.test(typed) || Number(typed) <= 0) return toast.error('Enter an amount like 250 or 250.50');
        setSubmitting(true);
        entryKey.current ??= newIdempotencyKey();
        try {
            const result = await postKhataEntry(
                { customerId: customer.id, amount: typed, type: mode, description: note.trim() || (mode === 'CREDIT' ? 'Credit given' : 'Payment received') },
                { token: localStorage.getItem('token'), idempotencyKey: entryKey.current },
            );
            if (result.ok) {
                entryKey.current = null;
                toast.success(mode === 'CREDIT' ? 'Credit recorded' : 'Payment recorded');
                setAmount(''); setNote(''); setMode(null);
                await load(customer.id);
                triggerRefresh('transaction'); triggerRefresh('customer'); triggerRefresh('dashboard');
            } else {
                if (!result.retryable) entryKey.current = null;
                toast.error(result.error);
            }
        } finally {
            setSubmitting(false);
        }
    };

    if (!selectedCustomerId) return null;
    const currency = profile?.currency || 'INR';
    const money = (n: number) => formatMoney(n, currency);
    const bal = customer ? Math.round(customer.balance * 100) : 0;
    const phone = customer?.phoneNumber?.trim();
    const reminder = customer && phone && bal > 0
        ? `https://wa.me/${whatsAppNumber(phone)}?text=${encodeURIComponent(buildReminder({ business: profile?.businessName || 'our shop', customerName: customer.name || 'there', balance: customer.balance, currency, dueDate: customer.dueDate, upiId: profile?.upiId }))}`
        : null;

    return (
        <div className="fixed inset-0 z-[100] flex items-end justify-center sm:items-center sm:p-4" role="presentation">
            <div className="absolute inset-0 animate-backdrop-in bg-slate-900/30 backdrop-blur-[2px] dark:bg-black/50" onClick={closeCustomer} aria-hidden="true" />
            <div role="dialog" aria-modal="true" aria-label={customer?.name || 'Customer'} className="glass-sheet relative flex max-h-[92dvh] w-full animate-sheet-in flex-col overflow-hidden !rounded-b-none sm:max-w-xl sm:!rounded-[28px]">
                <div className="mx-auto mt-2 h-1.5 w-10 shrink-0 rounded-full bg-slate-300/80 sm:hidden dark:bg-white/20" aria-hidden="true" />
                <div className="flex items-start justify-between gap-3 px-5 pb-3 pt-4 sm:px-6 sm:pt-6">
                    {customer ? (
                        <div className="flex min-w-0 items-center gap-3">
                            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-brand-soft text-lg font-bold text-brand-strong dark:bg-brand/15 dark:text-brand-wash">{(customer.name || '?').trim().charAt(0).toUpperCase()}</span>
                            <div className="min-w-0">
                                <h2 className="truncate font-display text-xl font-bold text-ink dark:text-white">{customer.name || 'Customer'}</h2>
                                <p className="truncate text-sm text-slate-500">{phone || 'No phone number'}</p>
                            </div>
                        </div>
                    ) : error ? <p className="text-sm text-red-600">{error}</p> : <div className="flex items-center gap-3"><span className="h-12 w-12 animate-pulse rounded-full bg-slate-200 dark:bg-white/10" /><span className="h-5 w-32 animate-pulse rounded bg-slate-200 dark:bg-white/10" /></div>}
                    <button onClick={closeCustomer} aria-label="Close" className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"><X className="h-4 w-4" /></button>
                </div>

                <div className="flex-1 overflow-y-auto px-5 pb-5 sm:px-6">
                    {error && !customer ? (
                        <button onClick={() => load(selectedCustomerId)} className="w-full rounded-2xl border border-red-200 p-4 text-sm font-semibold text-red-600">Try again</button>
                    ) : !customer ? (
                        <div className="flex justify-center py-16"><Loader2 className="h-7 w-7 animate-spin text-slate-400" /></div>
                    ) : (
                        <div className="space-y-5">
                            <div className="rounded-[22px] bg-ink p-5 text-white">
                                <p className="text-sm text-slate-300">{bal > 0 ? 'Owes you' : bal < 0 ? 'Paid you in advance' : 'All settled'}</p>
                                <p className="mt-1 font-display text-4xl font-bold tracking-tight tabular-nums">{money(Math.abs(customer.balance))}</p>
                                {bal > 0 && customer.dueDate && <p className={`mt-1 text-sm ${customer.dueDate < new Date().toLocaleDateString('en-CA') ? 'text-red-300' : 'text-slate-400'}`}>Due {formatDay(customer.dueDate)}</p>}
                                {(phone || reminder) && (
                                    <div className="mt-4 flex flex-wrap gap-2">
                                        {phone && <a href={`tel:${phone}`} className="inline-flex h-9 items-center gap-1.5 rounded-full bg-white/10 px-3 text-sm font-semibold hover:bg-white/20"><Phone className="h-4 w-4" /> Call</a>}
                                        {reminder && <a href={reminder} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-full bg-emerald-500 px-3 text-sm font-semibold text-white hover:bg-emerald-400"><MessageCircle className="h-4 w-4" /> Send reminder</a>}
                                    </div>
                                )}
                            </div>

                            <div className="grid grid-cols-2 gap-2">
                                <button onClick={() => setMode(mode === 'CREDIT' ? null : 'CREDIT')} aria-pressed={mode === 'CREDIT'}
                                    className={`flex h-12 items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition ${mode === 'CREDIT' ? 'bg-ink text-white dark:bg-white dark:text-ink' : 'bg-slate-900/5 text-ink hover:bg-slate-900/10 dark:bg-white/10 dark:text-white dark:hover:bg-white/15'}`}>
                                    <ArrowUpRight className="h-4 w-4" /> Gave credit
                                </button>
                                <button onClick={() => setMode(mode === 'PAYMENT' ? null : 'PAYMENT')} aria-pressed={mode === 'PAYMENT'}
                                    className={`flex h-12 items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition ${mode === 'PAYMENT' ? 'bg-emerald-600 text-white' : 'bg-emerald-500/10 text-emerald-700 hover:bg-emerald-500/15 dark:text-emerald-400'}`}>
                                    <ArrowDownLeft className="h-4 w-4" /> Got payment
                                </button>
                            </div>

                            {mode && (
                                <form onSubmit={submit} className="animate-sheet-in space-y-2 rounded-2xl border border-slate-200/70 bg-white/70 p-3 dark:border-white/10 dark:bg-white/5">
                                    <div className="flex gap-2">
                                        <label className="sr-only" htmlFor="qv-amount">Amount</label>
                                        <input id="qv-amount" ref={amountRef} inputMode="decimal" autoComplete="off" required value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ''))} placeholder="Amount"
                                            className="h-11 w-36 shrink-0 rounded-xl border border-slate-200 bg-white px-3 text-base font-semibold tabular-nums text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                                        <label className="sr-only" htmlFor="qv-note">Note</label>
                                        <input id="qv-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={mode === 'CREDIT' ? 'What for? (optional)' : 'UPI, cash… (optional)'}
                                            className="h-11 min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-ink outline-none focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                                    </div>
                                    <button disabled={submitting} className={`flex h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold text-white disabled:opacity-60 ${mode === 'CREDIT' ? 'bg-ink dark:bg-white dark:text-ink' : 'bg-emerald-600'}`}>
                                        {submitting ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                                        {mode === 'CREDIT' ? 'Save credit' : 'Save payment'}{amount && /^\d+(\.\d{1,2})?$/.test(amount) ? ` of ${money(Number(amount))}` : ''}
                                    </button>
                                </form>
                            )}

                            <div>
                                <h3 className="pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent entries</h3>
                                {customer.transactions?.length ? (
                                    <ul className="divide-y divide-slate-200/60 dark:divide-white/5">
                                        {customer.transactions.slice(0, 6).map((tx) => {
                                            const pay = tx.type === 'PAYMENT' || tx.type === 'DEBIT';
                                            return (
                                                <li key={tx.id} className="flex items-center justify-between gap-3 py-2.5">
                                                    <span className="min-w-0">
                                                        <span className={`block truncate text-sm font-medium text-ink dark:text-white ${tx.reversedBy ? 'line-through opacity-60' : ''}`}>{tx.description || (pay ? 'Payment received' : 'Credit given')}</span>
                                                        <span className="block text-xs text-slate-500">{formatDay(tx.date)}{tx.reversedBy ? ' · Undone' : tx.reversalOf ? ' · Correction' : ''}</span>
                                                    </span>
                                                    <span className={`shrink-0 text-sm font-semibold tabular-nums ${tx.reversedBy ? 'text-slate-400' : pay ? 'text-emerald-600' : 'text-ink dark:text-white'}`}>{pay ? '−' : '+'}{money(Number(tx.amount))}</span>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                ) : <p className="py-4 text-center text-sm text-slate-500">No entries yet.</p>}
                            </div>
                        </div>
                    )}
                </div>

                {customer && (
                    <div className="border-t border-slate-200/60 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] dark:border-white/5 sm:px-6">
                        <Link href={`/dashboard/customers/${customer.id}`} onClick={closeCustomer} className="flex h-10 items-center justify-center gap-1.5 rounded-xl text-sm font-semibold text-brand-strong hover:bg-brand-soft dark:text-brand-wash dark:hover:bg-brand/15">
                            Full khata, statement and settings <ArrowRight className="h-4 w-4" />
                        </Link>
                    </div>
                )}
            </div>
        </div>
    );
}
