'use client';

import { sumMoney } from '@/lib/ledger/balances';
import { Money } from '@/lib/accounting/money';

import { useCallback, useEffect, useState } from 'react';
import { Landmark, Plus } from 'lucide-react';
import toast from 'react-hot-toast';
import GlassSheet, { fieldCls, labelCls, primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';
import { BRAND_TILE, EmptyState, Hero, IconTile, LoadError, Row, Spinner, brandBtn, inkBtn, pageTitle } from '@/components/dashboard/ui';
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
            const [list, profile] = await Promise.all([api<Account[]>('/api/banking/accounts'), api<{ currency?: string }>('/api/vendor/profile')]);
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
        try {
            Money.parse(bal || '0', currency);
        } catch {
            return toast.error(`Enter a valid ${currency} balance with no commas.`);
        }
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

    const groups = new Map<string, number[]>();
    for (const account of accounts ?? []) {
        const code = account.currency || currency;
        if (!groups.has(code)) groups.set(code, []);
        groups.get(code)!.push(account.statementBalance ?? 0);
    }
    const total = [...groups].map(([code, amounts]) => formatMoney(sumMoney(amounts, code), code)).join(' · ');

    return (
        <div className="mx-auto max-w-[720px] space-y-4">
            <header className="flex items-center justify-between gap-3">
                <h1 className={pageTitle}>Bank accounts</h1>
                {!!accounts?.length && <button type="button" onClick={() => setOpen(true)} className={inkBtn}><Plus className="h-4 w-4" strokeWidth={2.5} aria-hidden="true" /> Account</button>}
            </header>

            {error ? <LoadError message={error} onRetry={load} /> : !accounts ? <Spinner /> : accounts.length ? (
                <>
                    <Hero label={`Total in ${accounts.length} account${accounts.length === 1 ? '' : 's'}`} value={total}><p className="text-sm text-white/75">As last entered for each account</p></Hero>
                    <ul className="panel rows">
                        {accounts.map((a) => (
                            <Row key={a.id} leading={<IconTile icon={Landmark} tone={BRAND_TILE} />} title={a.accountName} sub={`${a.bankName}${a.accountNumberLast4 ? ` · •••• ${a.accountNumberLast4}` : ''}`}
                                trailing={<span className="shrink-0 text-right">
                                    <span className="block text-[15px] font-bold tabular-nums text-ink dark:text-white">{formatMoney(Number(a.statementBalance || 0), a.currency || currency)}</span>
                                    {(a.balanceAsOf || a.createdAt) && <span className="block text-xs text-slate-500">as of {formatDay(a.balanceAsOf || a.createdAt)}</span>}
                                </span>} />
                        ))}
                    </ul>
                </>
            ) : (
                <div className="panel"><EmptyState icon={Landmark} title="No bank accounts yet" body="Add the accounts your shop uses to see your money alongside what customers owe and what you owe suppliers.">
                    <button type="button" onClick={() => setOpen(true)} className={brandBtn}><Plus className="h-4 w-4" aria-hidden="true" /> Add account</button>
                </EmptyState></div>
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
