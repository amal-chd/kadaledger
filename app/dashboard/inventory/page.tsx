'use client';

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { UpgradePrompt } from '@/components/dashboard/upgrade-prompt';
import { ArrowLeft, Package, PackagePlus, Pencil, Plus, Search, SlidersHorizontal, Wrench } from 'lucide-react';
import { BILLING_TABS, EmptyState, Hero, HeroPill, IconTile, LoadError, Pills, RecordRow, RoundAction, SectionHeader, SectionTabs, Spinner, brandBtn, dayLabel, entryTime, inkBtn, pageTitle, searchField } from '@/components/dashboard/ui';
import { SplitPanes, useWide } from '@/components/dashboard/list-detail';
import GlassSheet, { fieldCls as input, labelCls } from '@/components/ui/glass-sheet';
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
const qty = (n: number) => n.toLocaleString(undefined, { maximumFractionDigits: 3 });

/** Inventory: items and services, stock on hand, low-stock, stock in/out with a full movement history. */
export default function InventoryPage() {
    return <Suspense fallback={<Spinner />}><Items /></Suspense>;
}

function Items() {
    const router = useRouter();
    const wide = useWide();
    const asked = useSearchParams().get('item');
    const [items, setItems] = useState<Item[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [currency, setCurrency] = useState('INR');
    const [query, setQuery] = useState('');
    const [filter, setFilter] = useState<'all' | 'low' | 'services'>('all');
    const [adding, setAdding] = useState(false);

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
    const open = items?.find((i) => i.id === asked) ?? (wide ? shown[0] : undefined);

    const list = (
        <section aria-label="Items" data-empty-list={items && !open ? true : undefined} className="flex h-full flex-col gap-3">
            <h1 className={pageTitle}>Billing</h1>
            <SectionTabs label="Billing" items={BILLING_TABS} />
            <div className="flex gap-2">
                <label className="relative min-w-0 flex-1">
                    <span className="sr-only">Search items</span>
                    <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                    <input type="search" placeholder="Name, SKU or HSN" value={query} onChange={(e) => setQuery(e.target.value)} className={searchField} />
                </label>
                <button type="button" onClick={() => setAdding(true)} aria-label="Add item" title="Add item" className={`${inkBtn} w-11 !px-0`}><Plus className="h-5 w-5" /></button>
            </div>
            {items?.length !== 0 && <Pills label="Filter items" value={filter} onChange={setFilter} options={[{ id: 'all', label: 'All' }, { id: 'low', label: 'Low stock', count: lowCount || undefined }, { id: 'services', label: 'Services' }]} />}
            {error ? <LoadError message={error} onRetry={load} /> : !items ? <Spinner /> : shown.length ? (
                <div className="panel flex min-h-0 flex-1 flex-col overflow-hidden p-1.5">
                    <ul className="min-h-0 flex-1 overflow-y-auto">{shown.map((i) => (
                        <RecordRow key={i.id} href={`/dashboard/inventory?item=${encodeURIComponent(i.id)}`} selected={open?.id === i.id} leading={<IconTile icon={i.trackStock ? Package : Wrench} />}
                            title={i.name} sub={[i.sku, i.hsn && `HSN ${i.hsn}`, `GST ${i.gstRate}%`].filter(Boolean).join(' · ')} value={i.salePrice == null ? '—' : formatMoney(i.salePrice, currency)}
                            note={!i.trackStock ? 'Service' : `${qty(i.stock)} ${i.unit}${i.lowStock ? ' · Low' : ''}`} noteTone={i.lowStock ? 'font-semibold text-amber-600' : undefined} />
                    ))}</ul>
                    <p className="px-3 py-2 text-[13px] text-slate-500"><span className="font-semibold text-ink dark:text-white">Stock worth {formatMoney(stockValue, currency)}</span> at purchase price</p>
                </div>
            ) : <div className="panel"><EmptyState icon={Package} title={items.length ? 'No items match' : 'No items yet'} body={items.length ? 'Try a different search or filter.' : 'Add the products you sell to bill faster and track stock.'}>
                {!items.length && <button type="button" onClick={() => setAdding(true)} className={brandBtn}>Add an item</button>}</EmptyState></div>}
        </section>
    );
    return <>
        <SplitPanes listOpen={!asked} list={list}>{open ? <ItemDetail key={open.id} item={open} currency={currency} onChanged={load} /> : asked && items && <div className="panel"><EmptyState icon={Package} title="This item is not here any more" /></div>}</SplitPanes>
        {adding && <ItemForm currency={currency} onClose={() => setAdding(false)} onSaved={(id) => { setAdding(false); load(); if (id) router.push(`/dashboard/inventory?item=${encodeURIComponent(id)}`); }} />}
    </>;
}

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
    return (
        <label className="block text-sm">
            <span className={labelCls}>{label}</span>
            {children}
            {hint && <span className="mt-1 block text-xs text-slate-500">{hint}</span>}
        </label>
    );
}

