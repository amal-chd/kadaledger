'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast, { Toaster } from 'react-hot-toast';
import { ArrowLeft, Plus, Trash2 } from 'lucide-react';
import { api, ApiError } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { newIdempotencyKey } from '@/lib/client/khata-entry';
import { GST_RATES, GST_STATES, computeGst, parseGstin } from '@/lib/gst/gst';
import { calculateInvoice } from '@/lib/accounting/invoicing-engine';
import { currencyDecimals, minorToDecimalString, parseDecimalToMinor } from '@/lib/accounting/money';

type Item = { id: string; name: string; hsn?: string | null; unit: string; gstRate: number; salePrice: number | null; stock: number; trackStock: boolean };
type Customer = { id: string; name?: string | null; phoneNumber?: string | null; gstin?: string | null; stateCode?: string | null };
type Line = { key: string; itemId: string; description: string; hsn: string; quantity: string; unitPrice: string; discount: string; gstRate: string };

const input = 'w-full rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-sm text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white';
const today = () => new Date().toLocaleDateString('en-CA');
const emptyLine = (): Line => ({ key: Math.random().toString(36).slice(2), itemId: '', description: '', hsn: '', quantity: '1', unitPrice: '', discount: '', gstRate: '18' });

/** Parse a typed decimal to minor units, or null when it isn't a valid amount yet. */
function minor(v: string, decimals: number): bigint | null {
    if (!v.trim()) return 0n;
    try { return parseDecimalToMinor(v.trim(), decimals, 'reject'); } catch { return null; }
}

/**
 * New invoice. The preview uses the same tax engine as the server
 * (lib/gst/gst.ts), so what you see is what gets issued — the server
 * recomputes and is the authority.
 */
