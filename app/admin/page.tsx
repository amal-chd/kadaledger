'use client';

import Link from 'next/link';
import { AlertTriangle, ArrowRight, BellRing, Clock, RefreshCw, Store, TrendingUp, Users, Wallet } from 'lucide-react';
import {
    ago, BarChart, Button, Card, CardHeader, date, EmptyState, ErrorState, money, num, PageHeader, PLAN_LABEL, PlanBadge, Skeleton, Stat, useAdminData,
} from '@/components/admin/ui';
import { auditText } from '@/components/admin/audit-text';

type Stats = {
    dataSource: string;
    generatedAt: string;
    overview: {
        totalVendors: number; newVendors: number; newPrevWeek: number; totalCustomers: number; withCustomers: number;
        activeToday: number; activeWeek: number; entriesToday: number; activePaid: number; activeTrials: number; activeFree: number;
        converted: number; suspended: number; freeAtLimit: number; limitedFree: number;
        byCurrency: { currency: string; totalPending: number; todaysVolume: number; weekVolume: number }[];
    };
    planMix: Record<string, number>;
    revenue: { mrr: number; arr: number; currency: string; paymentsLast30: number; last30: { currency: string; amount: number }[] };
    signupsByDay: { date: string; count: number }[];
    attention: {
        trialsEnding: { id: string; businessName: string; phoneNumber: string; endDate: string }[]; trialsEndingCount: number;
        paidExpiring: { id: string; businessName: string; planType: string; endDate: string }[]; paidExpiringCount: number;
    };
    push: { totalCampaigns: number; sentCount: number; failedCount: number; activeDevices: number };
    recentVendors: { id: string; businessName: string; phoneNumber: string | null; createdAt: string; planType: string }[];
    recentAudit: Record<string, unknown>[];
};

const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : '—');

