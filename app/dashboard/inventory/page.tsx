'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast, { Toaster } from 'react-hot-toast';
import { AlertTriangle, Package, Plus, Search, X } from 'lucide-react';
import { api, ApiError } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { newIdempotencyKey } from '@/lib/client/khata-entry';
import { GST_RATES, GST_UNITS } from '@/lib/gst/gst';
import { currencyDecimals, minorToDecimalString } from '@/lib/accounting/money';

type Item = {
    id: string; name: string; sku?: string | null; hsn?: string | null; unit: string; gstRate: number;
    salePrice: number | null; purchasePrice: number | null; stock: number; lowStockAlert: number | null;
    lowStock: boolean; trackStock: boolean; archived?: boolean; salePriceMinor?: string | null; purchasePriceMinor?: string | null;
};
type Movement = { id: string; type: string; quantity: number; balance: number; note?: string | null; createdAt: string };

const MOVE_LABEL: Record<string, string> = {
    OPENING: 'Opening stock', PURCHASE: 'Stock received', SALE: 'Sold', SALE_RETURN: 'Returned (invoice cancelled)', ADJUST_IN: 'Adjusted up', ADJUST_OUT: 'Adjusted down',
};
const input = 'w-full rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-slate-900 dark:border-white/10 dark:bg-white/5 dark:text-white';
const qty = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 });

