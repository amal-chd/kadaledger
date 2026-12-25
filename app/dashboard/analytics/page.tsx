'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ArrowLeftRight, BarChart3, Download, Wallet } from 'lucide-react';
import toast from 'react-hot-toast';
import { DayBars, DayGroups, EmptyState, EntryRow, HERO_CREDIT, HERO_PAYMENT, Hero, HeroPill, IconTile, Legend, LoadError, Pills, Row, SectionHeader, Spinner, dayLabel, isPayment, pageTitle, softBtn, type LedgerEntry } from '@/components/dashboard/ui';
import { fieldCls } from '@/components/ui/glass-sheet';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api, ApiError } from '@/lib/client/api';
import { getDeviceTimeHeaders, getLocalDateInputValue } from '@/lib/client-time';
import { formatMoney } from '@/lib/client/reminder';
import { formatDay } from '@/lib/client/dates';
import { downloadPeriodStatement } from '@/lib/client/statement-pdf';
import { activityTotals } from '@/lib/ledger/activity';
import { Money } from '@/lib/accounting/money';

type Totals = { totalCredit: number; totalPayment: number; netBalance: number; count: number };
type Report = { currency: string; transactions: LedgerEntry[]; summary: Totals };
type Expenses = { currency: string; summary: { totalMinor: string; count: number } };
type Preset = 'today' | 'week' | 'month' | 'lastMonth' | 'custom';
type Range = { from: string; to: string };

const PRESETS: { id: Preset; label: string }[] = [
    { id: 'today', label: 'Today' }, { id: 'week', label: 'Last 7 days' }, { id: 'month', label: 'This month' }, { id: 'lastMonth', label: 'Last month' }, { id: 'custom', label: 'Custom' },
];
function presetRange(preset: Exclude<Preset, 'custom'>): Range {
    const n = new Date(), y = n.getFullYear(), m = n.getMonth();
    const [from, to] = { today: [n, n], week: [new Date(y, m, n.getDate() - 6), n], month: [new Date(y, m, 1), n], lastMonth: [new Date(y, m - 1, 1), new Date(y, m, 0)] }[preset];
    return { from: getLocalDateInputValue(from), to: getLocalDateInputValue(to) };
}

