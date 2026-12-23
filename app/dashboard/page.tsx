'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownLeft, ArrowUpRight, Boxes, CalendarCheck2, Check, Eye, EyeOff, FileText, QrCode, Truck, UserPlus, Wallet } from 'lucide-react';
import { Avatar, BRAND_TILE, Chip, DayBars, DueChip, EntryRow, HERO_CREDIT, HERO_PAYMENT, Hero, HeroPill, IconTile, Legend, LoadError, RoundAction, Row, SectionHeader, Spinner, entryTime, dayLabel, pageTitle, type LedgerEntry } from '@/components/dashboard/ui';
import { useQuickAdd } from '@/contexts/quick-add-context';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { api } from '@/lib/client/api';
import { formatMoney } from '@/lib/client/reminder';
import { getDeviceTimeHeaders, getLocalDateInputValue } from '@/lib/client-time';
import { sumMoney } from '@/lib/ledger/balances';
import { Money } from '@/lib/accounting/money';
import type { DashboardCustomerSummary } from '@/app/api/vendor/dashboard/route';

type Owing = DashboardCustomerSummary['topOwing'][number];
type Supplier = { id: string; currentPayable: number };
type Dash = { totalCustomers: number; week: { date: string; credit: number; payment: number }[]; customerSummary: DashboardCustomerSummary; highRiskCustomers: Owing[]; todaysActivity: { credits: number; payments: number; count: number } };
type Loaded = { profile: any; dash: Dash; suppliers: Supplier[] | null; entries: LedgerEntry[] | null; lowStock: number | null; hasCustomer: boolean };

const HIDE_KEY = 'kada:hide-amounts';
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;
/** The last seven local days, oldest first. */
const lastWeek = () => Array.from({ length: 7 }, (_, i) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - 6 + i); return d; });