function ItemForm({ currency, item, onClose, onSaved }: { currency: string; item?: Item; onClose: () => void; onSaved: (id?: string) => void }) {
    const [f, setF] = useState({
        name: item?.name ?? '', sku: item?.sku ?? '', hsn: item?.hsn ?? '', unit: item?.unit ?? 'NOS', gstRate: String(item?.gstRate ?? 18),
        salePrice: item?.salePrice == null ? '' : String(item.salePrice), purchasePrice: item?.purchasePrice == null ? '' : String(item.purchasePrice),
        openingStock: '', lowStockAlert: item?.lowStockAlert == null ? '' : String(item.lowStockAlert), service: item ? !item.trackStock : false,
    });
    const [busy, setBusy] = useState(false);
    const [fieldError, setFieldError] = useState<{ field?: string; message: string; pro?: boolean } | null>(null);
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
        let saved: { id?: string } | undefined;
        try {
            if (item) await api(`/api/items/${encodeURIComponent(item.id)}`, { method: 'PATCH', json: body });
            else saved = await api<{ id?: string }>('/api/items', { method: 'POST', json: body, idempotencyKey: key.current });
            toast.success(item ? 'Item updated' : 'Item added');
            onSaved(saved?.id);
        } catch (err) {
            const ae = err as ApiError;
            if (ae.status && ae.status < 500) key.current = newIdempotencyKey();
            setFieldError({ field: ae.field, message: ae.message, pro: ae.proRequired });
        } finally {
            setBusy(false);
        }
    };
    const err = (field: string) => fieldError?.field === field ? <span className="mt-1 block text-xs text-red-600">{fieldError.message}</span> : null;

    return (
        <GlassSheet open onClose={onClose} title={item ? 'Edit item' : 'Add an item'}>
            <form onSubmit={save} className="space-y-4">
                <Field label="Name"><input required maxLength={120} value={f.name} onChange={set('name')} className={input} />{err('name')}</Field>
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
                {fieldError?.pro ? <UpgradePrompt message={fieldError.message} /> : fieldError && !['name', 'hsn', 'salePrice', 'purchasePrice', 'openingStock', 'lowStockAlert'].includes(fieldError.field ?? '') && <p className="text-sm text-red-600">{fieldError.message}</p>}
                <button disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : item ? 'Save changes' : 'Add item'}</button>
            </form>
        </GlassSheet>
    );
}