/** Credit, collections and expenses for a period. Undone entries are left out of the totals. */
export default function ReportsPage() {
    const router = useRouter();
    const { refreshTrigger } = useDataRefresh();
    const [preset, setPreset] = useState<Preset>('month');
    const [range, setRange] = useState<Range>(() => presetRange('month'));
    const [loaded, setLoaded] = useState<{ key: string; report: Report; expenses: Expenses | null; currency: string } | null>(null);
    const [error, setError] = useState<{ key: string; message: string } | null>(null);
    const [compared, setCompared] = useState<{ key: string; text: string } | null>(null);
    const [comparing, setComparing] = useState(false);
    const [saving, setSaving] = useState(false);
    const key = `${range.from}:${range.to}`;

    const request = useRef(0);
    const load = useCallback(async () => {
        const current = ++request.current;
        setLoaded(null);
        setError(null);
        setComparing(false);
        const key = `${range.from}:${range.to}`;
        try {
            const [report, expenses] = await Promise.all([
                api<Report>('/api/transactions/report', { method: 'POST', headers: getDeviceTimeHeaders(), json: { startDate: range.from, endDate: range.to } }),
                api<Expenses>(`/api/expenses?from=${range.from}&to=${range.to}`, { headers: getDeviceTimeHeaders() }).catch(() => null),
            ]);
            if (current !== request.current) return;
            if (!report.currency) throw new Error('Missing report currency. Please reload.');
            setLoaded({ key, report, expenses, currency: report.currency });
            setCompared(null);
            setError(null);
        } catch (e) {
            if (request.current === current) setError({ key, message: e instanceof Error ? e.message : 'Could not load report' });
        }
    }, [range]);
    useEffect(() => { load(); return () => { request.current++; }; }, [load, refreshTrigger]);

    // A slow answer for a period picked earlier must not show under the current one.
    const data = loaded?.key === key ? loaded : null;
    const entries = useMemo(() => [...(data?.report.transactions ?? [])].sort((a, b) => Date.parse(b.date) - Date.parse(a.date)), [data]);
    const days = useMemo(() => {
        const byDay = new Map<string, LedgerEntry[]>();
        for (const e of entries) {
            const day = getLocalDateInputValue(new Date(e.date));
            const list = byDay.get(day);
            if (list) list.push(e);
            else byDay.set(day, [e]);
        }
        return [...byDay].map(([day, list]) => ({ day, ...activityTotals(list, data?.currency, true) })).filter((d) => d.count).slice(0, 14).reverse()
            .map((d) => { const at = new Date(`${d.day}T00:00:00`); return { key: d.day, title: dayLabel(at), label: String(at.getDate()), credit: d.credit, payment: d.payment }; });
    }, [entries, data?.currency]);

    const money = (n: number) => formatMoney(n, data?.currency);
    const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : ''}${money(Math.abs(n))}`;
    const compare = async () => {
        const current = request.current;
        setComparing(true);
        try {
            const r = await api<{ comparison: Totals & { startDate: string; endDate: string } }>('/api/transactions/report', { method: 'POST', headers: getDeviceTimeHeaders(), json: { startDate: range.from, endDate: range.to, comparePrevious: true } });
            if (request.current !== current) return;
            const c = r.comparison;
            setCompared({ key, text: `${formatDay(c.startDate)} – ${formatDay(c.endDate)}: ${money(c.totalCredit)} given, ${money(c.totalPayment)} collected` });
        } catch (e) {
            if (request.current !== current) return;
            if (e instanceof ApiError && e.status === 403) toast(<span>Period comparison requires Pro. <a className="underline" href="/dashboard/settings#billing">See plans</a></span>);
            else toast.error(e instanceof Error ? e.message : 'Could not compare the periods');
        } finally {
            if (current === request.current) setComparing(false);
        }
    };
    const download = async () => {
        if (!data) return;
        setSaving(true);
        try {
            const { totalCredit, totalPayment, netBalance } = data.report.summary;
            await downloadPeriodStatement({
                ...range, currency: data.currency, credit: totalCredit, payment: totalPayment, net: netBalance,
                lines: [...entries].reverse().map((e) => ({ date: e.date, amount: e.amount, customer: e.customer?.name || '-', type: isPayment(e.type) ? 'Payment' : 'Credit', description: `${e.description || '-'}${e.reversedBy ? ' (undone)' : ''}` })),
            });
        } catch {
            toast.error('Could not prepare the PDF. Try again.');
        } finally {
            setSaving(false);
        }
    };
    const choose = (p: Preset) => { setPreset(p); if (p !== 'custom') setRange(presetRange(p)); };
    const s = data?.report.summary;

    return (
        <div className="mx-auto max-w-[1240px] space-y-4">
            <div className="flex items-center justify-between gap-3">
                <h1 className={pageTitle}>Reports</h1>
                <button type="button" onClick={download} disabled={saving || !entries.length} className={softBtn}><Download className="h-4 w-4" aria-hidden="true" /> {saving ? 'Preparing…' : 'Download PDF'}</button>
            </div>
            <Pills label="Period" value={preset} onChange={choose} options={PRESETS} />
            {preset === 'custom' ? (
                <div className="flex flex-wrap gap-3 text-sm text-slate-600">
                    <label className="flex items-center gap-2">From <input type="date" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} className={`${fieldCls} !w-auto`} /></label>
                    <label className="flex items-center gap-2">To <input type="date" value={range.to} min={range.from} max={getLocalDateInputValue()} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} className={`${fieldCls} !w-auto`} /></label>
                </div>
            ) : <p className="px-1 text-sm text-slate-500">{formatDay(range.from)}{range.from !== range.to && ` – ${formatDay(range.to)}`}</p>}

            {error?.key === key ? <LoadError message={error.message} onRetry={load} /> : !data || !s ? <Spinner /> : (
                <div className="grid gap-5 lg:grid-cols-2">
                    <div className="min-w-0 space-y-5">
                        <Hero label="Credit less collections" value={signed(s.netBalance)} pill={<HeroPill>{s.count} {s.count === 1 ? 'entry' : 'entries'}</HeroPill>}
                            figures={[{ label: 'Credit given', value: money(s.totalCredit), tone: HERO_CREDIT }, { label: 'Collected', value: money(s.totalPayment), tone: HERO_PAYMENT }]} />
                        <ul className="panel rows">
                            <Row href="/dashboard/expenses" chevron leading={<IconTile icon={Wallet} />} title="Expenses" sub={data.expenses ? `${data.expenses.summary.count} in this period` : 'Could not load'}
                                trailing={data.expenses && <span className="shrink-0 text-[15px] font-bold tabular-nums text-ink dark:text-white">{formatMoney(new Money(data.expenses.summary.totalMinor, data.expenses.currency).toMajor(), data.expenses.currency)}</span>} />
                            <li className="flex min-h-[60px] items-center gap-3 px-4 py-2.5">
                                <IconTile icon={ArrowLeftRight} />
                                <div className="min-w-0 flex-1"><p className="text-[15px] font-semibold text-ink dark:text-white">Compare periods</p><p className="text-[13px] text-slate-500" aria-live="polite">{compared?.key === key ? compared.text : 'Against the days just before'}</p></div>
                                <button type="button" onClick={compare} disabled={comparing} className="rounded-xl px-3 text-sm font-semibold text-brand-strong hover:bg-brand-soft disabled:opacity-50">{comparing ? 'Loading…' : 'Compare'}</button>
                            </li>
                        </ul>
                        {days.length > 0 && range.from !== range.to && <section>
                            <SectionHeader title="By day · latest 14 days with entries" />
                            <div className="panel space-y-5 p-5"><Legend items={[{ label: 'Credit given', kind: 'credit' }, { label: 'Collected', kind: 'payment' }]} /><DayBars days={days} money={money} /></div>
                        </section>}
                    </div>
                    <div className="min-w-0">
                        {entries.length !== s.count && <p className="mb-3 text-sm text-slate-600">Undone entries and their reversals stay in history. Both are excluded from activity totals.</p>}
                        {entries.length ? <DayGroups entries={entries}>{(e) => <EntryRow key={e.id} entry={e} money={money} onOpen={(id) => router.push(`/dashboard/customers/${encodeURIComponent(id)}`)} />}</DayGroups>
                            : <div className="panel"><EmptyState icon={BarChart3} title="No entries in this period" body="Pick a different date range." /></div>}
                    </div>
                </div>
            )}
        </div>
    );
}