/** Inventory: items and services, stock on hand, low-stock, stock in/out with a full movement history. */
export default function InventoryPage() {
    const [items, setItems] = useState<Item[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<'all' | 'low' | 'services'>('all');
    const [adding, setAdding] = useState(false);
    const [selected, setSelected] = useState<Item | null>(null);

    const load = useCallback(async () => {
        try {
            setItems(await api<Item[]>('/api/items'));
            setError(null);
        } catch (e: any) {
            setError(e.message);
        }
    }, []);
    useEffect(() => {
        load();
        api('/api/vendor/profile').then((p) => p?.currency && setCurrency(p.currency)).catch(() => undefined);
    }, [load]);

    const shown = useMemo(() => (items ?? []).filter((i) => {
        if (filter === 'low' && !i.lowStock) return false;
        if (filter === 'services' && i.trackStock) return false;
        const q = query.trim().toLowerCase();
        return !q || i.name.toLowerCase().includes(q) || (i.sku ?? '').toLowerCase().includes(q) || (i.hsn ?? '').includes(q);
    }), [items, query, filter]);

    // Stock value at purchase price, summed in minor units (exact).
    const stockValue = useMemo(() => {
        let minor = 0n;
        for (const i of items ?? []) {
            if (!i.trackStock || !i.purchasePriceMinor || i.stock <= 0) continue;
            minor += (BigInt(i.purchasePriceMinor) * BigInt(Math.round(i.stock * 1000)) + 500n) / 1000n;
        }
        return Number(minorToDecimalString(minor, currencyDecimals(currency)));
    }, [items, currency]);
    const lowCount = (items ?? []).filter((i) => i.lowStock).length;

    return (
        <div className="mx-auto max-w-6xl space-y-6 pb-16">
            <Toaster position="bottom-right" />
            <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Inventory</h1>
                    <p className="mt-1 text-sm text-slate-500">Items you sell, stock on hand and every stock movement. Invoices reduce stock automatically.</p>
                </div>
                <button onClick={() => setAdding(true)} className="flex items-center gap-2 rounded-xl bg-[#C4532B] px-5 py-2.5 font-bold text-white hover:bg-[#B4471F]"><Plus size={18} /> Add item</button>
            </div>

            <div className="grid gap-4 sm:grid-cols-3">
                <Stat label="Items" value={String(items?.length ?? '—')} />
                <Stat label="Stock value (at purchase price)" value={items ? formatMoney(stockValue, currency) : '—'} />
                <button onClick={() => setFilter(filter === 'low' ? 'all' : 'low')} className="text-left">
                    <Stat label="Low stock" value={String(items ? lowCount : '—')} warn={lowCount > 0} />
                </button>
            </div>

            <div className="flex flex-wrap items-center gap-3">
                <div className="relative min-w-[220px] flex-1">
                    <Search size={16} className="absolute left-3 top-3 text-slate-400" />
                    <input aria-label="Search items" placeholder="Search name, SKU or HSN" value={query} onChange={(e) => setQuery(e.target.value)} className={`${input} pl-9`} />
                </div>
                {(['all', 'low', 'services'] as const).map((f) => (
                    <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-4 py-2 text-sm font-semibold ${filter === f ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-slate-100 text-slate-600 dark:bg-white/5 dark:text-slate-300'}`}>
                        {f === 'all' ? 'All' : f === 'low' ? 'Low stock' : 'Services'}
                    </button>
                ))}
            </div>

            {error ? (
                <div className="rounded-2xl border border-red-200 p-6 text-center text-red-600">{error} <button className="underline" onClick={load}>Try again</button></div>
            ) : !items ? (
                <div className="flex justify-center p-16"><div className="h-8 w-8 animate-spin rounded-full border-b-2 border-slate-500" aria-label="Loading" /></div>
            ) : shown.length === 0 ? (
                <div className="rounded-3xl border border-dashed border-slate-300 p-12 text-center dark:border-white/10">
                    <Package className="mx-auto mb-3 text-slate-400" size={36} />
                    <p className="font-semibold text-slate-700 dark:text-slate-200">{items.length ? 'No items match' : 'No items yet'}</p>
                    {!items.length && <p className="mt-1 text-sm text-slate-500">Add the products you sell to bill faster and track stock.</p>}
                </div>
            ) : (
                <div className="overflow-x-auto rounded-3xl border border-slate-200 dark:border-white/5">
                    <table className="w-full text-sm">
                        <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-white/5">
                            <tr><th className="p-4">Item</th><th className="p-4">HSN</th><th className="p-4">GST</th><th className="p-4 text-right">Sale price</th><th className="p-4 text-right">In stock</th></tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-white/5">
                            {shown.map((i) => (
                                <tr key={i.id} onClick={() => setSelected(i)} className="cursor-pointer hover:bg-slate-50 dark:hover:bg-white/5">
                                    <td className="p-4"><p className="font-semibold text-slate-900 dark:text-white">{i.name}</p>{i.sku && <p className="text-xs text-slate-500">{i.sku}</p>}</td>
                                    <td className="p-4 text-slate-600 dark:text-slate-300">{i.hsn || '—'}</td>
                                    <td className="p-4 text-slate-600 dark:text-slate-300">{i.gstRate}%</td>
                                    <td className="p-4 text-right text-slate-900 dark:text-white">{i.salePrice == null ? '—' : formatMoney(i.salePrice, currency)}</td>
                                    <td className="p-4 text-right">
                                        {!i.trackStock ? <span className="text-slate-400">Service</span> : (
                                            <span className={`font-semibold ${i.lowStock ? 'text-amber-600' : 'text-slate-900 dark:text-white'}`}>
                                                {i.lowStock && <AlertTriangle size={14} className="mr-1 inline" />}{qty(i.stock)} {i.unit}
                                            </span>
                                        )}
                                    </td>
                                </tr>
                            ))}
                        </tbody>
                    </table>
                </div>
            )}

            {adding && <ItemForm currency={currency} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); load(); }} />}
            {selected && <ItemPanel item={selected} currency={currency} onClose={() => setSelected(null)} onChanged={load} />}
        </div>
    );
}

