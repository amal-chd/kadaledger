'use client';

import { use, useEffect, useState } from 'react';
import Link from 'next/link';
import { formatDay } from '@/lib/client/dates';
import { formatMoney } from '@/lib/client/reminder';

type Data = { vendor: { businessName?: string; currency?: string }; balance: number; transactions: { id: string; type: string; amount: number; date: string }[] };

/** A customer's balance and recent entries, for the signed-in shop that owns them. */
export default function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const [state, setState] = useState<{ status: 'loading' | 'signin' | 'missing' | 'error' | 'ok'; data?: Data; message?: string }>({ status: 'loading' });

    useEffect(() => {
        const token = localStorage.getItem('token');
        if (!token) { setState({ status: 'signin' }); return; }
        fetch(`/api/public/customer/${encodeURIComponent(id)}`, { headers: { Authorization: `Bearer ${token}` } })
            .then(async (res) => {
                if (res.status === 401) return setState({ status: 'signin' });
                if (res.status === 404) return setState({ status: 'missing' });
                if (!res.ok) return setState({ status: 'error', message: (await res.json().catch(() => ({}))).error });
                setState({ status: 'ok', data: await res.json() });
            })
            .catch(() => setState({ status: 'error', message: 'No connection. Check your internet and try again.' }));
    }, [id]);

    const shell = (body: React.ReactNode) => (
        <main className="flex min-h-dvh items-start justify-center bg-[#f7f8fa] px-4 py-10 dark:bg-[#0b1220]">
            <div className="w-full max-w-md">{body}</div>
        </main>
    );
    if (state.status === 'loading') return shell(<div className="flex justify-center p-20"><span className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" /></div>);
    if (state.status === 'signin') return shell(<div className="liquid-glass rounded-[24px] p-8 text-center"><p className="font-semibold text-ink dark:text-white">Sign in to see this customer’s khata</p><Link href="/login" className="mt-4 inline-flex h-10 items-center rounded-xl bg-ink px-4 text-sm font-semibold text-white dark:bg-white dark:text-ink">Sign in</Link></div>);
    if (state.status !== 'ok' || !state.data) return shell(<div className="liquid-glass rounded-[24px] p-8 text-center text-sm text-slate-600 dark:text-slate-300">{state.status === 'missing' ? 'This customer isn’t in your khata. The link may be for another shop.' : state.message || 'Something went wrong. Please try again.'}</div>);

    const { vendor, balance, transactions } = state.data;
    const currency = vendor.currency || 'INR';
    const bal = Math.round(Number(balance) * 100);
    return shell(
        <>
            <p className="text-center text-sm text-slate-500">{vendor.businessName}</p>
            <div className="mt-3 rounded-[24px] bg-ink p-6 text-center text-white">
                <p className="text-sm text-slate-300">{bal > 0 ? 'Owes you' : bal < 0 ? 'Paid in advance' : 'All settled'}</p>
                <p className="mt-2 font-display text-5xl font-bold tracking-tight tabular-nums">{formatMoney(Math.abs(Number(balance)), currency)}</p>
            </div>
            <h2 className="mt-8 px-1 pb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Recent entries</h2>
            {transactions.length ? (
                <ul className="divide-y divide-slate-100 overflow-hidden rounded-[20px] border border-slate-200/80 bg-white dark:divide-white/5 dark:border-white/5 dark:bg-white/[0.03]">
                    {transactions.map((t) => {
                        const pay = t.type === 'PAYMENT' || t.type === 'DEBIT';
                        return (
                            <li key={t.id} className="flex items-center justify-between px-4 py-3">
                                <span><span className="block text-sm font-medium text-ink dark:text-white">{pay ? 'Payment received' : 'Credit given'}</span><span className="block text-xs text-slate-500">{formatDay(t.date)}</span></span>
                                <span className={`text-sm font-semibold tabular-nums ${pay ? 'text-emerald-600' : 'text-ink dark:text-white'}`}>{pay ? '−' : '+'}{formatMoney(Number(t.amount), currency)}</span>
                            </li>
                        );
                    })}
                </ul>
            ) : <p className="rounded-[20px] border border-dashed border-slate-200 p-6 text-center text-sm text-slate-500 dark:border-white/10">No entries yet.</p>}
            <Link href={`/dashboard/customers/${encodeURIComponent(id)}`} className="mt-6 flex h-11 items-center justify-center rounded-xl text-sm font-semibold text-brand-strong hover:bg-brand-soft">Open in dashboard</Link>
        </>,
    );
}
