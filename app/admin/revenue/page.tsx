'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Download, RefreshCw } from 'lucide-react';
import { toCsv } from '@/lib/backup/format';
import {
    ago, Badge, BarChart, Button, Card, CardHeader, cx, date, EmptyState, ErrorState, money, num, PageHeader, PLAN_LABEL, Skeleton, Stat,
    Tabs, td, th, useAdminData,
} from '@/components/admin/ui';

type Revenue = {
    summary: {
        mrr: number; arr: number; currency: string; active: Record<string, number>; lifetimeValue: number;
        prices: Record<string, number>; refunds: { currency: string; amount: number }[];
    };
    monthly: { month: string; totals: { currency: string; amount: number }[] }[];
    renewals: { id: string; businessName: string; planType: string; endDate: string }[];
    payments: { id: string; vendorId: string; vendorName: string; interval: string | null; status: string | null; paidAt: string; currency: string; amount: number; refunded: number }[];
    storePurchases: { id: string; vendorId: string | null; vendorName: string; source: string | null; planType: string | null; status: string | null; endDate: string | null; autoRenews: boolean | null; checkedAt: string | null; superseded: boolean }[];
};

const STORE: Record<string, string> = { APP_STORE: 'App Store', PLAY_STORE: 'Google Play' };

export default function RevenuePage() {
    const { data, error, loading, reload } = useAdminData<Revenue>('/api/admin/revenue');
    const [tab, setTab] = useState<'web' | 'store' | 'renewals'>('web');
    const s = data?.summary;
    const inr = (m: Revenue['monthly'][number]) => m.totals.find(t => t.currency === 'INR')?.amount ?? 0;
    const thisMonth = data ? inr(data.monthly[data.monthly.length - 1]) : 0;
    const lastMonth = data ? inr(data.monthly[data.monthly.length - 2]) : 0;
    const paidCount = s ? s.active.MONTHLY + s.active.YEARLY + s.active.LIFETIME : 0;

    const exportCsv = () => {
        if (!data) return;
        const csv = toCsv(['Payment ID', 'Shop ID', 'Shop', 'Plan', 'Status', 'Paid at', 'Currency', 'Amount', 'Refunded'],
            data.payments.map(p => [p.id, p.vendorId, p.vendorName, p.interval, p.status, p.paidAt, p.currency, p.amount, p.refunded]));
        const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        Object.assign(document.createElement('a'), { href: url, download: `kada-web-payments-${new Date().toISOString().slice(0, 10)}.csv` }).click();
        URL.revokeObjectURL(url);
    };

    return (
        <>
            <PageHeader
                title="Revenue"
                description="Subscription income from web checkout, and the paid plans shops hold right now."
                actions={<>
                    <Button onClick={exportCsv} disabled={!data?.payments.length} icon={<Download className="h-4 w-4" aria-hidden />}>Export payments</Button>
                    <Button onClick={reload} loading={loading && Boolean(data)} icon={<RefreshCw className="h-4 w-4" aria-hidden />}>Refresh</Button>
                </>}
            />
            {error && <div className="mb-4"><ErrorState message={error} onRetry={reload} /></div>}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {!s ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[112px] rounded-xl" />) : (
                    <>
                        <Stat label="Monthly recurring revenue" value={money(s.mrr, s.currency)} hint={`${num(s.active.MONTHLY)} monthly × ${money(s.prices.MONTHLY)} + ${num(s.active.YEARLY)} yearly ÷ 12`} />
                        <Stat label="Annual run rate" value={money(s.arr, s.currency, true)} hint="MRR × 12, at today's list prices" />
                        <Stat label="Web income this month" value={money(thisMonth, 'INR')}
                            hint={lastMonth ? <span className={thisMonth >= lastMonth ? 'text-emerald-700' : 'text-red-700'}>{thisMonth >= lastMonth ? '▲' : '▼'} {money(Math.abs(thisMonth - lastMonth))} vs last month</span> : 'After refunds'} />
                        <Stat label="Paying shops" href="/admin/vendors?segment=PAID" value={num(paidCount)}
                            hint={`${num(s.active.MONTHLY)} monthly · ${num(s.active.YEARLY)} yearly · ${num(s.active.LIFETIME)} lifetime`} />
                    </>
                )}
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-3">
                <Card className="xl:col-span-2">
                    <CardHeader title="Web income by month" description="Paid web checkouts in rupees, after refunds. Store income is paid out by Apple and Google." />
                    {!data ? <Skeleton className="h-[180px]" /> : (
                        <BarChart
                            height={180} label="Web income by month" format={n => money(n, 'INR', true)}
                            data={data.monthly.map(m => ({ key: m.month, value: inr(m), label: new Date(`${m.month}-01T00:00:00`).toLocaleDateString('en-IN', { month: 'short', year: 'numeric' }) }))}
                        />
                    )}
                </Card>
                <Card>
                    <CardHeader title="Paid plans held now" />
                    {!s ? <Skeleton className="h-[180px]" /> : (
                        <dl className="divide-y divide-slate-100">
                            {(['MONTHLY', 'YEARLY', 'LIFETIME'] as const).map(p => (
                                <div key={p} className="flex items-center justify-between py-2.5 text-sm">
                                    <dt className="text-slate-600">{PLAN_LABEL[p]} <span className="text-xs text-slate-400">· {money(s.prices[p])}</span></dt>
                                    <dd className="font-semibold tabular-nums text-slate-900">{num(s.active[p])}</dd>
                                </div>
                            ))}
                            <div className="flex items-center justify-between py-2.5 text-sm">
                                <dt className="text-slate-600">Refunded to date</dt>
                                <dd className="tabular-nums text-slate-900">{s.refunds.length ? s.refunds.map(r => money(r.amount, r.currency)).join(' · ') : '—'}</dd>
                            </div>
                        </dl>
                    )}
                </Card>
            </div>

            <div className="mt-6">
                <Tabs label="Revenue records" value={tab} onChange={setTab} items={[
                    { value: 'web', label: 'Web payments', count: data?.payments.length },
                    { value: 'store', label: 'Store subscriptions', count: data?.storePurchases.length },
                    { value: 'renewals', label: 'Ending in 30 days', count: data?.renewals.length },
                ]} />
                <Card padded={false} className="mt-4 overflow-hidden">
                    {!data ? <div className="space-y-3 p-5">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-8" />)}</div> : (
                        <div className="overflow-x-auto">
                            {tab === 'web' ? (data.payments.length === 0 ? <EmptyState title="No web payments yet" description="Payments made through web checkout show up here." /> : (
                                <table className="min-w-full divide-y divide-slate-200">
                                    <thead className="bg-slate-50"><tr>{['Paid', 'Shop', 'Plan', 'Status', 'Amount'].map((h, i) => <th key={h} className={cx(th, i === 4 && 'text-right')}>{h}</th>)}</tr></thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {data.payments.map(p => (
                                            <tr key={p.id} className="hover:bg-slate-50">
                                                <td className={cx(td, 'text-slate-500')}>{date(p.paidAt, true)}</td>
                                                <td className={td}><Link href={`/admin/vendors/${p.vendorId}`} className="font-medium text-slate-900 hover:text-[#a8431f]">{p.vendorName}</Link></td>
                                                <td className={td}>{p.interval === 'month' ? 'Monthly' : p.interval === 'year' ? 'Yearly' : p.interval === 'lifetime' ? 'Lifetime' : '—'}</td>
                                                <td className={td}><Badge tone={p.status === 'PAID' ? 'green' : p.status === 'REFUNDED' ? 'red' : 'neutral'}>{(p.status ?? '—').toLowerCase()}</Badge></td>
                                                <td className={cx(td, 'text-right tabular-nums font-medium')}>
                                                    {money(p.amount, p.currency, false, true)}
                                                    {p.refunded > 0 && <span className="block text-xs font-normal text-red-700">−{money(p.refunded, p.currency, false, true)} refunded</span>}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )) : tab === 'store' ? (data.storePurchases.length === 0 ? <EmptyState title="No store subscriptions yet" description="App Store and Google Play purchases show up once they are verified." /> : (
                                <table className="min-w-full divide-y divide-slate-200">
                                    <thead className="bg-slate-50"><tr>{['Store', 'Shop', 'Plan', 'Status', 'Ends', 'Auto-renews', 'Checked'].map(h => <th key={h} className={th}>{h}</th>)}</tr></thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {data.storePurchases.map(p => (
                                            <tr key={p.id} className="hover:bg-slate-50">
                                                <td className={td}>{STORE[p.source ?? ''] ?? p.source ?? '—'}</td>
                                                <td className={td}>{p.vendorId ? <Link href={`/admin/vendors/${p.vendorId}`} className="font-medium text-slate-900 hover:text-[#a8431f]">{p.vendorName}</Link> : <span className="text-slate-400">{p.vendorName}</span>}</td>
                                                <td className={td}>{PLAN_LABEL[p.planType ?? ''] ?? p.planType ?? '—'}</td>
                                                <td className={td}><span className="flex gap-1"><Badge tone={p.status === 'ACTIVE' ? 'green' : 'neutral'}>{(p.status ?? '—').toLowerCase()}</Badge>{p.superseded && <Badge>replaced</Badge>}</span></td>
                                                <td className={td}>{p.planType === 'LIFETIME' ? 'Never' : date(p.endDate)}</td>
                                                <td className={td}>{p.autoRenews == null ? '—' : p.autoRenews ? 'Yes' : <span className="text-amber-700">No</span>}</td>
                                                <td className={cx(td, 'text-slate-500')}>{ago(p.checkedAt)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            )) : (data.renewals.length === 0 ? <EmptyState title="No paid plans end in the next 30 days" /> : (
                                <table className="min-w-full divide-y divide-slate-200">
                                    <thead className="bg-slate-50"><tr>{['Shop', 'Plan', 'Ends', ''].map((h, i) => <th key={i} className={th}>{h}</th>)}</tr></thead>
                                    <tbody className="divide-y divide-slate-100">
                                        {data.renewals.map(r => (
                                            <tr key={r.id} className="hover:bg-slate-50">
                                                <td className={td}><Link href={`/admin/vendors/${r.id}`} className="font-medium text-slate-900 hover:text-[#a8431f]">{r.businessName}</Link></td>
                                                <td className={td}>{PLAN_LABEL[r.planType] ?? r.planType}</td>
                                                <td className={td}>{date(r.endDate)}</td>
                                                <td className={cx(td, 'text-amber-700')}>{ago(r.endDate)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            ))}
                        </div>
                    )}
                </Card>
            </div>
        </>
    );
}
