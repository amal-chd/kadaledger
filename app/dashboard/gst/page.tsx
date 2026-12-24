'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Download, FileText, Landmark, Plus, Sparkles } from 'lucide-react';
import { EmptyState, Hero, HeroPill, LoadError, Spinner, brandBtn, pageTitle, softBtn } from '@/components/dashboard/ui';
import { api, ApiError, fetchBlobUrl } from '@/lib/client/api';
import { UPGRADE_HREF } from '@/components/dashboard/upgrade-prompt';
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

    const [y, m] = month.split('-').map(Number);
    const monthName = new Date(y, m - 1, 1).toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const step = (by: number) => setMonth(new Date(y, m - 1 + by, 1).toLocaleDateString('en-CA').slice(0, 7));
    const tax = data ? Number(data.totals.igst) + Number(data.totals.cgst) + Number(data.totals.sgst) : 0;
    const nothing = data && !data.counts.issued && !data.counts.cancelled && !data.b2b.length && !data.b2cl.length && !data.b2cs.length && !data.hsnB2B.length && !data.hsnB2C.length && !data.documents.length;

    return (
        <div className="mx-auto max-w-[1240px] space-y-5">
            <header className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <h1 className={pageTitle}>GST returns</h1>
                    <p className="mt-1 max-w-2xl text-sm text-slate-500">A GSTR-1 working summary from the tax invoices you issued. Check it, then file on the GST portal or send the CSVs to your accountant.</p>
                </div>
                <Link href="/dashboard/invoices/new" className={softBtn}><Plus className="h-4 w-4" aria-hidden="true" /> New invoice</Link>
            </header>
            <div className="flex max-w-[720px] items-center justify-between" role="group" aria-label="Return period">
                <button type="button" onClick={() => step(-1)} aria-label="Previous month" className={stepCls}><ChevronLeft className="h-5 w-5" /></button>
                <p className="font-semibold text-ink dark:text-white" aria-live="polite">{monthName}</p>
                <button type="button" onClick={() => step(1)} disabled={month >= thisMonth()} aria-label="Next month" className={stepCls}><ChevronRight className="h-5 w-5" /></button>
            </div>

            {error ? (
                error.proRequired ? (
                    <div className="panel"><EmptyState icon={Sparkles} title="Prepare GSTR-1 with Kada Ledger Pro" body="See B2B, B2C and HSN tables for any month and download each as CSV for your return."><Link href={UPGRADE_HREF} className={brandBtn}>See Pro plans</Link></EmptyState></div>
                ) :                 error.field === 'gstin' ? (
                    <div className="panel"><EmptyState icon={Landmark} title="Add your GSTIN to prepare GST returns" body="It is in Settings, under GST details."><Link href="/dashboard/settings" className={brandBtn}>Open Settings</Link></EmptyState></div>
                ) : <LoadError message={error.message} onRetry={load} />
            ) : !data ? <Spinner /> : (
                <>
                    <div className="max-w-[720px]">
                        <Hero label={`Taxable value · ${monthName}`} value={r(data.totals.taxable)}
                            pill={<><HeroPill>{data.counts.issued} {data.counts.issued === 1 ? 'invoice' : 'invoices'} issued</HeroPill>{data.counts.cancelled > 0 && <HeroPill>{data.counts.cancelled} cancelled</HeroPill>}<HeroPill>Tax {r(String(tax))}</HeroPill></>}
                            figures={[{ label: 'IGST', value: r(data.totals.igst) }, { label: 'CGST · SGST', value: `${r(data.totals.cgst)} · ${r(data.totals.sgst)}` }]} />
                    </div>

                    {nothing ? (
                        <div className="panel max-w-[720px]"><EmptyState icon={FileText} title={`No tax invoices in ${monthName}`} body="Issue GST invoices from Billing and they are summarised here, table by table, ready for GSTR-1."><Link href="/dashboard/invoices/new" className={brandBtn}><Plus className="h-4 w-4" aria-hidden="true" /> New invoice</Link></EmptyState></div>
                    ) : (
                        <>
                            <Section title="B2B · registered customers" count={data.b2b.length} onCsv={() => download('b2b')} empty={!data.b2b.length}>
                                <Table head={['GSTIN', 'Customer', 'Invoice', 'Date', 'Value', 'POS', 'Rate', 'Taxable', 'IGST', 'CGST', 'SGST']}
                                    rows={data.b2b.flatMap((i: any) => i.rates.map((x: any) => [i.buyerGstin, i.buyerName, i.invoiceNumber, i.invoiceDate, r(i.invoiceValue), i.placeOfSupply, `${x.rate}%`, r(x.taxable), r(x.igst), r(x.cgst), r(x.sgst)]))} />
                            </Section>
                            <Section title="B2C large · inter-state above ₹1,00,000" count={data.b2cl.length} onCsv={() => download('b2cl')} empty={!data.b2cl.length}>
                                <Table head={['Invoice', 'Date', 'Value', 'POS', 'Rate', 'Taxable', 'IGST']}
                                    rows={data.b2cl.flatMap((i: any) => i.rates.map((x: any) => [i.invoiceNumber, i.invoiceDate, r(i.invoiceValue), i.placeOfSupply, `${x.rate}%`, r(x.taxable), r(x.igst)]))} />
                            </Section>
                            <Section title="B2C small · by place of supply and rate" onCsv={() => download('b2cs')} empty={!data.b2cs.length}>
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
                        </>
                    )}
                    {data.notes.length > 0 && <ul className="list-disc space-y-1 pl-5 text-xs text-slate-500">{data.notes.map((n: string) => <li key={n}>{n}</li>)}</ul>}
                </>
            )}
        </div>
    );
}

const stepCls = 'grid h-11 w-11 place-items-center rounded-full bg-panel text-ink hover:bg-slate-100 disabled:opacity-40 dark:text-white dark:hover:bg-white/10';

/** A GSTR-1 table: heading and CSV above, the rows in a panel that scrolls sideways. */
function Section({ title, count, onCsv, empty, children }: { title: string; count?: number; onCsv?: () => void; empty: boolean; children: React.ReactNode }) {
    return (
        <section>
            <div className="flex min-h-11 items-center gap-2 px-1">
                <h2 className="min-w-0 font-display text-[17px] font-bold tracking-tight text-ink dark:text-white">{title}</h2>
                {count !== undefined && <span className="rounded-full bg-slate-500/10 px-2 py-0.5 text-xs font-bold text-slate-600">{count}</span>}
                {onCsv && !empty && <button type="button" onClick={onCsv} className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-xl px-3 text-sm font-semibold text-brand-strong hover:bg-brand-soft"><Download className="h-4 w-4" aria-hidden="true" /> CSV</button>}
            </div>
            <div className="panel overflow-hidden">
                {empty ? <p className="px-4 py-5 text-sm text-slate-500">Nothing in this table for the month.</p> : <div className="overflow-x-auto" tabIndex={0} role="region" aria-label={title}>{children}</div>}
            </div>
        </section>
    );
}
function Table({ head, rows }: { head: string[]; rows: (string | number)[][] }) {
    return (
        <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs font-semibold uppercase tracking-wide text-slate-500 dark:bg-white/5"><tr>{head.map((h) => <th key={h} className="whitespace-nowrap p-3">{h}</th>)}</tr></thead>
            <tbody className="divide-y divide-slate-100 dark:divide-white/5">{rows.map((row, i) => <tr key={i}>{row.map((c, j) => <td key={j} className="whitespace-nowrap p-3 tabular-nums text-slate-700 dark:text-slate-300">{c}</td>)}</tr>)}</tbody>
        </table>
    );
}
