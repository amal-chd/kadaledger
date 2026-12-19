'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import toast, { Toaster } from 'react-hot-toast';
import { ArrowLeft, Ban, MessageCircle, Printer } from 'lucide-react';
import { api } from '@/lib/client/api';
import { formatMoney, whatsAppNumber } from '@/lib/client/reminder';
import { GST_STATES } from '@/lib/gst/gst';

/** An issued invoice, laid out as a printable GST tax invoice; cancel and share from here. */
export default function InvoiceDetailPage() {
    const { id } = useParams<{ id: string }>();
    const [inv, setInv] = useState<any>(null);
    const [error, setError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState(false);
    const [reason, setReason] = useState('');

    const load = useCallback(() => api(`/api/invoices/${encodeURIComponent(id)}`).then(setInv).catch((e) => setError(e.message)), [id]);
    useEffect(() => { load(); }, [load]);

    if (error) return <div className="p-8 text-center text-red-600">{error}</div>;
    if (!inv) return <div className="flex justify-center p-16"><div className="h-8 w-8 animate-spin rounded-full border-b-2 border-slate-500" aria-label="Loading" /></div>;

    const m = (n: number) => formatMoney(Number(n || 0), inv.currency);
    const gst = inv.gst;
    const cancelled = inv.status === 'CANCELLED';
    const title = inv.documentType === 'TAX_INVOICE' ? 'Tax Invoice' : 'Invoice';
    const rateRows = Object.values((inv.lines as any[]).reduce((acc: Record<string, any>, l) => {
        const k = String(l.taxRatePercentage);
        acc[k] ??= { rate: l.taxRatePercentage, taxable: 0, cgst: 0, sgst: 0, igst: 0 };
        acc[k].taxable += l.subtotal; acc[k].cgst += l.cgst; acc[k].sgst += l.sgst; acc[k].igst += l.igst;
        return acc;
    }, {})) as any[];

    const share = () => {
        const phone = whatsAppNumber(inv.buyer?.phone ?? '', 'IN');
        const text = `${title} ${inv.invoiceNumber} from ${inv.seller?.name ?? ''}\nDate: ${invDate(inv.issueDate)}\nAmount: ${m(inv.totalAmount)}${inv.dueDate && inv.dueDate !== inv.issueDate ? `\nDue by: ${invDate(inv.dueDate)}` : ''}`;
        window.open(`https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}`, '_blank', 'noopener');
    };
    const cancel = async (e: React.FormEvent) => {
        e.preventDefault();
        try {
            await api(`/api/invoices/${encodeURIComponent(id)}/cancel`, { method: 'POST', json: { reason } });
            toast.success('Invoice cancelled — balance and stock restored');
            setCancelling(false);
            load();
        } catch (err: any) {
            toast.error(err.message);
        }
    };

    return (
        <div className="mx-auto max-w-4xl space-y-6 pb-16">
            <Toaster position="bottom-right" />
            <style>{`@media print { body * { visibility: hidden !important; } #invoice-print, #invoice-print * { visibility: visible !important; } #invoice-print { position: absolute; inset: 0; margin: 0; padding: 24px; border: 0; box-shadow: none; } @page { size: A4; margin: 12mm; } }`}</style>
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                    <Link href="/dashboard/invoices" aria-label="Back to invoices" className="rounded-full p-2 hover:bg-slate-100 dark:hover:bg-white/5"><ArrowLeft className="text-slate-500" /></Link>
                    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">{inv.invoiceNumber}</h1>
                    {cancelled && <span className="rounded-full bg-red-50 px-3 py-1 text-xs font-bold text-red-700 dark:bg-red-500/10 dark:text-red-400">Cancelled</span>}
                </div>
                <div className="flex gap-2">
                    <button onClick={() => window.print()} className="flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-white/20 dark:text-white"><Printer size={16} /> Print / PDF</button>
                    {!cancelled && <button onClick={share} className="flex items-center gap-2 rounded-xl border border-slate-300 px-4 py-2 text-sm font-semibold dark:border-white/20 dark:text-white"><MessageCircle size={16} /> WhatsApp</button>}
                    {!cancelled && <button onClick={() => setCancelling(true)} className="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-semibold text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10"><Ban size={16} /> Cancel</button>}
                </div>
            </div>
            {cancelled && <p className="text-sm text-slate-500">Cancelled {inv.cancelledAt ? new Date(inv.cancelledAt).toLocaleString() : ''} — {inv.cancelReason}. The number stays used; the customer&apos;s balance and stock were restored.</p>}

            {cancelling && (
                <form onSubmit={cancel} className="space-y-3 rounded-2xl border border-red-200 p-5 dark:border-red-500/20" aria-label="Cancel invoice">
                    <p className="text-sm text-slate-700 dark:text-slate-300">Cancelling removes this invoice&apos;s amount from the customer&apos;s balance and returns stock. It can&apos;t be undone. Under GST, cancel only before you file GSTR-1 for {inv.issueDate.slice(0, 7)}; after filing, a credit note is required.</p>
                    <input autoFocus required maxLength={200} placeholder="Reason (e.g. goods returned, wrong customer)" value={reason} onChange={(e) => setReason(e.target.value)}
                        className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                    <div className="flex justify-end gap-2">
                        <button type="button" onClick={() => setCancelling(false)} className="px-3 py-2 text-slate-500">Keep invoice</button>
                        <button className="rounded-xl bg-red-600 px-4 py-2 font-semibold text-white">Cancel invoice</button>
                    </div>
                </form>
            )}

            <article id="invoice-print" className="relative rounded-2xl border border-slate-200 bg-white p-8 text-sm text-slate-900 shadow-sm">
                {cancelled && <div className="pointer-events-none absolute inset-0 flex items-center justify-center text-7xl font-black uppercase tracking-widest text-red-500/15 -rotate-12">Cancelled</div>}
                <header className="flex flex-wrap justify-between gap-6 border-b border-slate-200 pb-4">
                    <div>
                        <p className="text-xl font-bold">{inv.seller?.name}</p>
                        {inv.seller?.address && <p className="whitespace-pre-line text-slate-600">{inv.seller.address}</p>}
                        {inv.seller?.phone && <p className="text-slate-600">Phone: {inv.seller.phone}</p>}
                        {inv.seller?.gstin && <p className="font-semibold">GSTIN: {inv.seller.gstin}</p>}
                        {inv.seller?.stateCode && <p className="text-slate-600">State: {GST_STATES[inv.seller.stateCode]} ({inv.seller.stateCode})</p>}
                    </div>
                    <div className="text-right">
                        <p className="text-2xl font-bold uppercase tracking-wide text-[#B4471F]">{title}</p>
                        <p>No. <b>{inv.invoiceNumber}</b></p>
                        <p>Date: {invDate(inv.issueDate)}</p>
                        {inv.dueDate && inv.dueDate !== inv.issueDate ? <p>Due: {invDate(inv.dueDate)}</p> : null}
                    </div>
                </header>
                <section className="grid gap-4 border-b border-slate-200 py-4 sm:grid-cols-2">
                    <div>
                        <p className="text-xs font-semibold uppercase text-slate-500">Bill to</p>
                        <p className="font-semibold">{inv.buyer?.name ?? inv.customerName}</p>
                        {inv.buyer?.address && <p className="whitespace-pre-line text-slate-600">{inv.buyer.address}</p>}
                        {inv.buyer?.phone && <p className="text-slate-600">{inv.buyer.phone}</p>}
                        {inv.buyer?.gstin && <p className="font-semibold">GSTIN: {inv.buyer.gstin}</p>}
                    </div>
                    {gst && (
                        <div className="sm:text-right">
                            <p>Place of supply: <b>{gst.placeOfSupplyName} ({gst.placeOfSupply})</b></p>
                            <p>Reverse charge: No</p>
                            {gst.taxInclusive && <p className="text-slate-600">Prices include GST</p>}
                        </div>
                    )}
                </section>
                <table className="mt-4 w-full">
                    <thead className="border-b border-slate-300 text-left text-xs uppercase text-slate-500">
                        <tr>
                            <th className="py-2">#</th><th className="py-2">Item</th>{gst && <th className="py-2">HSN</th>}<th className="py-2 text-right">Qty</th><th className="py-2 text-right">Rate</th>
                            <th className="py-2 text-right">Disc.</th><th className="py-2 text-right">Taxable</th><th className="py-2 text-right">{gst ? (gst.interState ? 'IGST' : 'CGST + SGST') : 'Tax'}</th><th className="py-2 text-right">Amount</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                        {(inv.lines as any[]).map((l, i) => (
                            <tr key={l.id ?? i}>
                                <td className="py-2 align-top">{i + 1}</td>
                                <td className="py-2 align-top">{l.description}</td>
                                {gst && <td className="py-2 align-top">{l.hsn || '—'}</td>}
                                <td className="py-2 text-right align-top">{l.quantity} {l.unit ?? ''}</td>
                                <td className="py-2 text-right align-top">{m(l.unitPrice)}</td>
                                <td className="py-2 text-right align-top">{l.discount ? m(l.discount) : '—'}</td>
                                <td className="py-2 text-right align-top">{m(l.subtotal)}</td>
                                <td className="py-2 text-right align-top">
                                    {gst ? (gst.interState ? <>{m(l.igst)}<span className="block text-xs text-slate-500">@{l.taxRatePercentage}%</span></> : <>{m(l.cgst)} + {m(l.sgst)}<span className="block text-xs text-slate-500">@{l.taxRatePercentage / 2}% + {l.taxRatePercentage / 2}%</span></>) : <>{m(l.taxAmount)}<span className="block text-xs text-slate-500">@{l.taxRatePercentage}%</span></>}
                                </td>
                                <td className="py-2 text-right align-top font-semibold">{m(l.lineTotal)}</td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <div className="mt-6 grid gap-6 border-t border-slate-200 pt-4 sm:grid-cols-2">
                    <div>
                        {gst && rateRows.length > 0 && (
                            <table className="w-full text-xs">
                                <thead className="text-left text-slate-500"><tr><th>GST rate</th><th className="text-right">Taxable</th>{gst.interState ? <th className="text-right">IGST</th> : <><th className="text-right">CGST</th><th className="text-right">SGST</th></>}</tr></thead>
                                <tbody>
                                    {rateRows.map((r) => (
                                        <tr key={r.rate}><td>{r.rate}%</td><td className="text-right">{m(r.taxable)}</td>{gst.interState ? <td className="text-right">{m(r.igst)}</td> : <><td className="text-right">{m(r.cgst)}</td><td className="text-right">{m(r.sgst)}</td></>}</tr>
                                    ))}
                                </tbody>
                            </table>
                        )}
                        {inv.amountInWords && <p className="mt-4 text-xs"><span className="text-slate-500">Amount in words:</span> <b>{inv.amountInWords}</b></p>}
                        {inv.notes && <p className="mt-4 whitespace-pre-line text-xs text-slate-600">{inv.notes}</p>}
                    </div>
                    <dl className="space-y-1">
                        <div className="flex justify-between"><dt>Taxable value</dt><dd>{m(inv.taxableAmount ?? inv.subtotalAmount - inv.discountAmount)}</dd></div>
                        {gst ? (gst.interState ? <div className="flex justify-between"><dt>IGST</dt><dd>{m(inv.igstAmount)}</dd></div> : <>
                            <div className="flex justify-between"><dt>CGST</dt><dd>{m(inv.cgstAmount)}</dd></div>
                            <div className="flex justify-between"><dt>SGST</dt><dd>{m(inv.sgstAmount)}</dd></div>
                        </>) : <div className="flex justify-between"><dt>Tax</dt><dd>{m(inv.taxAmount)}</dd></div>}
                        {!!inv.roundOff && <div className="flex justify-between"><dt>Round off</dt><dd>{inv.roundOff > 0 ? '+' : '−'}{m(Math.abs(inv.roundOff))}</dd></div>}
                        <div className="flex justify-between border-t border-slate-300 pt-2 text-lg font-bold"><dt>Total</dt><dd>{m(inv.totalAmount)}</dd></div>
                    </dl>
                </div>
                <footer className="mt-10 flex justify-between text-xs text-slate-500">
                    <span>This is a computer-generated invoice.</span>
                    <span>For {inv.seller?.name}<br /><br />Authorised signatory</span>
                </footer>
            </article>
        </div>
    );
}

/** Invoice dates as printed: 05 Dec 2026. */
function invDate(d?: string | null) {
    if (!d) return '';
    const x = new Date(`${d.slice(0, 10)}T00:00:00`);
    return Number.isNaN(x.getTime()) ? d : x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' });
}