/** Home: what is owed to you, today, the week, and who needs attention. */
export default function DashboardHome() {
    const router = useRouter();
    const { refreshTrigger } = useDataRefresh();
    const { addEntry, addCustomer } = useQuickAdd();
    const [data, setData] = useState<Loaded | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [hidden, setHidden] = useState(false);

    useEffect(() => { setHidden(localStorage.getItem(HIDE_KEY) === '1'); }, []);
    const toggleHidden = () => { localStorage.setItem(HIDE_KEY, hidden ? '0' : '1'); setHidden(!hidden); };

    const request = useRef(0);
    const load = useCallback(async () => {
        const current = ++request.current;
        try {
            const [profile, dash, suppliers, entries, items] = await Promise.all([
                api('/api/vendor/profile'), api<Dash>('/api/vendor/dashboard?view=home&week=1', { headers: getDeviceTimeHeaders() }),
                api<Supplier[]>('/api/suppliers').catch(() => null),
                api<LedgerEntry[]>('/api/transactions?limit=8').catch(() => null),
                api<{ lowStock: boolean }[]>('/api/items').catch(() => null),
            ]);
            if (current !== request.current) return;
            setData({ profile, dash, suppliers, entries, lowStock: items?.filter((i) => i.lowStock).length ?? null, hasCustomer: dash.totalCustomers > 0 });
            setError(null);
        } catch (err) {
            if (request.current === current) setError(err instanceof Error ? err.message : 'Could not load your dashboard');
        }
    }, []);
    useEffect(() => { load(); return () => { request.current++; }; }, [load, refreshTrigger]);

    const week = data?.dash.week;
    const days = useMemo(() => lastWeek().map((d, i) => {
        const key = getLocalDateInputValue(d);
        const t = week?.find((e) => e.date === key) ?? { credit: 0, payment: 0 };
        return { key, title: dayLabel(d), label: d.toLocaleDateString(undefined, { weekday: 'short' }), now: i === 6, credit: t.credit, payment: t.payment };
    }), [week]);

    if (error) return <LoadError message={error} onRetry={load} />;
    if (!data) return <Spinner />;

    const { profile, dash, suppliers, entries, lowStock } = data;
    const currency = profile.currency || 'INR';
    const money = (n: number) => formatMoney(n, currency);
    const shown = (n: number) => (hidden ? '••••••' : money(n));
    const major = (minor: string) => new Money(minor, currency).toMajor();
    const { receivableMinor, advancesMinor, owingCount, overdueCount, overdueByBalance } = dash.customerSummary;
    const payables = (suppliers ?? []).map((s) => Number(s.currentPayable || 0)).filter((x) => x > 0);
    const late = new Set(overdueByBalance.map((c) => c.id));
    const today = getLocalDateInputValue();
    const attention = dash.highRiskCustomers.filter((c) => !late.has(c.id) && !(c.dueDate && c.dueDate < today)).slice(0, 5);
    const hour = new Date().getHours();
    const open = (id: string) => router.push(`/dashboard/customers/${encodeURIComponent(id)}`);
    const isNew = entries?.length === 0;

    const owingRow = (c: Owing, chip: React.ReactNode) => (
        <Row key={c.id} onClick={() => open(c.id)} leading={<Avatar name={c.name} />} title={c.name || c.phoneNumber || 'Customer'} sub={<span className="mt-0.5 block">{chip}</span>}
            trailing={<span className="shrink-0 text-[15px] font-bold tabular-nums text-red-600">{shown(c.balance)}</span>} />
    );

    return (
        <div className="mx-auto max-w-[1240px]">
            <header className="mb-4">
                <p className="text-sm text-slate-500">{hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'}</p>
                <h1 className={`${pageTitle} break-words`}>{profile.businessName}</h1>
            </header>

            <div className="grid gap-5 lg:grid-cols-2 xl:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)]">
                <div className="min-w-0 space-y-5">
                    <Hero label="Total to collect" value={shown(major(receivableMinor))}
                        trailing={<button type="button" onClick={toggleHidden} aria-pressed={hidden} aria-label={hidden ? "Show amounts" : "Hide amounts"} title={hidden ? 'Show amounts' : 'Hide amounts'} className="-mr-2 -mt-2 grid h-11 w-11 place-items-center rounded-full text-white/75 hover:bg-white/10">{hidden ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>}
                        pill={<HeroPill>{owingCount ? plural(owingCount, 'customer') : 'Nobody owes you right now'}{major(advancesMinor) > 0 && ` · ${shown(major(advancesMinor))} in advances`}</HeroPill>}
                        figures={[
                            { label: 'Given today', value: shown(dash.todaysActivity.credits), tone: HERO_CREDIT },
                            { label: 'Collected today', value: shown(dash.todaysActivity.payments), tone: HERO_PAYMENT },
                        ]} />

                    <nav aria-label="Quick actions" className="grid grid-cols-4 gap-2">
                        <RoundAction icon={ArrowUpRight} label="Credit" tone="text-red-600" onClick={() => addEntry('CREDIT')} />
                        <RoundAction icon={ArrowDownLeft} label="Payment" tone="text-emerald-600" onClick={() => addEntry('PAYMENT')} />
                        <RoundAction icon={UserPlus} label="Customer" onClick={addCustomer} />
                        <RoundAction icon={FileText} label="Invoice" href="/dashboard/invoices/new" />
                    </nav>

                    {isNew ? (
                        <section>
                            <SectionHeader title="Start your ledger" />
                            <ul className="panel rows">
                                <Step icon={UserPlus} title="Add a customer" body="A name is enough to begin" done={data.hasCustomer} onClick={addCustomer} />
                                <Step icon={ArrowUpRight} title="Record your first credit" body="What they took and have not paid for" onClick={() => addEntry('CREDIT')} />
                                {currency === 'INR' && <Step icon={QrCode} title="Add your UPI ID" body="Reminders then carry a payment link" done={!!profile.upiId} href="/dashboard/settings" />}
                            </ul>
                        </section>
                    ) : <>
                        {week && <section>
                            <SectionHeader title="Last 7 days"><Link href="/dashboard/analytics" className={linkCls}>Reports</Link></SectionHeader>
                            <div className="panel space-y-5 p-5"><Legend items={[{ label: 'Credit given', kind: 'credit' }, { label: 'Collected', kind: 'payment' }]} /><DayBars days={days} money={shown} /></div>
                        </section>}
                        <section>
                            <SectionHeader title="Recent entries"><Link href="/dashboard/transactions" className={linkCls}>See all</Link></SectionHeader>
                            {entries ? <ul className="panel rows">{entries.slice(0, 8).map((e) => <EntryRow key={e.id} entry={hidden ? { ...e, description: null } : e} money={shown} onOpen={open} when={dayLabel(e.date) === 'Today' ? entryTime(e.date) : dayLabel(e.date)} />)}</ul>
                                : <LoadError message="Could not load your entries." onRetry={load} />}
                        </section>
                    </>}
                </div>

                <div className="min-w-0 space-y-5">
                    <ul className="panel rows">
                        <Row chevron href="/dashboard/collections" leading={<IconTile icon={CalendarCheck2} tone={overdueCount ? 'bg-red-600/10 text-red-600' : BRAND_TILE} />} title="Collections" sub={overdueCount ? `${overdueCount} overdue` : 'Nobody is overdue'} />
                        <Row chevron href="/dashboard/suppliers" leading={<IconTile icon={Truck} tone="bg-amber-600/10 text-amber-600" />} title="You owe suppliers" sub={suppliers === null ? 'Balance unavailable' : payables.length ? plural(payables.length, 'supplier') : 'Nothing to pay'}
                            trailing={payables.length > 0 && <span className="shrink-0 text-[15px] font-bold tabular-nums text-amber-600">{shown(sumMoney(payables, currency))}</span>} />
                        <Row chevron href="/dashboard/expenses" leading={<IconTile icon={Wallet} />} title="Expenses" sub="Rent, salaries, bills and more" />
                        {lowStock !== null && lowStock > 0 && <Row chevron href="/dashboard/inventory" leading={<IconTile icon={Boxes} tone="bg-amber-600/10 text-amber-600" />} title="Low stock" sub={`${plural(lowStock, 'item')} to reorder`} />}
                    </ul>
                    {(suppliers === null || lowStock === null) && <LoadError message={`Could not load ${[!suppliers && 'supplier balances', lowStock === null && 'stock alerts'].filter(Boolean).join(' and ')}.`} onRetry={load} />}
                    {overdueByBalance.length > 0 && <section>
                        <SectionHeader title="Overdue" count={overdueCount} />
                        <ul className="panel rows">{overdueByBalance.map((c) => owingRow(c, <DueChip date={c.dueDate} />))}</ul>
                    </section>}
                    {attention.length > 0 && <section>
                        <SectionHeader title="Needs attention" />
                        <ul className="panel rows">{attention.map((c) => owingRow(c, <Chip tone="warn">{c.creditLimit && c.balance > c.creditLimit ? `Over credit limit of ${shown(c.creditLimit)}` : 'High balance'}</Chip>))}</ul>
                    </section>}
                </div>
            </div>
        </div>
    );
}

const linkCls = 'flex min-h-11 items-center rounded-xl px-3 text-[13px] font-semibold text-brand-strong hover:bg-brand-soft';

function Step({ icon, title, body, done, href, onClick }: { icon: React.ElementType; title: string; body: string; done?: boolean; href?: string; onClick?: () => void }) {
    return <Row leading={<IconTile icon={done ? Check : icon} tone={done ? 'bg-emerald-600/10 text-emerald-600' : BRAND_TILE} />} title={title} sub={done ? 'Done' : body} chevron={!done} href={done ? undefined : href} onClick={done ? undefined : onClick} />;
}
