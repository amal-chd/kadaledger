'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { ArrowLeft, Minus, Plus, Trash2, UserPlus } from 'lucide-react';
import AddCustomerModal from '@/components/dashboard/add-customer-modal';
import { SectionHeader, brandBtn, pageTitle, softBtn } from '@/components/dashboard/ui';
import { fieldCls, labelCls } from '@/components/ui/glass-sheet';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api, ApiError } from '@/lib/client/api';
import { UpgradePrompt } from '@/components/dashboard/upgrade-prompt';
import { formatMoney } from '@/lib/client/reminder';
import { newIdempotencyKey } from '@/lib/client/khata-entry';
import { GST_RATES, GST_STATES, computeGst, parseGstin } from '@/lib/gst/gst';
import { calculateInvoice } from '@/lib/accounting/invoicing-engine';
import { currencyDecimals, minorToDecimalString, parseDecimalToMinor } from '@/lib/accounting/money';

type Item = { id: string; name: string; hsn?: string | null; unit: string; gstRate: number; salePrice: number | null; stock: number; trackStock: boolean };
type Customer = { id: string; name?: string | null; phoneNumber?: string | null; gstin?: string | null; stateCode?: string | null };
type Line = { key: string; itemId: string; description: string; hsn: string; quantity: string; unitPrice: string; discount: string; gstRate: string };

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
    const [error, setError] = useState<{ message: string; field?: string; pro?: boolean } | null>(null);
    const [adding, setAdding] = useState(false);
    const [loaded, setLoaded] = useState({ customers: false, items: false });
    const { triggerRefresh } = useDataRefresh();
    const key = useRef<string | null>(null);

    useEffect(() => {
        api('/api/vendor/profile').then((p) => { setProfile(p); setRoundOff(p.invoiceRoundOff !== false); }).catch((e) => setError({ message: e.message }));
        // Started from a customer's page: that customer is already chosen.
        const wanted = new URLSearchParams(window.location.search).get('customer');
        api<Customer[]>('/api/customers').then((list) => {
            setCustomers(list);
            const c = wanted ? list.find((x) => x.id === wanted) : undefined;
            if (c) { setCustomerId(c.id); setBuyerGstin(c.gstin ?? ''); setPlaceOfSupply(c.gstin ? c.gstin.slice(0, 2) : c.stateCode ?? ''); }
        }).catch(() => undefined).finally(() => setLoaded((l) => ({ ...l, customers: true })));
        api<Item[]>('/api/items').then(setItems).catch(() => undefined).finally(() => setLoaded((l) => ({ ...l, items: true })));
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
            q: minor(l.quantity, 3), p: minor(l.unitPrice, decimals), d: minor(l.discount, decimals), r: Number(minor(l.gstRate, 2) ?? -1n),
        }));
        if (parsed.some((x) => x.q === null || x.p === null || x.d === null || x.q <= 0n || x.p < 0n || x.d < 0n || x.r < 0 || x.r > 10000)) return null;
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

    /** Quantity × price less discount, before tax; null until both are numbers. */
    const lineAmount = (l: Line): string | null => {
        const q = minor(l.quantity, 3), p = minor(l.unitPrice, decimals), d = minor(l.discount, decimals);
        if (q === null || p === null || d === null || !l.unitPrice.trim()) return null;
        return show((q * p) / 1000n - d);
    };
    const step = (l: Line, by: number) => {
        const next = Math.max(1, (Number(l.quantity) || 0) + by);
        setLine(l.key, { quantity: String(Number(next.toFixed(3))) });
    };
    /** What still stops the invoice from being issued, in plain words. */
    const problem = (): { message: string; field?: string } | null => {
        if (!customerId) return { message: 'Choose who this invoice is for', field: 'customerId' };
        for (const [i, l] of lines.entries()) {
            const n = lines.length === 1 ? 'the line' : `line ${i + 1}`;
            if (!l.itemId && !l.description.trim()) return { message: `Choose an item or type a description for ${n}`, field: `line-${l.key}` };
            if (!(Number(l.quantity) > 0)) return { message: `Enter a quantity for ${n}`, field: `line-${l.key}` };
            if (!l.unitPrice.trim()) return { message: `Enter a price for ${n}`, field: `line-${l.key}` };
        }
        if (!preview) return { message: 'Check the amounts: use numbers like 2 or 120.50' };
        return null;
    };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        const stop = problem();
        if (stop) return setError(stop);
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
            triggerRefresh();
            router.push(`/dashboard/invoices/${inv.id}`);
        } catch (err) {
            const ae = err as ApiError;
            if (ae.status && ae.status < 500) key.current = null;
            setError({ message: ae.message, field: ae.field, pro: ae.proRequired });
        } finally {
            setBusy(false);
        }
    };

    /** A customer added from here is picked for this invoice. */
    const customerAdded = async (saved?: { id?: string }) => {
        triggerRefresh('customer');
        const list = await api<Customer[]>('/api/customers').catch(() => customers);
        setCustomers(list);
        if (saved?.id) { setCustomerId(saved.id); setBuyerGstin(''); setPlaceOfSupply(''); }
    };

    return (
        <>
        <form onSubmit={submit} className="mx-auto max-w-[1240px] space-y-4">
            <div className="flex items-center gap-2">
                <Link href="/dashboard/invoices" aria-label="Back to invoices" className="-ml-2 grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-slate-200/60 dark:text-white dark:hover:bg-white/10"><ArrowLeft className="h-5 w-5" /></Link>
                <h1 className={pageTitle}>New {gstMode ? 'tax invoice' : 'invoice'}</h1>
            </div>
            {profile && !gstMode && currency === 'INR' && (
                <p className="rounded-[18px] bg-amber-500/10 px-4 py-3 text-sm text-[#9a5200] dark:text-[#ffcf87]">
                    To issue GST tax invoices, add your GSTIN in <Link href="/dashboard/settings" className="font-semibold underline">Settings</Link>. Until then this is a plain invoice.
                </p>
            )}

            <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_320px] xl:grid-cols-[minmax(0,1fr)_360px]">
                <div className="min-w-0 space-y-4">
                    <section className="panel grid gap-4 p-5 sm:grid-cols-2">
                        <div className="sm:col-span-2">
                            <label htmlFor="i-customer" className={labelCls}>Customer</label>
                            <div className="flex gap-2">
                                <select id="i-customer" value={customerId} aria-invalid={error?.field === 'customerId' || undefined} onChange={(e) => { pickCustomer(e.target.value); setError(null); }} className={`${fieldCls} min-w-0 flex-1 ${error?.field === 'customerId' ? '!ring-2 !ring-red-500' : ''}`}>
                                    <option value="">{customers.length ? 'Choose a customer' : loaded.customers ? 'No customers yet' : 'Loading customers…'}</option>
                                    {customers.map((c) => <option key={c.id} value={c.id}>{c.name || c.phoneNumber}</option>)}
                                </select>
                                <button type="button" onClick={() => setAdding(true)} className={`${softBtn} !h-12 !bg-slate-100 dark:!bg-white/10`}><UserPlus className="h-4 w-4" aria-hidden="true" /> New</button>
                            </div>
                        </div>
                        <label><span className={labelCls}>Invoice date</span>
                            <input type="date" required value={issueDate} onChange={(e) => { setIssueDate(e.target.value); if (dueDate < e.target.value) setDueDate(e.target.value); }} className={fieldCls} /></label>
                        <label><span className={labelCls}>Due date</span>
                            <input type="date" required min={issueDate} value={dueDate} onChange={(e) => setDueDate(e.target.value)} className={fieldCls} /></label>
                        {gstMode && <>
                            <label><span className={labelCls}>Customer GSTIN (B2B, optional)</span>
                                <input value={buyerGstin} maxLength={15} autoCapitalize="characters" onChange={(e) => { setBuyerGstin(e.target.value.toUpperCase()); setPlaceOfSupply(''); }} placeholder="29AAACB1234C1Z5" className={fieldCls} />
                                {(gstinError || error?.field === 'buyerGstin') && <span className="mt-1.5 block text-xs text-red-600">{gstinError ?? error?.message}</span>}</label>
                            <label><span className={labelCls}>Place of supply</span>
                                <select value={pos} onChange={(e) => setPlaceOfSupply(e.target.value)} className={fieldCls}>
                                    {Object.entries(GST_STATES).sort(([a], [b]) => a.localeCompare(b)).map(([code, name]) => <option key={code} value={code}>{name} ({code})</option>)}
                                </select>
                                <span className="mt-1.5 block text-xs text-slate-500">{pos === sellerState ? 'Same state: CGST and SGST' : 'Another state: IGST'}</span></label>
                        </>}
                    </section>

                    <section>
                        <SectionHeader title="Items" count={lines.length} />
                        <ul className="space-y-3">
                            {lines.map((l, i) => {
                                const amount = lineAmount(l);
                                const it = items.find((x) => x.id === l.itemId);
                                const flagged = error?.field === `line-${l.key}`;
                                return (
                                <li key={l.key} className={`panel grid grid-cols-6 gap-3 p-5 sm:grid-cols-12 ${flagged ? 'ring-2 ring-red-500' : ''}`} aria-label={`Line ${i + 1}`}>
                                    <label className="col-span-6 sm:col-span-7"><span className={labelCls}>Item</span>
                                        <select value={l.itemId} onChange={(e) => { pickItem(l.key, e.target.value); setError(null); }} className={fieldCls}>
                                            <option value="">{items.length ? 'Choose an item, or type below' : loaded.items ? 'No saved items: type below' : 'Loading items…'}</option>
                                            {items.map((x) => <option key={x.id} value={x.id}>{x.name}{x.trackStock ? ` (${x.stock} ${x.unit} in stock)` : ''}</option>)}
                                        </select></label>
                                    <div className="col-span-5 flex flex-col justify-end sm:col-span-4">
                                        <span className={labelCls}>Amount</span>
                                        <span className="flex h-12 items-center justify-end font-display text-lg font-bold tabular-nums text-ink dark:text-white">{amount ?? '—'}</span>
                                    </div>
                                    <button type="button" aria-label={`Remove line ${i + 1}`} disabled={lines.length === 1} onClick={() => setLines(lines.filter((x) => x.key !== l.key))} className="col-span-1 grid h-12 w-11 place-items-center self-end justify-self-end rounded-full text-slate-500 hover:bg-red-600/10 hover:text-red-600 disabled:invisible"><Trash2 className="h-[18px] w-[18px]" /></button>
                                    <label className="col-span-6 sm:col-span-12"><span className={labelCls}>{it ? 'Description on the invoice' : 'Description'}</span>
                                        <input value={l.description} maxLength={300} placeholder={it ? it.name : 'e.g. Delivery charge'} onChange={(e) => { setLine(l.key, { description: e.target.value }); setError(null); }} className={fieldCls} /></label>
                                    <div className="col-span-6 sm:col-span-3"><span className={labelCls}>Qty{it ? ` (${it.unit})` : ''}</span>
                                        <div className="flex h-12 items-center rounded-[16px] bg-slate-100 dark:bg-white/10">
                                            <button type="button" aria-label="One less" disabled={!(Number(l.quantity) > 1)} onClick={() => step(l, -1)} className="grid h-12 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-slate-200 disabled:opacity-30 dark:text-white dark:hover:bg-white/10"><Minus className="h-4 w-4" /></button>
                                            <input aria-label="Quantity" inputMode="decimal" value={l.quantity} onChange={(e) => setLine(l.key, { quantity: e.target.value })} className="h-12 w-full min-w-0 bg-transparent text-center font-semibold tabular-nums text-ink outline-none dark:text-white" />
                                            <button type="button" aria-label="One more" onClick={() => step(l, 1)} className="grid h-12 w-11 shrink-0 place-items-center rounded-full text-ink hover:bg-slate-200 dark:text-white dark:hover:bg-white/10"><Plus className="h-4 w-4" /></button>
                                        </div></div>
                                    <label className="col-span-3"><span className={labelCls}>Price each</span>
                                        <input inputMode="decimal" placeholder="0.00" value={l.unitPrice} onChange={(e) => { setLine(l.key, { unitPrice: e.target.value }); setError(null); }} className={`${fieldCls} tabular-nums`} /></label>
                                    <label className={`col-span-3 ${gstMode ? 'sm:col-span-2' : 'sm:col-span-3'}`}><span className={labelCls}>Discount</span>
                                        <input inputMode="decimal" placeholder="0.00" value={l.discount} onChange={(e) => setLine(l.key, { discount: e.target.value })} className={`${fieldCls} tabular-nums`} /></label>
                                    <label className={`col-span-3 ${gstMode ? 'sm:col-span-2' : 'sm:col-span-3'}`}><span className={labelCls}>{gstMode ? 'GST' : 'Tax %'}</span>
                                        {gstMode ? <select value={l.gstRate} onChange={(e) => setLine(l.key, { gstRate: e.target.value })} className={fieldCls}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select>
                                            : <input inputMode="decimal" value={l.gstRate} onChange={(e) => setLine(l.key, { gstRate: e.target.value })} className={`${fieldCls} tabular-nums`} />}</label>
                                    {gstMode && <label className="col-span-3 sm:col-span-2"><span className={labelCls}>HSN</span>
                                        <input inputMode="numeric" value={l.hsn} onChange={(e) => setLine(l.key, { hsn: e.target.value.replace(/\D/g, '').slice(0, 8) })} className={`${fieldCls} tabular-nums`} /></label>}
                                    {it?.trackStock && Number(l.quantity) > it.stock && <p className="col-span-6 text-sm font-medium text-[#9a5200] sm:col-span-12 dark:text-[#ffcf87]">Only {it.stock} {it.unit} in stock. You can still bill it.</p>}
                                </li>
                                );
                            })}
                        </ul>
                        <button type="button" onClick={() => setLines([...lines, emptyLine()])} className={`${softBtn} mt-3 w-full sm:w-auto`}><Plus className="h-4 w-4" aria-hidden="true" /> Add another item</button>
                    </section>

                    <label className="panel block p-5"><span className={labelCls}>Notes or terms (optional, printed on the invoice)</span>
                        <textarea rows={3} maxLength={2000} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${fieldCls} !h-auto py-3`} /></label>
                </div>

                <aside className="space-y-3 lg:sticky lg:top-5">
                    <div className="panel space-y-2 p-5 text-sm" aria-live="polite">
                        {!preview ? <p className="text-slate-500">Enter quantities and prices to see the total.</p> : (
                            <>
                                <Row label="Taxable value" value={show(preview.taxable)} />
                                {gstMode ? (preview.interState ? <Row label="IGST" value={show(preview.igst)} /> : <><Row label="CGST" value={show(preview.cgst)} /><Row label="SGST" value={show(preview.sgst)} /></>) : <Row label="Tax" value={show(preview.tax)} />}
                                {preview.roundOff !== 0n && <Row label="Round off" value={`${preview.roundOff > 0n ? '+' : '−'}${show(preview.roundOff < 0n ? -preview.roundOff : preview.roundOff)}`} />}
                                <div className="flex items-baseline justify-between gap-3 border-t border-border pt-3 text-ink dark:text-white"><span className="font-semibold">Total</span><span className="font-display text-2xl font-bold tabular-nums">{show(preview.total)}</span></div>
                            </>
                        )}
                    </div>
                    {gstMode && <div className="panel rows text-sm font-medium text-ink dark:text-white">
                        <label className="flex min-h-12 items-center justify-between gap-3 px-5">Prices include GST<input type="checkbox" className="h-5 w-5 accent-[#b84a22]" checked={taxInclusive} onChange={(e) => setTaxInclusive(e.target.checked)} /></label>
                        <label className="flex min-h-12 items-center justify-between gap-3 px-5">Round off to the rupee<input type="checkbox" className="h-5 w-5 accent-[#b84a22]" checked={roundOff} onChange={(e) => setRoundOff(e.target.checked)} /></label>
                    </div>}
                    {error?.pro ? <UpgradePrompt message={error.message} /> : error && error.field !== 'buyerGstin' && <p role="alert" className="rounded-[18px] bg-red-600/10 px-4 py-3 text-sm font-medium text-red-600">{error.message}</p>}
                    <button disabled={busy || !profile} className={`${brandBtn} !h-[52px] w-full !text-base max-lg:!hidden`}>{busy ? 'Issuing…' : 'Issue invoice'}</button>
                </aside>
            </div>

            {/* On phones the total and the button stay in reach above the tab bar. */}
            <div className="sticky bottom-[calc(88px+env(safe-area-inset-bottom))] z-10 flex items-center gap-3 rounded-[26px] bg-paper/90 p-2 pl-5 shadow-[0_8px_30px_rgba(0,0,0,0.08)] backdrop-blur-md md:bottom-3 lg:hidden">
                <div className="min-w-0 flex-1">
                    <p className="text-xs text-slate-500">Total · {lines.length} {lines.length === 1 ? 'item' : 'items'}</p>
                    <p className="truncate font-display text-xl font-bold tabular-nums text-ink dark:text-white">{preview ? show(preview.total) : show(0n)}</p>
                </div>
                <button disabled={busy || !profile} className={`${brandBtn} !h-12 shrink-0`}>{busy ? 'Issuing…' : 'Issue invoice'}</button>
            </div>
        </form>
        <AddCustomerModal isOpen={adding} onClose={() => setAdding(false)} onSuccess={customerAdded} />
        </>
    );
}

function Row({ label, value }: { label: string; value: string }) {
    return <div className="flex justify-between gap-3 text-slate-600 dark:text-slate-300"><span>{label}</span><span className="tabular-nums">{value}</span></div>;
}