export default function NewInvoicePage() {
    const router = useRouter();
    const [profile, setProfile] = useState<any>(null);
    const [customers, setCustomers] = useState<Customer[]>([]);
    const [items, setItems] = useState<Item[]>([]);
    const [customerId, setCustomerId] = useState('');
    const [buyerGstin, setBuyerGstin] = useState('');
    const [placeOfSupply, setPlaceOfSupply] = useState('');
    const [issueDate, setIssueDate] = useState(today());
    const [dueDate, setDueDate] = useState(today());
    const [taxInclusive, setTaxInclusive] = useState(false);
    const [roundOff, setRoundOff] = useState(true);
    const [notes, setNotes] = useState('');
    const [lines, setLines] = useState<Line[]>([emptyLine()]);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<{ message: string; field?: string } | null>(null);
    const key = useRef<string | null>(null);

    useEffect(() => {
        api('/api/vendor/profile').then((p) => { setProfile(p); setRoundOff(p.invoiceRoundOff !== false); }).catch((e) => setError({ message: e.message }));
        api<Customer[]>('/api/customers').then(setCustomers).catch(() => undefined);
        api<Item[]>('/api/items').then(setItems).catch(() => undefined);
    }, []);
    // Any change to the invoice makes it a new action → new idempotency key.
    useEffect(() => { key.current = null; }, [customerId, buyerGstin, placeOfSupply, issueDate, dueDate, taxInclusive, roundOff, notes, lines]);

    const currency = String(profile?.currency || 'INR');
    const decimals = currencyDecimals(currency);
    const gstMode = currency === 'INR' && !!profile?.gstin;
    const sellerState = profile?.stateCode || (profile?.gstin ? String(profile.gstin).slice(0, 2) : '');

    const pickCustomer = (id: string) => {
        setCustomerId(id);
        const c = customers.find((x) => x.id === id);
        setBuyerGstin(c?.gstin ?? '');
        setPlaceOfSupply(c?.gstin ? c.gstin.slice(0, 2) : c?.stateCode ?? '');
    };
    const setLine = (k: string, patch: Partial<Line>) => setLines((ls) => ls.map((l) => (l.key === k ? { ...l, ...patch } : l)));
    const pickItem = (k: string, itemId: string) => {
        const it = items.find((i) => i.id === itemId);
        setLine(k, it
            ? { itemId, description: it.name, hsn: it.hsn ?? '', unitPrice: it.salePrice == null ? '' : String(it.salePrice), gstRate: String(it.gstRate) }
            : { itemId: '' });
    };

    let gstinState: string | null = null;
    let gstinError: string | null = null;
    try { gstinState = parseGstin(buyerGstin)?.stateCode ?? null; } catch (e: any) { gstinError = buyerGstin.length >= 15 ? e.message : null; }
    const pos = placeOfSupply || gstinState || sellerState;

    const preview = useMemo(() => {
        const parsed = lines.map((l) => ({
            q: minor(l.quantity, 3), p: minor(l.unitPrice, decimals), d: minor(l.discount, decimals), r: Math.round(Number(l.gstRate || 0) * 100),
        }));
        if (parsed.some((x) => x.q === null || x.p === null || x.d === null || x.q === 0n)) return null;
        try {
            if (gstMode) {
                const r = computeGst({ lines: parsed.map((x) => ({ qtyMilli: x.q!, unitPriceMinor: x.p!, discountMinor: x.d!, rateBp: x.r })), sellerState, placeOfSupply: pos, taxInclusive, roundOff, decimals });
                return { taxable: r.taxableMinor, cgst: r.cgstMinor, sgst: r.sgstMinor, igst: r.igstMinor, tax: r.taxMinor, roundOff: r.roundOffMinor, total: r.totalMinor, interState: r.interState };
            }
            const c = calculateInvoice({ businessId: '', customerId: '', invoiceNumber: '', issueDate: '', dueDate: '', currency, lines: parsed.map((x, i) => ({ description: lines[i].description, quantity: Number(x.q) / 1000, unitPrice: x.p!, discount: x.d!, taxRatePercentage: x.r / 100 })) });
            return { taxable: c.subtotalAmount - c.discountAmount, cgst: 0n, sgst: 0n, igst: 0n, tax: c.taxAmount, roundOff: 0n, total: c.totalAmount, interState: false };
        } catch {
            return null;
        }
    }, [lines, decimals, gstMode, sellerState, pos, taxInclusive, roundOff, currency]);
    const show = (m: bigint) => formatMoney(Number(minorToDecimalString(m, decimals)), currency);

    const stockWarnings = lines.flatMap((l) => {
        const it = items.find((i) => i.id === l.itemId);
        const q = Number(l.quantity);
        return it?.trackStock && q > it.stock ? [`Only ${it.stock} ${it.unit} of ${it.name} in stock`] : [];
    });

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!customerId) return setError({ message: 'Choose a customer', field: 'customerId' });
        if (!preview) return setError({ message: 'Check the quantities and prices — use numbers like 2 or 120.50' });
        setBusy(true);
        setError(null);
        key.current ??= newIdempotencyKey();
        try {
            const inv = await api('/api/invoices', {
                method: 'POST', idempotencyKey: key.current,
                json: {
                    customerId, issueDate, dueDate, notes: notes.trim() || undefined, taxInclusive, roundOff,
                    ...(gstMode ? { buyerGstin: buyerGstin.trim() || null, placeOfSupply: pos } : {}),
                    lines: lines.map((l) => ({
                        itemId: l.itemId || undefined, description: l.description || undefined, hsn: l.hsn || undefined,
                        quantity: l.quantity, unitPrice: l.unitPrice || '0', discount: l.discount || '0',
                        ...(gstMode ? { gstRate: l.gstRate } : { taxRatePercentage: l.gstRate }),
                    })),
                },
            });
            toast.success(`Invoice ${inv.invoiceNumber} issued`);
            router.push(`/dashboard/invoices/${inv.id}`);
        } catch (err) {
            const ae = err as ApiError;
            if (ae.status && ae.status < 500) key.current = null;
            setError({ message: ae.message, field: ae.field });
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={submit} className="mx-auto max-w-6xl space-y-6 pb-16">
            <Toaster position="bottom-right" />
            <div className="flex items-center gap-3">
                <Link href="/dashboard/invoices" aria-label="Back to invoices" className="rounded-full p-2 hover:bg-slate-100 dark:hover:bg-white/5"><ArrowLeft className="text-slate-500" /></Link>
                <h1 className="text-2xl font-bold text-slate-900 dark:text-white">New {gstMode ? 'tax invoice' : 'invoice'}</h1>
            </div>
            {profile && !gstMode && currency === 'INR' && (
                <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800 dark:border-amber-500/20 dark:bg-amber-500/10 dark:text-amber-300">
                    To issue GST tax invoices (CGST/SGST/IGST, HSN, GSTR-1), add your GSTIN in <Link href="/dashboard/settings" className="font-semibold underline">Settings</Link>. Without one, this is a plain invoice.
                </div>
            )}

            <div className="grid gap-4 rounded-3xl border border-slate-200 p-6 md:grid-cols-3 dark:border-white/5">
                <label className="text-sm md:col-span-1">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Customer</span>
                    <select required value={customerId} onChange={(e) => pickCustomer(e.target.value)} className={input}>
                        <option value="">Choose…</option>
                        {customers.map((c) => <option key={c.id} value={c.id}>{c.name || c.phoneNumber}</option>)}
                    </select>
                </label>
                <label className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Invoice date</span>
                    <input type="date" required value={issueDate} onChange={(e) => { setIssueDate(e.target.value); if (dueDate < e.target.value) setDueDate(e.target.value); }} className={input} />
                </label>
                <label className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Due date</span>
                    <input type="date" required min={issueDate} value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={input} />
                </label>
                {gstMode && (
                    <>
                        <label className="text-sm">
                            <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Customer GSTIN (B2B, optional)</span>
                            <input value={buyerGstin} maxLength={15} onChange={(e) => { setBuyerGstin(e.target.value.toUpperCase()); setPlaceOfSupply(''); }} placeholder="e.g. 29AAACB1234C1Z5" className={`${input} uppercase`} />
                            {(gstinError || error?.field === 'buyerGstin') && <span className="mt-1 block text-xs text-red-600">{gstinError ?? error?.message}</span>}
                        </label>
                        <label className="text-sm">
                            <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Place of supply</span>
                            <select value={pos} onChange={(e) => setPlaceOfSupply(e.target.value)} className={input}>
                                {Object.entries(GST_STATES).sort(([a], [b]) => a.localeCompare(b)).map(([code, name]) => <option key={code} value={code}>{code} — {name}</option>)}
                            </select>
                            <span className="mt-1 block text-xs text-slate-500">{pos === sellerState ? 'Same state → CGST + SGST' : 'Other state → IGST'}</span>
                        </label>
                        <div className="flex flex-col justify-end gap-2 text-sm text-slate-700 dark:text-slate-300">
                            <label className="flex items-center gap-2"><input type="checkbox" checked={taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} /> Prices include GST</label>
                            <label className="flex items-center gap-2"><input type="checkbox" checked={roundOff} onChange={(e) => setRoundOff(e.target.checked)} /> Round off to the rupee</label>
                        </div>
                    </>
                )}
            </div>

            <div className="overflow-x-auto rounded-3xl border border-slate-200 dark:border-white/5">
                <table className="w-full min-w-[860px] text-sm">
                    <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-white/5">
                        <tr><th className="p-3 w-56">Item</th><th className="p-3">Description</th>{gstMode && <th className="p-3 w-24">HSN</th>}<th className="p-3 w-20">Qty</th><th className="p-3 w-28">Price</th><th className="p-3 w-24">Discount</th><th className="p-3 w-24">{gstMode ? 'GST' : 'Tax %'}</th><th className="w-10" /></tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                        {lines.map((l) => (
                            <tr key={l.key}>
                                <td className="p-2">
                                    <select aria-label="Item" value={l.itemId} onChange={(e) => pickItem(l.key, e.target.value)} className={input}>
                                        <option value="">Free text line</option>
                                        {items.map((i) => <option key={i.id} value={i.id}>{i.name}{i.trackStock ? ` (${i.stock} ${i.unit})` : ''}</option>)}
                                    </select>
                                </td>
                                <td className="p-2"><input aria-label="Description" value={l.description} maxLength={300} onChange={(e) => setLine(l.key, { description: e.target.value })} className={input} /></td>
                                {gstMode && <td className="p-2"><input aria-label="HSN" inputMode="numeric" value={l.hsn} onChange={(e) => setLine(l.key, { hsn: e.target.value.replace(/\D/g, '').slice(0, 8) })} className={input} /></td>}
                                <td className="p-2"><input aria-label="Quantity" inputMode="decimal" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value.replace(/[^\d.]/g, '') })} className={input} /></td>
                                <td className="p-2"><input aria-label="Price" inputMode="decimal" value={l.unitPrice} onChange={(e) => setLine(l.key, { unitPrice: e.target.value.replace(/[^\d.]/g, '') })} className={input} /></td>
                                <td className="p-2"><input aria-label="Discount" inputMode="decimal" value={l.discount} onChange={(e) => setLine(l.key, { discount: e.target.value.replace(/[^\d.]/g, '') })} className={input} /></td>
                                <td className="p-2">
                                    {gstMode ? (
                                        <select aria-label="GST rate" value={l.gstRate} onChange={(e) => setLine(l.key, { gstRate: e.target.value })} className={input}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select>
                                    ) : (
                                        <input aria-label="Tax rate" inputMode="decimal" value={l.gstRate} onChange={(e) => setLine(l.key, { gstRate: e.target.value.replace(/[^\d.]/g, '') })} className={input} />
                                    )}
                                </td>
                                <td className="p-2"><button type="button" aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="rounded p-1.5 text-slate-400 hover:text-red-600 disabled:opacity-30"><Trash2 size={16} /></button></td>
                            </tr>
                        ))}
                    </tbody>
                </table>
                <button type="button" onClick={() => setLines([...lines, emptyLine()])} className="m-3 flex items-center gap-1 rounded-lg px-3 py-2 text-sm font-semibold text-[#C4532B] hover:bg-orange-50 dark:hover:bg-white/5"><Plus size={16} /> Add line</button>
            </div>

            <div className="grid gap-6 md:grid-cols-2">
                <label className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Notes / terms (printed on the invoice)</span>
                    <textarea rows={4} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
                </label>
                <div className="space-y-2 rounded-3xl bg-slate-50 p-6 text-sm dark:bg-white/5" aria-live="polite">
                    {!preview ? <p className="text-slate-500">Enter valid quantities and prices to see totals.</p> : (
                        <>
                            <Row label="Taxable value" value={show(preview.taxable)} />
                            {gstMode ? (preview.interState ? <Row label="IGST" value={show(preview.igst)} /> : <><Row label="CGST" value={show(preview.cgst)} /><Row label="SGST" value={show(preview.sgst)} /></>) : <Row label="Tax" value={show(preview.tax)} />}
                            {preview.roundOff !== 0n && <Row label="Round off" value={`${preview.roundOff > 0n ? '+' : '−'}${show(preview.roundOff < 0n ? -preview.roundOff : preview.roundOff)}`} />}
                            <div className="flex justify-between border-t border-slate-200 pt-3 text-lg font-bold text-slate-900 dark:border-white/10 dark:text-white"><span>Total</span><span>{show(preview.total)}</span></div>
                        </>
                    )}
                    {stockWarnings.map((w) => <p key={w} className="text-amber-700">{w}</p>)}
                </div>
            </div>

            {error && error.field !== 'buyerGstin' && <p role="alert" className="text-sm text-red-600">{error.message}</p>}
            <div className="flex justify-end gap-3">
                <Link href="/dashboard/invoices" className="px-4 py-2.5 text-slate-500">Cancel</Link>
                <button disabled={busy || !profile} className="rounded-xl bg-[#C4532B] px-6 py-2.5 font-bold text-white hover:bg-[#B4471F] disabled:opacity-50">{busy ? 'Issuing…' : 'Issue invoice'}</button>
            </div>
        </form>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return <div className="flex justify-between text-slate-600 dark:text-slate-300"><span>{label}</span><span>{value}</span></div>;
}
