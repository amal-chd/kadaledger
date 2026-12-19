'use client';

import { useCallback, useEffect, useState } from 'react';
import { Landmark, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSheet, { fieldCls, labelCls, primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';
import { api } from '@/lib/client/api';
import { formatDay } from '@/lib/client/dates';
import { formatMoney } from '@/lib/client/reminder';

type Account = { id: string; accountName: string; bankName: string; accountNumberLast4?: string | null; statementBalance?: number; currency?: string; balanceAsOf?: string; createdAt?: string };

/** The bank accounts the business uses, with the balance last entered for each. */
export default function BankAccountsPage() {
    const [accounts, setAccounts] = useState<Account[] | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [error, setError] = useState<string | null>(null);
    const [open, setOpen] = useState(false);
    const [saving, setSaving] = useState(false);
    const [form, setForm] = useState({ accountName: '', bankName: '', accountNumberLast4: '', statementBalance: '' });

    const load = useCallback(async () => {
        try {
            const [list, profile] = await Promise.all([api<Account[]>('/api/banking/accounts'), api<any>('/api/vendor/profile').catch(() => null)]);
            setAccounts(list);
            if (profile?.currency) setCurrency(profile.currency);
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => { load(); }, [load]);

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        const bal = form.statementBalance.trim();
        if (bal && !/^-?\d+(\.\d{1,2})?$/.test(bal)) return toast.error('Enter the balance like 25000 or 25000.50');
        setSaving(true);
        try {
            await api('/api/banking/accounts', { method: 'POST', json: { ...form, statementBalance: bal || 0 } });
            toast.success('Bank account added');
            setOpen(false);
            setForm({ accountName: '', bankName: '', accountNumberLast4: '', statementBalance: '' });
            load();
        } catch (err: any) {
            toast.error(err.message);
        } finally {
            setSaving(false);
        }
    };

    if (error) return <div className="mx-auto max-w-3xl rounded-[20px] border border-red-200 bg-white p-8 text-center text-red-600 dark:bg-white/5">{error} <button onClick={load} className="font-semibold underline">Try again</button></div>;
    const total = (accounts ?? []).reduce((s, a) => s + Math.round(Number(a.statementBalance || 0) * 100), 0) / 100;

    return (
        <div className="mx-auto max-w-5xl space-y-5">
            <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
                <div>
                    <h1 className="font-display text-[28px] font-bold leading-tight tracking-tight text-ink dark:text-white">Bank accounts</h1>
                    <p className="mt-1 text-sm text-slate-500">Keep your business accounts and their balances in one place.</p>
                </div>
                <button onClick={() => setOpen(true)} className="inline-flex h-10 items-center gap-1.5 self-start rounded-xl bg-ink px-3.5 text-[13px] font-semibold text-white hover:bg-ink-soft dark:bg-white dark:text-ink sm:self-auto"><Plus className="h-4 w-4" strokeWidth={2.5} /> Add account</button>
            </header>

            {!accounts ? (
                <div className="flex justify-center p-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" /></div>
            ) : accounts.length ? (
                <>
                    <section className="relative overflow-hidden rounded-[24px] bg-ink p-6 text-white">
                        <div aria-hidden="true" className="absolute -right-16 -top-16 h-56 w-56 rounded-full bg-brand/30 blur-3xl" />
                        <p className="relative text-sm text-slate-300">Total in {accounts.length} account{accounts.length === 1 ? '' : 's'}</p>
                        <p className="relative mt-2 font-display text-4xl font-bold tracking-tight tabular-nums">{formatMoney(total, currency)}</p>
                        <p className="relative mt-1 text-sm text-slate-400">As last entered for each account</p>
                    </section>
                    <ul className="grid gap-3 md:grid-cols-2">
                        {accounts.map((a) => (
                            <li key={a.id} className="liquid-glass flex items-center justify-between gap-4 rounded-[20px] p-5">
                                <span className="flex min-w-0 items-center gap-3">
                                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-brand-soft text-brand-strong dark:bg-brand/15 dark:text-brand-wash"><Landmark className="h-5 w-5" /></span>
                                    <span className="min-w-0">
                                        <span className="block truncate font-semibold text-ink dark:text-white">{a.accountName}</span>
                                        <span className="block truncate text-xs text-slate-500">{a.bankName}{a.accountNumberLast4 ? ` · •••• ${a.accountNumberLast4}` : ''}</span>
                                    </span>
                                </span>
                                <span className="shrink-0 text-right">
                                    <span className="block font-display text-lg font-bold tabular-nums text-ink dark:text-white">{formatMoney(Number(a.statementBalance || 0), a.currency || currency)}</span>
                                    {(a.balanceAsOf || a.createdAt) && <span className="block text-xs text-slate-500">as of {formatDay(a.balanceAsOf || a.createdAt)}</span>}
                                </span>
                            </li>
                        ))}
                    </ul>
                </>
            ) : (
                <div className="rounded-[24px] border border-dashed border-slate-200 px-6 py-16 text-center dark:border-white/10">
                    <Landmark className="mx-auto h-10 w-10 text-slate-300" />
                    <p className="mt-3 font-semibold text-ink dark:text-white">No bank accounts yet</p>
                    <p className="mx-auto mt-1 max-w-sm text-sm text-slate-500">Add the accounts your shop uses so you can see your money alongside what customers owe and what you owe suppliers.</p>
                    <button onClick={() => setOpen(true)} className="mt-5 inline-flex h-10 items-center gap-1.5 rounded-xl bg-ink px-4 text-sm font-semibold text-white dark:bg-white dark:text-ink"><Plus className="h-4 w-4" /> Add account</button>
                </div>
            )}

            <GlassSheet open={open} onClose={() => setOpen(false)} title="Add bank account">
                <form onSubmit={save} className="space-y-4">
                    <div><label className={labelCls} htmlFor="a-name">Account name</label><input id="a-name" required maxLength={80} value={form.accountName} onChange={(e) => setForm({ ...form, accountName: e.target.value })} placeholder="e.g. Shop current account" className={fieldCls} /></div>
                    <div><label className={labelCls} htmlFor="a-bank">Bank</label><input id="a-bank" required maxLength={80} value={form.bankName} onChange={(e) => setForm({ ...form, bankName: e.target.value })} placeholder="e.g. SBI, Federal Bank" className={fieldCls} /></div>
                    <div className="grid grid-cols-2 gap-3">
                        <div><label className={labelCls} htmlFor="a-last4">Last 4 digits (optional)</label><input id="a-last4" inputMode="numeric" maxLength={4} value={form.accountNumberLast4} onChange={(e) => setForm({ ...form, accountNumberLast4: e.target.value.replace(/\D/g, '').slice(0, 4) })} placeholder="1234" className={fieldCls} /></div>
                        <div><label className={labelCls} htmlFor="a-bal">Current balance</label><input id="a-bal" inputMode="decimal" value={form.statementBalance} onChange={(e) => setForm({ ...form, statementBalance: e.target.value.replace(/[^\d.-]/g, '') })} placeholder="0.00" className={`${fieldCls} tabular-nums`} /></div>
                    </div>
                    <p className="text-xs text-slate-500">Only the last 4 digits are saved. Never enter your full account number, PIN or password.</p>
                    <div className="flex justify-end gap-2 pt-2"><button type="button" onClick={() => setOpen(false)} className={secondaryBtn}>Cancel</button><button disabled={saving} className={primaryBtn}>{saving ? 'Saving…' : 'Add account'}</button></div>
                </form>
            </GlassSheet>
        </div>
    );
}