export default function AdminOverview() {
    const { data, error, loading, reload } = useAdminData<Stats>('/api/admin/stats');
    const o = data?.overview;
    const delta = o ? o.newVendors - o.newPrevWeek : 0;
    const signups30 = data?.signupsByDay.reduce((s, d) => s + d.count, 0) ?? 0;

    return (
        <>
            <PageHeader
                title="Overview"
                description={data ? `Updated ${ago(data.generatedAt)} · ${data.dataSource === 'emulator' ? 'local test data' : 'live data'}` : 'How Kada Ledger is doing today'}
                actions={<Button onClick={reload} loading={loading && Boolean(data)} icon={<RefreshCw className="h-4 w-4" aria-hidden />}>Refresh</Button>}
            />
            {error && <div className="mb-6"><ErrorState message={error} onRetry={reload} /></div>}

            {/* Headline numbers */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {!o ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[112px] rounded-xl" />) : (
                    <>
                        <Stat
                            label="Shops" href="/admin/vendors" icon={<Store className="h-4 w-4" />} value={num(o.totalVendors)}
                            hint={<span><b className="font-medium text-slate-700">+{num(o.newVendors)}</b> this week{' '}
                                <span className={delta >= 0 ? 'text-emerald-700' : 'text-red-700'}>({delta >= 0 ? '+' : ''}{delta} vs last week)</span></span>}
                        />
                        <Stat
                            label="Paying shops" href="/admin/vendors?segment=PAID" icon={<TrendingUp className="h-4 w-4" />} value={num(o.activePaid)}
                            hint={`${pct(o.activePaid, o.totalVendors)} of all shops · ${num(o.converted)} converted from trial`}
                        />
                        <Stat
                            label="Monthly recurring revenue" href="/admin/revenue" icon={<Wallet className="h-4 w-4" />}
                            value={money(data!.revenue.mrr, data!.revenue.currency, true)}
                            hint={`${money(data!.revenue.arr, data!.revenue.currency, true)} a year at list price`}
                        />
                        <Stat
                            label="Active today" icon={<Users className="h-4 w-4" />} value={num(o.activeToday)}
                            hint={`${num(o.entriesToday)} entries today · ${num(o.activeWeek)} shops this week`}
                        />
                    </>
                )}
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-3">
                {/* Signups */}
                <Card className="xl:col-span-2">
                    <CardHeader title="New shops" description={data ? `${num(signups30)} in the last 30 days` : 'Last 30 days'} />
                    {!data ? <Skeleton className="h-[260px]" /> : (
                        <BarChart
                            height={236}
                            label="New shops per day, last 30 days"
                            data={data.signupsByDay.map(d => ({
                                key: d.date, value: d.count,
                                label: new Date(`${d.date}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }),
                            }))}
                        />
                    )}
                </Card>

                {/* Plan mix */}
                <Card>
                    <CardHeader title="Plan mix" description={o ? `${num(o.totalVendors)} shops` : undefined} action={<Link href="/admin/plans" className="text-[13px] font-medium text-[#a8431f] hover:underline">Pricing</Link>} />
                    {!data ? <Skeleton className="h-[164px]" /> : (
                        <ul className="space-y-3">
                            {(['MONTHLY', 'YEARLY', 'LIFETIME', 'TRIAL', 'FREE'] as const).map(p => {
                                const n = data.planMix[p] ?? 0;
                                return (
                                    <li key={p}>
                                        <Link href={`/admin/vendors?plan=${p}`} className="group block">
                                            <div className="mb-1 flex items-center justify-between text-[13px]">
                                                <span className="text-slate-700 group-hover:text-slate-900">{PLAN_LABEL[p]}</span>
                                                <span className="tabular-nums text-slate-500"><b className="font-medium text-slate-900">{num(n)}</b> · {pct(n, o!.totalVendors)}</span>
                                            </div>
                                            <div className="h-2 rounded-full bg-slate-100">
                                                <div className="h-2 rounded-full bg-[#c4532b] transition-[width]" style={{ width: `${o!.totalVendors ? Math.max(n ? 2 : 0, (n / o!.totalVendors) * 100) : 0}%` }} />
                                            </div>
                                        </Link>
                                    </li>
                                );
                            })}
                        </ul>
                    )}
                </Card>
            </div>

            {/* Needs attention */}
            <div className="mt-6 grid gap-6 lg:grid-cols-2">
                <Card>
                    <CardHeader
                        title="Trials ending in 3 days"
                        description="Good moment to reach out"
                        action={data && data.attention.trialsEndingCount > 0 && <Link href="/admin/vendors?segment=TRIAL_ENDING" className="text-[13px] font-medium text-[#a8431f] hover:underline">View all {data.attention.trialsEndingCount}</Link>}
                    />
                    <AttentionList loading={!data} empty="No trials end in the next 3 days." rows={data?.attention.trialsEnding.map(t => ({
                        id: t.id, name: t.businessName, meta: t.phoneNumber, right: <span className="text-amber-700">{ago(t.endDate)}</span>,
                    }))} />
                </Card>
                <Card>
                    <CardHeader
                        title="Paid plans ending in 7 days"
                        description="Renewals at risk"
                        action={data && data.attention.paidExpiringCount > 0 && <Link href="/admin/vendors?segment=EXPIRING" className="text-[13px] font-medium text-[#a8431f] hover:underline">View all {data.attention.paidExpiringCount}</Link>}
                    />
                    <AttentionList loading={!data} empty="No paid plans end in the next 7 days." rows={data?.attention.paidExpiring.map(t => ({
                        id: t.id, name: t.businessName, meta: PLAN_LABEL[t.planType] ?? t.planType, right: <span className="text-amber-700">{ago(t.endDate)}</span>,
                    }))} />
                </Card>
            </div>

            {/* Health signals */}
            <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
                {!o ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[100px] rounded-xl" />) : (
                    <>
                        <Stat label="On trial" href="/admin/vendors?plan=TRIAL" value={num(o.activeTrials)} hint={`${num(data!.attention.trialsEndingCount)} end within 3 days`} />
                        <Stat label="Free shops at invoice limit" value={num(o.freeAtLimit)} tone={o.freeAtLimit ? 'warn' : undefined}
                            hint={`${num(o.limitedFree)} free shops have limits now`} />
                        <Stat label="Suspended" href="/admin/vendors?segment=SUSPENDED" value={num(o.suspended)} tone={o.suspended ? 'bad' : undefined} hint="Cannot sign in" />
                        <Stat label="Customers in all ledgers" value={num(o.totalCustomers)} hint={`${num(o.withCustomers)} shops have added customers`} />
                    </>
                )}
            </div>

            <div className="mt-6 grid gap-6 xl:grid-cols-3">
                {/* Money in ledgers */}
                <Card>
                    <CardHeader title="Money in shop ledgers" description="What customers owe the shops, by currency" />
                    {!o ? <Skeleton className="h-24" /> : o.byCurrency.length === 0 ? <EmptyState title="No balances yet" /> : (
                        <dl className="divide-y divide-slate-100">
                            {o.byCurrency.map(c => (
                                <div key={c.currency} className="py-3 first:pt-0 last:pb-0">
                                    <dt className="text-xs font-medium text-slate-500">{c.currency}</dt>
                                    <dd className="mt-1 grid grid-cols-3 gap-2 text-sm">
                                        <span><span className="block text-[11px] text-slate-500">To collect</span><b className="font-semibold tabular-nums text-slate-900">{money(c.totalPending, c.currency, true)}</b></span>
                                        <span><span className="block text-[11px] text-slate-500">Today</span><span className="tabular-nums">{money(c.todaysVolume, c.currency, true)}</span></span>
                                        <span><span className="block text-[11px] text-slate-500">7 days</span><span className="tabular-nums">{money(c.weekVolume, c.currency, true)}</span></span>
                                    </dd>
                                </div>
                            ))}
                        </dl>
                    )}
                </Card>

                {/* Recent signups */}
                <Card padded={false}>
                    <div className="p-5 pb-0"><CardHeader title="Latest shops" action={<Link href="/admin/vendors" className="text-[13px] font-medium text-[#a8431f] hover:underline">All shops</Link>} /></div>
                    {!data ? <div className="space-y-3 p-5 pt-0">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div> : (
                        <ul className="divide-y divide-slate-100">
                            {data.recentVendors.map(v => (
                                <li key={v.id}>
                                    <Link href={`/admin/vendors/${v.id}`} className="flex items-center gap-3 px-5 py-2.5 hover:bg-slate-50">
                                        <div className="min-w-0 flex-1">
                                            <p className="truncate text-sm font-medium text-slate-900">{v.businessName}</p>
                                            <p className="truncate text-xs text-slate-500">{v.phoneNumber || 'No phone'} · {date(v.createdAt)}</p>
                                        </div>
                                        <PlanBadge plan={v.planType} />
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    )}
                </Card>

                {/* Admin activity + push */}
                <Card padded={false}>
                    <div className="p-5 pb-0"><CardHeader title="Recent admin changes" action={<Link href="/admin/audit" className="text-[13px] font-medium text-[#a8431f] hover:underline">Activity log</Link>} /></div>
                    {!data ? <div className="space-y-3 p-5 pt-0">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-9" />)}</div>
                        : data.recentAudit.length === 0 ? <EmptyState title="No admin changes yet" description="Plan, status and settings changes show up here." /> : (
                            <ul className="divide-y divide-slate-100">
                                {data.recentAudit.slice(0, 5).map(a => (
                                    <li key={String(a.id)} className="flex items-start gap-3 px-5 py-2.5">
                                        <Clock className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-400" aria-hidden />
                                        <div className="min-w-0 flex-1 text-[13px]">
                                            <p className="text-slate-800">{auditText(a)}</p>
                                            <p className="text-xs text-slate-500">{ago(a.createdAt)}</p>
                                        </div>
                                    </li>
                                ))}
                            </ul>
                        )}
                    {data && (
                        <Link href="/admin/notifications" className="flex items-center gap-3 border-t border-slate-100 px-5 py-3 text-[13px] text-slate-600 hover:bg-slate-50">
                            <BellRing className="h-4 w-4 text-slate-400" aria-hidden />
                            <span className="flex-1">{num(data.push.activeDevices)} devices can get push · {num(data.push.totalCampaigns)} campaigns sent</span>
                            <ArrowRight className="h-4 w-4 text-slate-400" aria-hidden />
                        </Link>
                    )}
                </Card>
            </div>
        </>
    );
}

function AttentionList({ rows, loading, empty }: { rows?: { id: string; name: string; meta: string; right: React.ReactNode }[]; loading: boolean; empty: string }) {
    if (loading) return <div className="space-y-2">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>;
    if (!rows?.length) return <p className="flex items-center gap-2 rounded-lg bg-slate-50 px-3 py-3 text-[13px] text-slate-500"><AlertTriangle className="h-4 w-4 text-slate-300" aria-hidden />{empty}</p>;
    return (
        <ul className="-mx-2 divide-y divide-slate-100">
            {rows.map(r => (
                <li key={r.id}>
                    <Link href={`/admin/vendors/${r.id}`} className="flex items-center gap-3 rounded-lg px-2 py-2 hover:bg-slate-50">
                        <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-slate-900">{r.name}</p>
                            <p className="truncate text-xs text-slate-500">{r.meta}</p>
                        </div>
                        <span className="text-[13px] tabular-nums">{r.right}</span>
                    </Link>
                </li>
            ))}
        </ul>
    );
}