function Stat({ label, value, warn }: { label: string; value: string; warn?: boolean }) {
    return (
        <div className="rounded-2xl border border-slate-200 p-5 dark:border-white/5">
            <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
            <p className={`mt-1 text-2xl font-bold ${warn ? 'text-amber-600' : 'text-slate-900 dark:text-white'}`}>{value}</p>
        </div>
    );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" role="dialog" aria-modal="true" aria-label={title}>
            <div className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl bg-white p-6 dark:bg-[#151B26]">
                <div className="mb-4 flex items-center justify-between">
                    <h2 className="text-lg font-bold text-slate-900 dark:text-white">{title}</h2>
                    <button onClick={onClose} aria-label="Close" className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
                </div>
                {children}
            </div>
        </div>
    );
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
    return (
        <label className="block text-sm">
            <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">{label}</span>
            {children}
            {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
        </label>
    );
}

function ItemForm({ currency, item, onClose, onSaved }: { currency: string; item?: Item; onClose: () => void; onSaved: () => void }) {
    const [f, setF] = useState({
        name: item?.name ?? '', sku: item?.sku ?? '', hsn: item?.hsn ?? '', unit: item?.unit ?? 'NOS', gstRate: String(item?.gstRate ?? 18),
        salePrice: item?.salePrice == null ? '' : String(item.salePrice), purchasePrice: item?.purchasePrice == null ? '' : String(item.purchasePrice),
        openingStock: '', lowStockAlert: item?.lowStockAlert == null ? '' : String(item.lowStockAlert), service: item ? !item.trackStock : false,
    });
    const [busy, setBusy] = useState(false);
    const [fieldError, setFieldError] = useState<{ field?: string; message: string } | null>(null);
    const key = useRef(newIdempotencyKey());
    const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
        setF({ ...f, [k]: e.target.type === 'checkbox' ? (e.target as HTMLInputElement).checked : e.target.value });

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setFieldError(null);
        const body = {
            name: f.name, sku: f.sku, hsn: f.hsn, unit: f.unit, gstRate: f.gstRate, salePrice: f.salePrice, purchasePrice: f.purchasePrice,
            lowStockAlert: f.service ? null : f.lowStockAlert, trackStock: !f.service,
            ...(item ? {} : { openingStock: f.service ? '' : f.openingStock }),
        };
        try {
            if (item) await api(`/api/items/${encodeURIComponent(item.id)}`, { method: 'PATCH', json: body });
            else await api('/api/items', { method: 'POST', json: body, idempotencyKey: key.current });
            toast.success(item ? 'Item updated' : 'Item added');
            onSaved();
        } catch (err) {
            const ae = err as ApiError;
            if (ae.status && ae.status < 500) key.current = newIdempotencyKey();
            setFieldError({ field: ae.field, message: ae.message });
        } finally {
            setBusy(false);
        }
    };
    const err = (field: string) => fieldError?.field === field ? <span className="mt-1 block text-xs text-red-600">{fieldError.message}</span> : null;

    return (
        <Modal title={item ? 'Edit item' : 'Add item'} onClose={onClose}>
            <form onSubmit={save} className="space-y-4">
                <Field label="Name"><input required autoFocus maxLength={120} value={f.name} onChange={set('name')} className={input} />{err('name')}</Field>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-300"><input type="checkbox" checked={f.service} onChange={set('service')} /> This is a service (no stock)</label>
                <div className="grid grid-cols-2 gap-3">
                    <Field label="HSN / SAC" hint="4, 6 or 8 digits"><input inputMode="numeric" value={f.hsn} onChange={set('hsn')} className={input} />{err('hsn')}</Field>
                    <Field label="SKU / barcode"><input value={f.sku} maxLength={40} onChange={set('sku')} className={input} /></Field>
                    <Field label="Unit">
                        <select value={f.unit} onChange={set('unit')} className={input}>{Object.entries(GST_UNITS).map(([k, v]) => <option key={k} value={k}>{k} — {v}</option>)}</select>
                    </Field>
                    <Field label="GST rate">
                        <select value={f.gstRate} onChange={set('gstRate')} className={input}>{GST_RATES.map((r) => <option key={r} value={r}>{r}%</option>)}</select>
                    </Field>
                    <Field label={`Sale price (${currency})`}><input inputMode="decimal" value={f.salePrice} onChange={set('salePrice')} className={input} />{err('salePrice')}</Field>
                    <Field label={`Purchase price (${currency})`}><input inputMode="decimal" value={f.purchasePrice} onChange={set('purchasePrice')} className={input} />{err('purchasePrice')}</Field>
                    {!f.service && !item && <Field label="Opening stock"><input inputMode="decimal" value={f.openingStock} onChange={set('openingStock')} className={input} />{err('openingStock')}</Field>}
                    {!f.service && <Field label="Low-stock alert at"><input inputMode="decimal" value={f.lowStockAlert} onChange={set('lowStockAlert')} className={input} />{err('lowStockAlert')}</Field>}
                </div>
                {fieldError && !['name', 'hsn', 'salePrice', 'purchasePrice', 'openingStock', 'lowStockAlert'].includes(fieldError.field ?? '') && <p className="text-sm text-red-600">{fieldError.message}</p>}
                <div className="flex justify-end gap-3 pt-2">
                    <button type="button" onClick={onClose} className="px-4 py-2 text-slate-500">Cancel</button>
                    <button disabled={busy} className="rounded-xl bg-slate-900 px-5 py-2.5 font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-900">{busy ? 'Saving…' : 'Save'}</button>
                </div>
            </form>
        </Modal>
    );
}

