'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Download, Landmark } from 'lucide-react';
import { api, ApiError, fetchBlobUrl } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { GST_STATES } from '@/lib/gst/gst';

const thisMonth = () => new Date().toLocaleDateString('en-CA').slice(0, 7);
const r = (s: string) => formatMoney(Number(s), 'INR');

/** GSTR-1 working summary for a month, from issued GST invoices, with CSV downloads per table. */
export default function GstPage() {
    const [month, setMonth] = useState(thisMonth());
    const [data, setData] = useState<any>(null);
    const [error, setError] = useState<ApiError | null>(null);

    const load = useCallback(() => {
        setData(null);
        api(`/api/gst/summary?month=${month}`).then((d) => { setData(d); setError(null); }).catch(setError);
    }, [month]);
    useEffect(() => { load(); }, [load]);

    const download = async (section: string) => {
        const url = await fetchBlobUrl(`/api/gst/summary?month=${month}&format=csv&section=${section}`);
        const a = document.createElement('a');
        a.href = url; a.download = `gstr1-${section}-${month}.csv`; a.click();
        setTimeout(() => URL.revokeObjectURL(url), 5000);
    };

    return (
        <div className="mx-auto max-w-6xl space-y-6 pb-16">
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white">GST returns</h1>
                    <p className="mt-1 max-w-2xl text-sm text-slate-500">GSTR-1 working summary built from the tax invoices you issued. Review it, then file on the GST portal or send the CSVs to your accountant.</p>
                </div>
                <label className="text-sm">
                    <span className="mb-1 block font-medium text-slate-700 dark:text-slate-300">Month</span>
                    <input type="month" value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} className="rounded-xl border border-slate-200 bg-white px-3 py-2 dark:border-white/10 dark:bg-white/5 dark:text-white" />
                </label>
            </div>

            {error ? (
                error.field === 'gstin' ? (
                    <div className="rounded-3xl border border-dashed border-slate-300 p-10 text-center dark:border-white/10">
                        <Landmark className="mx-auto mb-3 text-slate-400" size={36} />
                        <p className="font-semibold text-slate-700 dark:text-slate-200">Add your GSTIN to prepare GST returns</p>
                        <Link href="/dashboard/settings" className="mt-3 inline-block font-semibold text-[#C4532B] underline">Go to Settings</Link>
                    </div>
                ) : <div className="rounded-2xl border border-red-200 p-6 text-center text-red-600">{error.message} <button className="underline" onClick={load}>Try again</button></div>
            ) : !data ? (
                <div className="flex justify-center p-16"><div className="h-8 w-8 animate-spin rounded-full border-b-2 border-slate-500" aria-label="Loading" /></div>
            ) : (
                <>
                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
                        <Stat label="Invoices issued" value={`${data.counts.issued}`} sub={data.counts.cancelled ? `${data.counts.cancelled} cancelled` : undefined} />
                        <Stat label="Taxable value" value={r(data.totals.taxable)} />
                        <Stat label="IGST" value={r(data.totals.igst)} />
                        <Stat label="CGST" value={r(data.totals.cgst)} />
                        <Stat label="SGST" value={r(data.totals.sgst)} />
                    </div>

                    <Section title={`B2B — registered customers (${data.b2b.length})`} onCsv={() => download('b2b')} empty={!data.b2b.length}>
                        <Table head={['GSTIN', 'Customer', 'Invoice', 'Date', 'Value', 'POS', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST']}
                            rows={data.b2b.flatMap((i: any) => i.rates.map((x: any) => [i.buyerGstin, i.buyerName, i.invoiceNumber, i.invoiceDate, r(i.invoiceValue), i.placeOfSupply, `${x.rate}%`, r(x.taxable), r(x.igst), r(x.cgst), r(x.sgst)]))} />
                    </Section>
                    <Section title={`B2C large — inter-state above ₹1,00,000 (${data.b2cl.length})`} onCsv={() => download('b2cl')} empty={!data.b2cl.length}>
                        <Table head={['Invoice', 'Date', 'Value', 'POS', 'Rate', 'Taxable', 'IGST']}
                            rows={data.b2cl.flatMap((i: any) => i.rates.map((x: any) => [i.invoiceNumber, i.invoiceDate, r(i.invoiceValue), i.placeOfSupply, `${x.rate}%`, r(x.taxable), r(x.igst)]))} />
                    </Section>
                    <Section title="B2C small — by place of supply and rate" onCsv={() => download('b2cs')} empty={!data.b2cs.length}>
                        <Table head={['Place of supply', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST']}
                            rows={data.b2cs.map((x: any) => [`${x.placeOfSupply} — ${GST_STATES[x.placeOfSupply] ?? ''}`, `${x.rate}%`, r(x.taxable), r(x.igst), r(x.cgst), r(x.sgst)])} />
                    </Section>
                    <Section title="HSN summary" onCsv={() => download('hsn')} empty={!data.hsnB2B.length && !data.hsnB2C.length}>
                        <Table head={['Tab', 'HSN', 'Description', 'UQC', 'Qty', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST']}
                            rows={[...data.hsnB2B.map((h: any) => ['B2B', h]), ...data.hsnB2C.map((h: any) => ['B2C', h])].map(([tab, h]: any) => [tab, h.hsn || '—', h.description, h.unit, h.quantity, `${h.rate}%`, r(h.taxable), r(h.igst), r(h.cgst), r(h.sgst)])} />
                    </Section>
                    <Section title="Documents issued" empty={!data.documents.length}>
                        <Table head={['Nature', 'From', 'To', 'Total', 'Cancelled']} rows={data.documents.map((d: any) => [d.nature, d.from, d.to, d.total, d.cancelled])} />
                    </Section>
                    <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">{data.notes.map((n: string) => <li key={n}>{n}</li>)}</ul>
                </>
            )}
        </div>
    );
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
    return (
        <div className="rounded-2xl border border-slate-200 p-4 dark:border-white/5">
            <p className="text-xs font-semibold uppercase text-slate-500">{label}</p>
            <p className="mt-1 text-xl font-bold text-slate-900 dark:text-white">{value}</p>
            {sub && <p className="text-xs text-slate-500">{sub}</p>}
        </div>
    );
}
function Section({ title, onCsv, empty, children }: { title: string; onCsv?: () => void; empty: boolean; children: React.ReactNode }) {
    return (
        <section className="overflow-hidden rounded-3xl border border-slate-200 dark:border-white/5">
            <div className="flex items-center justify-between border-b border-slate-100 p-4 dark:border-white/5">
                <h2 className="font-bold text-slate-900 dark:text-white">{title}</h2>
                {onCsv && !empty && <button onClick={onCsv} className="flex items-center gap-1 rounded-lg px-3 py-1.5 text-sm font-semibold text-[#C4532B] hover:bg-orange-50 dark:hover:bg-white/5"><Download size={14} /> CSV</button>}
            </div>
            {empty ? <p className="p-6 text-sm text-slate-500">Nothing for this month.</p> : <div className="overflow-x-auto">{children}</div>}
        </section>
    );
}
function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
    return (
        <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase text-slate-500 dark:bg-white/5"><tr>{head.map((h) => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">{rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j} className="whitespace-nowrap p-3 text-slate-700 dark:text-slate-300">{c}</td>)}</tr>)}</tbody>
        </table>
    );
}
