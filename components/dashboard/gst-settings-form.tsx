'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { api, ApiError } from '@/lib/client/api';
import { brandBtn } from '@/components/dashboard/ui';
import { fieldCls as input, labelCls } from '@/components/ui/glass-sheet';
import { GST_STATES, parseGstin } from '@/lib/gst/gst';

/** GST and invoice details form: GSTIN (validated with its check digit), state, address, invoice prefix, round-off. */
export default function GstSettingsForm({ onSaved }: { onSaved: () => void }) {
    const [f, setF] = useState({ gstin: '', stateCode: '', address: '', invoicePrefix: 'INV', invoiceRoundOff: true });
    const [loaded, setLoaded] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<{ field?: string; message: string } | null>(null);

    useEffect(() => {
        api('/api/vendor/profile').then((p) => {
            setF({ gstin: p.gstin ?? '', stateCode: p.stateCode ?? '', address: p.address ?? '', invoicePrefix: p.invoicePrefix ?? 'INV', invoiceRoundOff: p.invoiceRoundOff !== false });
            setLoaded(true);
        }).catch((e) => setError({ message: e.message }));
    }, []);

    let liveError: string | null = null;
    let gstinState: string | null = null;
    try { gstinState = parseGstin(f.gstin)?.stateCode ?? null; } catch (e: any) { liveError = f.gstin.length >= 15 ? e.message : null; }

    const save = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const p = await api('/api/vendor/profile', { method: 'PATCH', json: { gstin: f.gstin.trim() || null, stateCode: gstinState ? undefined : (f.stateCode || null), address: f.address, invoicePrefix: f.invoicePrefix, invoiceRoundOff: f.invoiceRoundOff } });
            setF((x) => ({ ...x, gstin: p.gstin ?? '', stateCode: p.stateCode ?? '' }));
            toast.success(p.gstin ? 'GST details saved. New invoices will be GST tax invoices.' : 'Saved');
            onSaved();
        } catch (err) {
            const ae = err as ApiError;
            setError({ field: ae.field, message: ae.message });
        } finally {
            setBusy(false);
        }
    };

    return (
        <form onSubmit={save} className="space-y-4">
                <p className="mt-1 text-sm text-slate-500">With a GSTIN, invoices become GST tax invoices with CGST/SGST or IGST and appear in your GSTR-1 summary.</p>
            <div className="grid gap-4 md:grid-cols-2">
                <label className="text-sm">
                    <span className={labelCls}>GSTIN</span>
                    <input disabled={!loaded} value={f.gstin} maxLength={15} placeholder="Leave empty if not registered" onChange={(e) => setF({ ...f, gstin: e.target.value.toUpperCase() })} className={`${input} uppercase`} />
                    {(liveError || error?.field === 'gstin') && <span className="mt-1 block text-xs text-red-600">{liveError ?? error?.message}</span>}
                </label>
                <label className="text-sm">
                    <span className={labelCls}>State</span>
                    <select disabled={!loaded || !!gstinState} value={gstinState ?? f.stateCode} onChange={(e) => setF({ ...f, stateCode: e.target.value })} className={input}>
                        <option value="">Choose…</option>
                        {Object.entries(GST_STATES).sort(([a], [b]) => a.localeCompare(b)).map(([c, n]) => <option key={c} value={c}>{c} — {n}</option>)}
                    </select>
                    {gstinState && <span className="mt-1 block text-xs text-slate-500">Taken from your GSTIN</span>}
                </label>
                <label className="text-sm md:col-span-2">
                    <span className={labelCls}>Business address (printed on invoices)</span>
                    <textarea disabled={!loaded} rows={3} maxLength={300} value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} className={`${input} !h-auto py-3`} />
                </label>
                <label className="text-sm">
                    <span className={labelCls}>Invoice number prefix</span>
                    <input disabled={!loaded} value={f.invoicePrefix} maxLength={4} onChange={(e) => setF({ ...f, invoicePrefix: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} className={input} />
                    <span className="mt-1 block text-xs text-slate-500">Numbers look like {f.invoicePrefix || 'INV'}/26-27/0001 and restart each April.</span>
                    {error?.field === 'invoicePrefix' && <span className="mt-1 block text-xs text-red-600">{error.message}</span>}
                </label>
                <label className="flex items-center gap-2 self-center text-sm text-slate-700 dark:text-slate-300">
                    <input type="checkbox" checked={f.invoiceRoundOff} onChange={(e) => setF({ ...f, invoiceRoundOff: e.target.checked })} /> Round invoice totals to the nearest rupee
                </label>
            </div>
            {error && !['gstin', 'invoicePrefix'].includes(error.field ?? '') && <p className="text-sm text-red-600">{error.message}</p>}
            <button disabled={busy || !loaded || !!liveError} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : 'Save GST details'}</button>
        </form>
    );
}