function ItemPanel({ item, currency, onClose, onChanged }: { item: Item; currency: string; onClose: () => void; onChanged: () => void }) {
    const [detail, setDetail] = useState<(Item & { movements: Movement[] }) | null>(null);
    const [editing, setEditing] = useState(false);
    const [move, setMove] = useState<{ type: 'PURCHASE' | 'ADJUST_IN' | 'ADJUST_OUT'; quantity: string; note: string } | null>(null);
    const [busy, setBusy] = useState(false);
    const key = useRef<string | null>(null);

    const load = useCallback(async () => {
        try {
            setDetail(await api(`/api/items/${encodeURIComponent(item.id)}`));
        } catch (e: any) {
            toast.error(e.message);
        }
    }, [item.id]);
    useEffect(() => { load(); }, [load]);
    useEffect(() => { key.current = null; }, [move?.type, move?.quantity]);

    const saveMove = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!move) return;
        setBusy(true);
        key.current ??= newIdempotencyKey();
        try {
            await api(`/api/items/${encodeURIComponent(item.id)}/stock`, { method: 'POST', json: move, idempotencyKey: key.current });
            key.current = null;
            toast.success('Stock updated');
            setMove(null);
            load();
            onChanged();
        } catch (err) {
            const ae = err as ApiError;
            if (ae.status && ae.status < 500) key.current = null;
            toast.error(ae.message);
        } finally {
            setBusy(false);
        }
    };

    const d = detail ?? { ...item, movements: [] };
    return (
        <div className="fixed inset-0 z-40 flex justify-end bg-black/40" onClick={onClose}>
            <aside className="h-full w-full max-w-md overflow-y-auto bg-white p-6 dark:bg-[#151B26]" onClick={(e) => e.stopPropagation()} aria-label={`${item.name} details`}>
                <div className="mb-6 flex items-start justify-between gap-4">
                    <div>
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">{d.name}</h2>
                        <p className="text-sm text-slate-500">{[d.hsn && `HSN ${d.hsn}`, `GST ${d.gstRate}%`, d.salePrice != null && formatMoney(d.salePrice, currency)].filter(Boolean).join(' · ')}</p>
                    </div>
                    <button onClick={onClose} aria-label="Close" className="rounded-full p-1 hover:bg-slate-100 dark:hover:bg-white/10"><X size={18} /></button>
                </div>
                {d.trackStock ? (
                    <div className={`rounded-2xl p-5 ${d.lowStock ? 'bg-amber-50 dark:bg-amber-500/10' : 'bg-slate-50 dark:bg-white/5'}`}>
                        <p className="text-sm text-slate-500">In stock</p>
                        <p className="text-3xl font-bold text-slate-900 dark:text-white">{qty(d.stock)} {d.unit}</p>
                        {d.lowStock && <p className="mt-1 text-sm font-semibold text-amber-700">Low — alert at {qty(d.lowStockAlert ?? 0)}</p>}
                        <div className="mt-4 flex flex-wrap gap-2">
                            <button onClick={() => setMove({ type: 'PURCHASE', quantity: '', note: '' })} className="rounded-lg bg-slate-900 px-3 py-2 text-sm font-semibold text-white dark:bg-white dark:text-slate-900">Stock in</button>
                            <button onClick={() => setMove({ type: 'ADJUST_OUT', quantity: '', note: '' })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold dark:border-white/20 dark:text-white">Adjust</button>
                            <button onClick={() => setEditing(true)} className="rounded-lg px-3 py-2 text-sm font-semibold text-slate-500">Edit item</button>
                        </div>
                    </div>
                ) : (
                    <div className="rounded-2xl bg-slate-50 p-5 dark:bg-white/5">
                        <p className="text-sm text-slate-500">Service — no stock is tracked.</p>
                        <button onClick={() => setEditing(true)} className="mt-3 rounded-lg px-3 py-2 text-sm font-semibold text-slate-500">Edit item</button>
                    </div>
                )}

                {move && (
                    <form onSubmit={saveMove} className="mt-4 space-y-3 rounded-2xl border border-slate-200 p-4 dark:border-white/10" aria-label="Stock change">
                        <select value={move.type} onChange={(e) => setMove({ ...move, type: e.target.value as any })} className={input}>
                            <option value="PURCHASE">Stock received (purchase)</option>
                            <option value="ADJUST_IN">Adjust up (count correction)</option>
                            <option value="ADJUST_OUT">Adjust down (damaged, expired, lost)</option>
                        </select>
                        <input autoFocus required inputMode="decimal" placeholder={`Quantity (${d.unit})`} value={move.quantity} onChange={(e) => setMove({ ...move, quantity: e.target.value.replace(/[^\d.]/g, '') })} className={input} />
                        <input placeholder={move.type === 'PURCHASE' ? 'Note (optional), e.g. supplier' : 'Reason (required)'} required={move.type !== 'PURCHASE'} maxLength={200} value={move.note} onChange={(e) => setMove({ ...move, note: e.target.value })} className={input} />
                        <div className="flex justify-end gap-2">
                            <button type="button" onClick={() => setMove(null)} className="px-3 py-2 text-slate-500">Cancel</button>
                            <button disabled={busy} className="rounded-lg bg-slate-900 px-4 py-2 font-semibold text-white disabled:opacity-50 dark:bg-white dark:text-slate-900">{busy ? 'Saving…' : 'Save'}</button>
                        </div>
                    </form>
                )}

                <h3 className="mb-2 mt-8 font-bold text-slate-900 dark:text-white">Stock history</h3>
                {!detail ? <p className="text-sm text-slate-500">Loading…</p> : d.movements.length === 0 ? <p className="text-sm text-slate-500">No movements yet.</p> : (
                    <ul className="divide-y divide-slate-100 dark:divide-white/5">
                        {d.movements.map((m) => (
                            <li key={m.id} className="flex items-center justify-between gap-3 py-3 text-sm">
                                <div>
                                    <p className="font-medium text-slate-900 dark:text-white">{MOVE_LABEL[m.type] ?? m.type}</p>
                                    <p className="text-xs text-slate-500">{new Date(m.createdAt).toLocaleString()}{m.note ? ` · ${m.note}` : ''}</p>
                                </div>
                                <div className="text-right">
                                    <p className={`font-semibold ${m.quantity < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{m.quantity > 0 ? '+' : ''}{qty(m.quantity)}</p>
                                    <p className="text-xs text-slate-500">→ {qty(m.balance)}</p>
                                </div>
                            </li>
                        ))}
                    </ul>
                )}
            </aside>
            {editing && <div onClick={(e) => e.stopPropagation()}><ItemForm currency={currency} item={d} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); onChanged(); }} /></div>}
        </div>
    );
}