function ItemDetail({ item, currency, onChanged }: { item: Item; currency: string; onChanged: () => void }) {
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
    const price = (n: number | null) => (n == null ? 'Not set' : formatMoney(n, currency));
    return (
        <article className="space-y-4">
            <header className="flex min-h-11 items-center gap-1">
                <Link href="/dashboard/inventory" aria-label="Back to items" className={`${round} -ml-2 lg:hidden`}><ArrowLeft className="h-5 w-5" /></Link>
                <p className="flex-1 font-display text-lg font-bold text-ink dark:text-white">Item</p>
                <button type="button" onClick={() => setEditing(true)} aria-label="Edit item" title="Edit item" className={round}><Pencil className="h-[18px] w-[18px]" /></button>
            </header>
            <Hero label={d.name} value={d.trackStock ? `${qty(d.stock)} ${d.unit}` : 'Service'}
                pill={d.trackStock ? d.lowStock && <HeroPill tone="text-[#ffcf87]">Low: alert at {qty(d.lowStockAlert ?? 0)}</HeroPill> : <HeroPill>No stock is tracked</HeroPill>}
                figures={[{ label: 'Sale price', value: price(d.salePrice) }, { label: 'Purchase price', value: price(d.purchasePrice) }]}
                actions={d.trackStock && <>
                    <RoundAction onInk icon={PackagePlus} label="Stock in" onClick={() => setMove({ type: 'PURCHASE', quantity: '', note: '' })} />
                    <RoundAction onInk icon={SlidersHorizontal} label="Adjust" onClick={() => setMove({ type: 'ADJUST_OUT', quantity: '', note: '' })} />
                </>} />
            <p className="px-1 text-sm text-slate-500">{[d.sku && `SKU ${d.sku}`, d.hsn && `HSN ${d.hsn}`, `GST ${d.gstRate}%`].filter(Boolean).join(' · ')}</p>

            <GlassSheet open={!!move} onClose={() => setMove(null)} title={move?.type === 'PURCHASE' ? 'Stock in' : 'Adjust stock'}>
                {move && <form onSubmit={saveMove} className="space-y-4">
                    {move.type !== 'PURCHASE' && <Field label="What changed"><select value={move.type} onChange={(e) => setMove({ ...move, type: e.target.value as any })} className={input}>
                        <option value="ADJUST_OUT">Take out (damaged, expired, lost)</option>
                        <option value="ADJUST_IN">Add (count correction)</option>
                    </select></Field>}
                    <Field label={`Quantity (${d.unit})`}><input required inputMode="decimal" autoComplete="off" value={move.quantity} onChange={(e) => setMove({ ...move, quantity: e.target.value })} className={input} /></Field>
                    <Field label={move.type === 'PURCHASE' ? 'Note (optional)' : 'Reason'}><input required={move.type !== 'PURCHASE'} maxLength={200} value={move.note} onChange={(e) => setMove({ ...move, note: e.target.value })} className={input} /></Field>
                    <button disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : 'Save'}</button>
                </form>}
            </GlassSheet>

            {d.trackStock && <section>
                <SectionHeader title="Stock history" />
                {!detail ? <Spinner /> : !d.movements.length ? <div className="panel p-5 text-sm text-slate-500">No stock has moved yet.</div> : (
                    <ul className="panel rows">{d.movements.map((m) => (
                        <li key={m.id} className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-2.5">
                            <div className="min-w-0"><p className="text-[15px] font-semibold text-ink dark:text-white">{MOVE_LABEL[m.type] ?? m.type}</p><p className="break-words text-[13px] text-slate-500">{dayLabel(m.createdAt)}, {entryTime(m.createdAt)}{m.note ? ` · ${m.note}` : ''}</p></div>
                            <div className="shrink-0 text-right tabular-nums"><p className={`text-[15px] font-bold ${m.quantity < 0 ? 'text-red-600' : 'text-emerald-600'}`}>{m.quantity > 0 ? '+' : ''}{qty(m.quantity)}</p><p className="text-xs text-slate-500">{qty(m.balance)} left</p></div>
                        </li>
                    ))}</ul>
                )}
            </section>}
            {editing && <ItemForm currency={currency} item={d} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); load(); onChanged(); }} />}
        </article>
    );
}
const round = 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-200/60 dark:hover:bg-white/10';
