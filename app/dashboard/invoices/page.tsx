'use client';
import { formatDay } from '@/lib/client/dates';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { FileText, Plus, Search } from 'lucide-react';
import { api } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';

type Invoice = {
    id: string; invoiceNumber: string; customerName?: string | null; buyer?: { name?: string | null; gstin?: string | null };
    issueDate: string; dueDate: string; totalAmount: number; taxAmount: number; currency: string; status: string; documentType?: string;
};

/** All invoices (newest first), with search and status filter. Totals come from the server, never recomputed here. */
export default function InvoicesPage() {
    const [invoices, setInvoices] = useState<Invoice[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [q, setQ] = useState('');
    const [status, setStatus] = useState<'ALL' | 'ACTIVE' | 'CANCELLED'>('ALL');

    const load = () => api<Invoice[]>('/api/invoices').then((d) => { setInvoices(d); setError(null); }).catch((e) => setError(e.message));
    useEffect(() => { load(); }, []);

    const shown = useMemo(() => (invoices ?? []).filter((i) => {
        if (status === 'ACTIVE' && i.status === 'CANCELLED') return false;
        if (status === 'CANCELLED' && i.status !== 'CANCELLED') return false;
        const s = q.trim().toLowerCase();
        return !s || i.invoiceNumber?.toLowerCase().includes(s) || (i.buyer?.name ?? i.customerName ?? '').toLowerCase().includes(s) || (i.buyer?.gstin ?? '').toLowerCase().includes(s);
    }), [invoices, q, status]);

    return (
        <div className="mx-auto max-w-6xl space-y-6 pb-16">
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Invoices</h1>
                    <p className="mt-1 text-sm text-slate-500">GST tax invoices with CGST/SGST or IGST, numbered in sequence each financial year. Issuing one adds it to the customer&apos;s khata and reduces stock.</p>
                </div>
                <Link href="/dashboard/invoices/new" className="flex items-center gap-2 rounded-xl bg-[#C4532B] px-5 py-2.5 font-bold text-white hover:bg-[#B4471F]"><Plus size={18} /> New invoice</Link>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[220px] flex-1">
                    <Search size={16} className="absolute left-3 top-3 text-slate-400" />
                    <input aria-label="Search invoices" placeholder="Search number, customer or GSTIN" value={q} onChange={(e) => setQ(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white py-2.5 pl-9 pr-3 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                </div>
                {(['ALL', 'ACTIVE', 'CANCELLED'] as const).map((s) => (
                    <button key={s} onClick={() => setStatus(s)} className={`rounded-full px-4 py-2 text-sm font-semibold ${status === s ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}>
                        {s === 'ALL' ? 'All' : s === 'ACTIVE' ? 'Issued' : 'Cancelled'}
                    </button>
                ))}
            </div>

            {error ? (
                <div className="rounded-2xl border border-red-200 p-6 text-center text-red-600">{error} <button className="underline" onClick={load}>Try again</button></div>
            ) : !invoices ? (
                <div className="flex justify-center p-16"><div className="h-8 w-8 animate-spin rounded-full border-b-2 border-slate-500" aria-label="Loading" /></div>
            ) : shown.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center dark:border-white/10">
                    <FileText className="mx-auto mb-3 text-slate-400" size={36} />
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{invoices.length ? 'No invoices match' : 'No invoices yet'}</p>
                </div>
            ) : (
                <div className="overflow-x-auto rounded-3xl border border-slate-200 dark:border-white/5">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-white/5">
                            <tr><th className="p-4">Number</th><th className="p-4">Customer</th><th className="p-4">Date</th><th className="p-4 text-right">Tax</th><th className="p-4 text-right">Total</th><th className="p-4">Status</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                            {shown.map((i) => (
                                <tr key={i.id} className="hover:bg-slate-50 dark:hover:bg-white/5">
                                    <td className="p-4"><Link href={`/dashboard/invoices/${i.id}`} className="font-semibold text-slate-900 hover:underline dark:text-white">{i.invoiceNumber}</Link></td>
                                    <td className="p-4 text-slate-700 dark:text-slate-300">{i.buyer?.name ?? i.customerName ?? '—'}{i.buyer?.gstin && <span className="block text-xs text-slate-500">{i.buyer.gstin}</span>}</td>
                                    <td className="p-4 text-slate-600 dark:text-slate-400">{formatDay(i.issueDate)}</td>
                                    <td className="p-4 text-right text-slate-600 dark:text-slate-400">{formatMoney(i.taxAmount, i.currency)}</td>
                                    <td className={`p-4 text-right font-semibold ${i.status === 'CANCELLED' ? 'text-slate-400 line-through' : 'text-slate-900 dark:text-white'}`}>{formatMoney(i.totalAmount, i.currency)}</td>
                                    <td className="p-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${i.status === 'CANCELLED' ? 'bg-slate-100 text-slate-500 dark:bg-white/10' : 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400'}`}>{i.status === 'CANCELLED' ? 'Cancelled' : 'Issued'}</span></td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}
        </div>
    );
}
