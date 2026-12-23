'use client';

import { legacyMoney, validPositiveAmount } from '@/lib/ledger/balances';

import { useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { Search } from 'lucide-react';
import GlassSheet, { fieldCls, labelCls } from '@/components/ui/glass-sheet';
import { Avatar, searchField } from '@/components/dashboard/ui';
import { api } from '@/lib/client/api';
import { newIdempotencyKey, postKhataEntry } from '@/lib/client/khata-entry';
import { formatMoney } from '@/lib/client/reminder';

export type EntryType = 'CREDIT' | 'PAYMENT';
export type EntryCustomer = { id: string; name?: string | null; phoneNumber?: string | null; balance?: number };

/** Records credit given or a payment received, choosing the customer first when none is given. */
export default function EntrySheet({ type: initialType, customer: initial, onClose, onSaved }: {
    type: EntryType; customer?: EntryCustomer; onClose: () => void; onSaved: () => void;
}) {
    const [type, setType] = useState(initialType);
    const [customer, setCustomer] = useState(initial);
    const [customers, setCustomers] = useState<EntryCustomer[] | null>(null);
    const [loadError, setLoadError] = useState(false);
    const [currency, setCurrency] = useState('');
    const [query, setQuery] = useState('');
    const [amount, setAmount] = useState('');
    const [note, setNote] = useState('');
    const [busy, setBusy] = useState(false);
    const amountRef = useRef<HTMLInputElement>(null);
    // One key per entry attempt: reused on retry, reset when the entry changes or succeeds.
    const key = useRef<string | null>(null);
    useEffect(() => { key.current = null; }, [amount, type, customer?.id, note]);
    useEffect(() => { if (customer) amountRef.current?.focus(); }, [customer]);

    useEffect(() => {
        api<{ currency?: string }>('/api/vendor/profile').then((p) => setCurrency(p.currency || 'INR')).catch(() => setLoadError(true));
        if (!initial) api<EntryCustomer[]>('/api/customers').then(setCustomers).catch(() => setLoadError(true));
    }, [initial]);

    const matches = useMemo(() => {
        const q = query.trim().toLowerCase();
        const digits = q.replace(/\D/g, '');
        return (customers ?? [])
            .filter((c) => !q || c.name?.toLowerCase().includes(q) || (digits && c.phoneNumber?.replace(/\D/g, '').includes(digits)))
            .sort((a, b) => (a.name || '').localeCompare(b.name || '', undefined, { sensitivity: 'base' }))
            .slice(0, 50);
    }, [customers, query]);

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy || !customer || !currency) return;
        if (!validPositiveAmount(amount, currency)) return toast.error(`Enter a positive amount in ${currency} with no commas.`);
        setBusy(true);
        key.current ??= newIdempotencyKey();
        try {
            const result = await postKhataEntry(
                { customerId: customer.id, amount, type, description: note || (type === 'CREDIT' ? 'Credit given' : 'Payment received') },
                { token: localStorage.getItem('token'), idempotencyKey: key.current },
            );
            if (result.ok) {
                toast.success(type === 'CREDIT' ? 'Credit recorded' : 'Payment recorded');
                onSaved();
            } else {
                if (!result.retryable) key.current = null;
                toast.error(result.error);
            }
        } finally {
            setBusy(false);
        }
    };

    const title = !customer ? 'Who is this for?' : type === 'CREDIT' ? 'Credit given' : 'Payment received';
    return (
        <GlassSheet open onClose={onClose} title={title}>
            {!customer ? (
                <div>
                    <label className="relative block">
                        <span className="sr-only">Search customers</span>
                        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Name or phone" className={`${searchField} !bg-slate-100 dark:!bg-white/10`} />
                    </label>
                    <ul className="mt-3 h-[min(50dvh,360px)] overflow-y-auto">
                        {loadError ? <li className="py-10 text-center text-sm text-red-600">Could not load your customers. Close this and try again.</li>
                            : !customers ? <li className="py-10 text-center text-sm text-slate-500">Loading…</li>
                                : matches.length ? matches.map((c) => (
                                    <li key={c.id}>
                                        <button type="button" onClick={() => setCustomer(c)} className="flex w-full items-center gap-3 rounded-2xl px-2 py-2 text-left hover:bg-slate-100 dark:hover:bg-white/5">
                                            <Avatar name={c.name} />
                                            <span className="min-w-0 flex-1">
                                                <span className="block truncate text-sm font-semibold text-ink dark:text-white">{c.name || 'Unnamed customer'}</span>
                                                <span className="block truncate text-xs text-slate-500">{c.phoneNumber || 'No phone number'}</span>
                                            </span>
                                        </button>
                                    </li>
                                )) : <li className="py-10 text-center text-sm text-slate-500">{customers.length ? 'No customers match.' : 'Add a customer first.'}</li>}
                    </ul>
                </div>
            ) : (
                <form onSubmit={save} className="space-y-4">
                    <div className="flex items-center gap-3">
                        <Avatar name={customer.name} />
                        <div className="min-w-0 flex-1">
                            <p className="truncate font-semibold text-ink dark:text-white">{customer.name || 'Customer'}</p>
                            {currency && customer.balance !== undefined && <p className="text-[13px] text-slate-500">{legacyMoney(customer.balance, currency).amount === 0n ? 'Settled' : `${customer.balance > 0 ? 'Owes you' : 'Advance of'} ${formatMoney(Math.abs(customer.balance), currency)}`}</p>}
                        </div>
                        {!initial && <button type="button" onClick={() => setCustomer(undefined)} className="rounded-xl px-3 text-sm font-semibold text-brand-strong hover:bg-brand-soft">Change</button>}
                    </div>
                    <div className="grid grid-cols-2 gap-1 rounded-2xl bg-slate-200/60 p-1 dark:bg-white/5" role="group" aria-label="Kind of entry">
                        {(['CREDIT', 'PAYMENT'] as const).map((t) => (
                            <button key={t} type="button" aria-pressed={type === t} onClick={() => setType(t)}
                                className={`rounded-xl text-sm font-semibold transition ${type === t ? (t === 'CREDIT' ? 'fill-credit' : 'fill-payment') : 'text-slate-600 dark:text-slate-300'}`}>{t === 'CREDIT' ? 'You gave' : 'You got'}</button>
                        ))}
                    </div>
                    <div>
                        <label className={labelCls} htmlFor="e-amount">{loadError ? 'Could not load shop details. Close and retry.' : currency ? `Amount (${currency})` : 'Loading currency…'}</label>
                        <input id="e-amount" ref={amountRef} required inputMode="decimal" autoComplete="off" value={amount} onChange={(e) => setAmount(e.target.value)} placeholder="0"
                            className={`${fieldCls} !h-16 font-display !text-3xl font-bold tabular-nums`} />
                    </div>
                    <div>
                        <label className={labelCls} htmlFor="e-note">Note (optional)</label>
                        <input id="e-note" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={type === 'CREDIT' ? 'Rice, sugar…' : 'UPI, cash…'} className={fieldCls} />
                    </div>
                    <button disabled={busy || !currency} className={`${type === 'CREDIT' ? 'fill-credit' : 'fill-payment'} h-12 w-full rounded-2xl text-[15px] font-semibold transition disabled:opacity-60`}>
                        {busy ? 'Saving…' : type === 'CREDIT' ? 'Save credit' : 'Save payment'}
                    </button>
                </form>
            )}
        </GlassSheet>
    );
}
