'use client';

import { use, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import toast from 'react-hot-toast';
import { Ban, CheckCircle2, ExternalLink, Pencil, Smartphone, Trash2 } from 'lucide-react';
import {
    adminApi, ago, Badge, Button, Card, CardHeader, CopyButton, cx, date, EmptyState, ErrorState, Field, initials, inputClass, money, selectClass, num,
    PageHeader, PlanBadge, Skeleton, StatusBadge, Tabs, td, th, toDate, useAdminData, useConfirm,
} from '@/components/admin/ui';
import { auditText } from '@/components/admin/audit-text';
import { GRANT_COPY, GRANTABLE } from '@/components/admin/plan-copy';

type Detail = {
    id: string; businessName?: string; phoneNumber?: string; email?: string; language?: string; currency?: string; timezone?: string;
    gstin?: string; address?: string; businessType?: string; createdAt?: unknown; trialStartDate?: unknown; trialEndDate?: unknown;
    subscription: { planType: string; status: string; endDate?: unknown; startDate?: unknown; source?: string };
    signIn: { password: boolean; google: boolean; apple: boolean };
    customers: { id: string; name?: string; phoneNumber?: string; balance?: number; currentBalance?: number; createdAt?: unknown }[];
    transactions: { id: string; type: string; amount?: number; amountMinor?: string; description?: string; date?: unknown; customer?: { name?: string }; customerName?: string; reversedBy?: string; reversalOf?: string }[];
    invoices: { id: string; invoiceNumber?: string; customerName?: string; currency?: string; totalMinor: string; status?: string; issueDate?: string }[];
    payments: { id: string; interval?: string; status?: string; paidAt?: unknown; amountMinor?: string; currency?: string; amountRefundedMinor?: string; planId?: string }[];
    storePurchases: { id: string; source?: string; planType?: string; status?: string; endDate?: unknown; autoRenews?: boolean | null; checkedAt?: unknown; superseded?: boolean }[];
    audit: Record<string, unknown>[];
    devices: { id: string; platform?: string | null; appVersion?: string | null; updatedAt?: unknown }[];
    usage: { limited: boolean; unlimitedUntil: string | null; invoicesPerMonth: number; items: number; invoicesThisMonth: number; activeItems: number; month: string };
    lastActivityAt?: unknown;
    stats: { customerCount: number; supplierCount: number; transactionCount: number; invoiceCount: number; itemCount: number; totalPending: number };
};

type Tab = 'overview' | 'customers' | 'ledger' | 'invoices' | 'billing' | 'activity';

const minorToMajor = (minor: string | number | undefined, currency = 'INR') => Number(minor ?? 0) / (currency === 'KWD' || currency === 'BHD' || currency === 'OMR' ? 1000 : 100);

export default function VendorDetailPage({ params }: { params: Promise<{ id: string }> }) {
    const { id } = use(params);
    const router = useRouter();
    const confirm = useConfirm();
    const { data: v, error, loading, reload } = useAdminData<Detail>(`/api/admin/vendors/${encodeURIComponent(id)}`);
    const [tab, setTab] = useState<Tab>('overview');
    const [editing, setEditing] = useState(false);
    const [busy, setBusy] = useState(false);

    const patch = async (body: Record<string, unknown>, done: string) => {
        setBusy(true);
        try {
            await adminApi(`/api/admin/vendors/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(body) });
            toast.success(done);
            reload();
            return true;
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not save');
            return false;
        } finally {
            setBusy(false);
        }
    };

    const changePlan = async (plan: string) => {
        if (!v || !plan) return;
        if (await confirm({ title: `Change ${v.businessName || 'this shop'} to ${plan.toLowerCase()}?`, body: GRANT_COPY[plan], confirmLabel: 'Change plan' })) {
            await patch({ planType: plan }, `Plan changed to ${plan.toLowerCase()}`);
        }
    };

    const toggleStatus = async () => {
        if (!v) return;
        const suspending = v.subscription.status !== 'SUSPENDED';
        const ok = await confirm({
            title: suspending ? `Suspend ${v.businessName || 'this shop'}?` : `Reactivate ${v.businessName || 'this shop'}?`,
            body: suspending ? 'They are signed out on every device and cannot use Kada Ledger until you reactivate them. Nothing is deleted.' : 'They can sign in and use Kada Ledger again.',
            confirmLabel: suspending ? 'Suspend' : 'Reactivate', danger: suspending,
        });
        if (ok) await patch({ status: suspending ? 'SUSPENDED' : 'ACTIVE' }, suspending ? 'Shop suspended' : 'Shop reactivated');
    };

    const close = async () => {
        if (!v) return;
        const ok = await confirm({
            title: 'Close this account?',
            body: <>The shop loses access straight away and the account goes to retention review before its data is removed. This is meant for closure requests and abuse, and cannot be undone here.</>,
            confirmLabel: 'Close account', danger: true, typeToConfirm: v.businessName?.trim() || 'CLOSE',
        });
        if (!ok) return;
        setBusy(true);
        try {
            await adminApi(`/api/admin/vendors/${encodeURIComponent(id)}`, { method: 'DELETE' });
            toast.success('Account closed. Retention review started.');
            router.push('/admin/vendors');
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not close account');
        } finally {
            setBusy(false);
        }
    };

    if (error && !v) {
        return (
            <>
                <PageHeader title="Shop" crumbs={[{ label: 'Shops', href: '/admin/vendors' }, { label: 'Not found' }]} />
                <ErrorState message={error} onRetry={reload} />
            </>
        );
    }

    const cur = v?.currency || 'INR';
    const suspended = v?.subscription.status === 'SUSPENDED';

    return (
        <>
            <PageHeader
                crumbs={[{ label: 'Shops', href: '/admin/vendors' }, { label: v?.businessName || (loading ? 'Loading…' : 'Shop') }]}
                title={
                    v ? (
                        <span className="flex items-center gap-3">
                            <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#fff1ea] text-base font-semibold text-[#9a3a17]">{initials(v.businessName)}</span>
                            <span className="min-w-0">
                                <span className="block truncate">{v.businessName || 'Unnamed shop'}</span>
                                <span className="mt-1 flex flex-wrap items-center gap-1.5 font-sans text-sm font-normal tracking-normal">
                                    <PlanBadge plan={v.subscription.planType} />
                                    <StatusBadge status={v.subscription.status} />
                                    <span className="text-slate-500">Joined {date(v.createdAt)}</span>
                                </span>
                            </span>
                        </span>
                    ) : <Skeleton className="h-11 w-72" />
                }
                actions={v && (
                    <>
                        <select aria-label="Change plan" value="" disabled={busy} onChange={e => changePlan(e.target.value)} className={selectClass}>
                            <option value="">Change plan…</option>
                            {GRANTABLE.map(p => <option key={p} value={p}>{p[0] + p.slice(1).toLowerCase()}</option>)}
                        </select>
                        <Button onClick={() => setEditing(true)} icon={<Pencil className="h-4 w-4" aria-hidden />}>Edit</Button>
                        <Button onClick={toggleStatus} disabled={busy} icon={suspended ? <CheckCircle2 className="h-4 w-4" aria-hidden /> : <Ban className="h-4 w-4" aria-hidden />}
                            className={suspended ? '' : '!text-red-700'}>{suspended ? 'Reactivate' : 'Suspend'}</Button>
                    </>
                )}
            />

            {suspended && (
                <div className="mb-6 flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="status">
                    <Ban className="h-4 w-4" aria-hidden />This shop is suspended and cannot sign in.
                </div>
            )}

            {/* Key numbers */}
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
                {!v ? Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-[76px] rounded-xl" />) : [
                    ['To collect', money(v.stats.totalPending, cur)],
                    ['Customers', num(v.stats.customerCount)],
                    ['Ledger entries', num(v.stats.transactionCount)],
                    ['Invoices', num(v.stats.invoiceCount)],
                    ['Items', num(v.stats.itemCount)],
                    ['Last entry', v.lastActivityAt ? ago(v.lastActivityAt) : 'Never'],
                ].map(([label, value]) => (
                    <div key={label} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
                        <p className="text-xs font-medium text-slate-500">{label}</p>
                        <p className="mt-1 truncate font-display text-lg font-semibold tabular-nums text-slate-900">{value}</p>
                    </div>
                ))}
            </div>

            <div className="mt-6">
                <Tabs<Tab> label="Shop sections" value={tab} onChange={setTab} items={[
                    { value: 'overview', label: 'Overview' },
                    { value: 'customers', label: 'Customers', count: v?.stats.customerCount },
                    { value: 'ledger', label: 'Ledger', count: v?.stats.transactionCount },
                    { value: 'invoices', label: 'Invoices', count: v?.stats.invoiceCount },
                    { value: 'billing', label: 'Billing', count: v ? v.payments.length + v.storePurchases.length : undefined },
                    { value: 'activity', label: 'Admin activity', count: v?.audit.length },
                ]} />
            </div>

            <div className="mt-6">
                {!v ? <Skeleton className="h-64 rounded-xl" /> : tab === 'overview' ? (
                    <div className="grid gap-6 lg:grid-cols-3">
                        <Card className="lg:col-span-2">
                            <CardHeader title="Plan and usage" description={v.usage.limited ? `Free limits apply · ${v.usage.month}` : v.usage.unlimitedUntil ? `Early account: unlimited until ${date(v.usage.unlimitedUntil)}` : 'Pro: no usage limits'} />
                            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                                <Row label="Plan"><PlanBadge plan={v.subscription.planType} /></Row>
                                <Row label={v.subscription.planType === 'TRIAL' ? 'Trial ends' : 'Plan ends'}>
                                    {v.subscription.planType === 'LIFETIME' ? 'Never' : v.subscription.endDate ? <>{date(v.subscription.endDate)} <span className="text-slate-500">({ago(v.subscription.endDate)})</span></> : '—'}
                                </Row>
                                <Row label="Trial started">{date(v.trialStartDate)}</Row>
                                <Row label="Plan started">{date(v.subscription.startDate)}</Row>
                            </dl>
                            <div className="mt-5 grid gap-4 sm:grid-cols-2">
                                <Meter label="Invoices this month" used={v.usage.invoicesThisMonth} limit={v.usage.limited ? v.usage.invoicesPerMonth : null} />
                                <Meter label="Active items" used={v.usage.activeItems} limit={v.usage.limited ? v.usage.items : null} />
                            </div>
                        </Card>

                        <Card>
                            <CardHeader title="Contact" />
                            <dl className="space-y-3">
                                <Row label="Phone">{v.phoneNumber ? <span className="flex items-center gap-1"><a href={`tel:${v.phoneNumber}`} className="hover:underline">{v.phoneNumber}</a><CopyButton value={v.phoneNumber} label="Copy phone" /></span> : '—'}</Row>
                                <Row label="Email">{v.email ? <span className="flex items-center gap-1 truncate"><a href={`mailto:${v.email}`} className="truncate hover:underline">{v.email}</a><CopyButton value={v.email} label="Copy email" /></span> : '—'}</Row>
                                <Row label="Shop ID"><span className="flex items-center gap-1 font-mono text-xs">{v.id}<CopyButton value={v.id} label="Copy shop ID" /></span></Row>
                                <Row label="Sign-in">
                                    <span className="flex flex-wrap gap-1">
                                        {v.signIn.password && <Badge>Phone + password</Badge>}
                                        {v.signIn.google && <Badge>Google</Badge>}
                                        {v.signIn.apple && <Badge>Apple</Badge>}
                                        {!v.signIn.password && !v.signIn.google && !v.signIn.apple && <span className="text-slate-500">OTP only</span>}
                                    </span>
                                </Row>
                            </dl>
                        </Card>

                        <Card className="lg:col-span-2">
                            <CardHeader title="Business" />
                            <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
                                <Row label="Currency">{cur}</Row>
                                <Row label="Language">{v.language || 'English'}</Row>
                                <Row label="Time zone">{v.timezone || 'Asia/Kolkata'}</Row>
                                <Row label="GSTIN">{v.gstin ? <span className="font-mono text-xs">{v.gstin}</span> : 'Not added'}</Row>
                                <Row label="Suppliers">{num(v.stats.supplierCount)}</Row>
                                <Row label="Address">{v.address || '—'}</Row>
                            </dl>
                        </Card>

                        <Card>
                            <CardHeader title="Devices" description="Phones that can receive push" />
                            {v.devices.length === 0 ? <p className="text-[13px] text-slate-500">No devices registered.</p> : (
                                <ul className="space-y-2">
                                    {v.devices.map(d => (
                                        <li key={d.id} className="flex items-center gap-2 text-[13px]">
                                            <Smartphone className="h-4 w-4 text-slate-400" aria-hidden />
                                            <span className="flex-1 capitalize text-slate-700">{d.platform || 'Unknown'}{d.appVersion ? ` · ${d.appVersion}` : ''}</span>
                                            <span className="text-slate-500">{ago(d.updatedAt)}</span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </Card>

                        <Card className="border-red-200 lg:col-span-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                                <div>
                                    <h2 className="text-[15px] font-semibold text-red-800">Close account</h2>
                                    <p className="mt-0.5 text-[13px] text-slate-600">Ends access and starts retention review before the data is removed. Use for closure requests or abuse.</p>
                                </div>
                                <Button variant="danger" onClick={close} disabled={busy} icon={<Trash2 className="h-4 w-4" aria-hidden />}>Close account</Button>
                            </div>
                        </Card>
                    </div>
                ) : tab === 'customers' ? (
                    <SimpleTable
                        empty="No customers yet"
                        note={v.stats.customerCount > v.customers.length ? `Showing the latest ${v.customers.length} of ${num(v.stats.customerCount)}` : undefined}
                        head={['Customer', 'Phone', 'Balance', 'Added']}
                        rows={v.customers.map(c => {
                            const bal = Number(c.balance ?? c.currentBalance ?? 0);
                            return [c.name || 'Unnamed', c.phoneNumber || '—',
                                <span key="b" className={cx('tabular-nums font-medium', bal > 0 ? 'text-slate-900' : bal < 0 ? 'text-emerald-700' : 'text-slate-400')}>{money(bal, cur, false, true)}</span>,
                                date(c.createdAt)];
                        })}
                    />
                ) : tab === 'ledger' ? (
                    <SimpleTable
                        empty="No ledger entries yet"
                        note={v.stats.transactionCount > v.transactions.length ? `Showing the latest ${v.transactions.length} of ${num(v.stats.transactionCount)}` : undefined}
                        head={['Date', 'Customer', 'Type', 'Note', 'Amount']}
                        rows={v.transactions.map(t => {
                            const amount = t.amountMinor != null ? minorToMajor(t.amountMinor, cur) : Number(t.amount ?? 0);
                            const credit = t.type === 'CREDIT';
                            return [date(t.date, true), t.customer?.name || t.customerName || '—',
                                <span key="t" className="flex gap-1">
                                    <Badge tone={credit ? 'amber' : 'green'}>{credit ? 'Credit given' : 'Payment'}</Badge>
                                    {(t.reversedBy || t.reversalOf) && <Badge>Undone</Badge>}
                                </span>,
                                <span key="n" className="block max-w-[260px] truncate text-slate-500">{t.description || '—'}</span>,
                                <span key="a" className={cx('tabular-nums font-medium', credit ? 'text-slate-900' : 'text-emerald-700')}>{credit ? '' : '−'}{money(amount, cur, false, true)}</span>];
                        })}
                    />
                ) : tab === 'invoices' ? (
                    <SimpleTable
                        empty="No invoices yet"
                        note={v.stats.invoiceCount > v.invoices.length ? `Showing the latest ${v.invoices.length} of ${num(v.stats.invoiceCount)}` : undefined}
                        head={['Number', 'Customer', 'Date', 'Status', 'Total']}
                        rows={v.invoices.map(i => [
                            <span key="n" className="font-medium text-slate-900">{i.invoiceNumber || i.id.slice(0, 8)}</span>, i.customerName || '—', i.issueDate || '—',
                            <Badge key="s" tone={i.status === 'CANCELLED' ? 'red' : i.status === 'PAID' ? 'green' : 'neutral'}>{(i.status || 'ISSUED').toLowerCase()}</Badge>,
                            <span key="t" className="tabular-nums font-medium">{money(minorToMajor(i.totalMinor, i.currency || cur), i.currency || cur, false, true)}</span>,
                        ])}
                    />
                ) : tab === 'billing' ? (
                    <div className="space-y-6">
                        <SimpleTable
                            title="Web payments" empty="No web payments"
                            head={['Paid', 'Plan', 'Status', 'Amount', 'Refunded']}
                            rows={v.payments.map(p => [date(p.paidAt, true), p.interval ? `${p.interval}ly`.replace('lifetimely', 'lifetime') : p.planId || '—',
                                <Badge key="s" tone={p.status === 'PAID' ? 'green' : p.status === 'REFUNDED' ? 'red' : 'neutral'}>{(p.status || '—').toLowerCase()}</Badge>,
                                <span key="a" className="tabular-nums">{money(minorToMajor(p.amountMinor, p.currency), p.currency || 'INR', false, true)}</span>,
                                Number(p.amountRefundedMinor ?? 0) > 0 ? money(minorToMajor(p.amountRefundedMinor, p.currency), p.currency || 'INR') : '—'])}
                        />
                        <SimpleTable
                            title="App store subscriptions" empty="No App Store or Google Play purchases"
                            head={['Store', 'Plan', 'Status', 'Ends', 'Auto-renews', 'Checked']}
                            rows={v.storePurchases.map(p => [
                                p.source === 'APP_STORE' ? 'App Store' : p.source === 'PLAY_STORE' ? 'Google Play' : p.source || '—', p.planType || '—',
                                <span key="s" className="flex gap-1"><Badge tone={p.status === 'ACTIVE' ? 'green' : 'neutral'}>{(p.status || '—').toLowerCase()}</Badge>{p.superseded && <Badge>replaced</Badge>}</span>,
                                p.planType === 'LIFETIME' ? 'Never' : date(p.endDate), p.autoRenews == null ? '—' : p.autoRenews ? 'Yes' : 'No',
                                ago(typeof p.checkedAt === 'number' ? new Date(p.checkedAt) : toDate(p.checkedAt))])}
                        />
                    </div>
                ) : (
                    <Card padded={false}>
                        {v.audit.length === 0 ? <EmptyState title="No admin changes for this shop" /> : (
                            <ol className="divide-y divide-slate-100">
                                {v.audit.map(a => (
                                    <li key={String(a.id)} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                                        <span className="text-slate-800">{auditText({ ...a, vendorName: v.businessName })}</span>
                                        <span className="shrink-0 text-xs text-slate-500" title={date(a.createdAt, true)}>{ago(a.createdAt)}</span>
                                    </li>
                                ))}
                            </ol>
                        )}
                    </Card>
                )}
            </div>

            {editing && v && <EditDialog v={v} busy={busy} onClose={() => setEditing(false)} onSave={async body => { if (await patch(body, 'Details saved')) setEditing(false); }} />}
        </>
    );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-xs font-medium text-slate-500">{label}</dt>
            <dd className="mt-1 text-sm text-slate-900">{children}</dd>
        </div>
    );
}

function Meter({ label, used, limit }: { label: string; used: number; limit: number | null }) {
    const ratio = limit ? Math.min(1, used / limit) : 0;
    return (
        <div className="rounded-lg bg-slate-50 p-3">
            <div className="flex items-baseline justify-between text-[13px]">
                <span className="text-slate-600">{label}</span>
                <span className="tabular-nums text-slate-900"><b className="font-semibold">{num(used)}</b>{limit ? ` / ${num(limit)}` : ''}</span>
            </div>
            {limit ? (
                <div className="mt-2 h-1.5 rounded-full bg-slate-200">
                    <div className={cx('h-1.5 rounded-full', ratio >= 1 ? 'bg-red-600' : ratio >= 0.8 ? 'bg-amber-500' : 'bg-[#c4532b]')} style={{ width: `${Math.max(used ? 3 : 0, ratio * 100)}%` }} />
                </div>
            ) : <p className="mt-1 text-xs text-slate-500">Unlimited</p>}
        </div>
    );
}

function SimpleTable({ title, head, rows, empty, note }: { title?: string; head: string[]; rows: React.ReactNode[][]; empty: string; note?: string }) {
    return (
        <Card padded={false} className="overflow-hidden">
            {title && <h2 className="border-b border-slate-200 px-4 py-3 text-[15px] font-semibold text-slate-900">{title}</h2>}
            {rows.length === 0 ? <EmptyState title={empty} /> : (
                <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-slate-200">
                        <thead className="bg-slate-50"><tr>{head.map((h, i) => <th key={h} className={cx(th, i === head.length - 1 && 'text-right')}>{h}</th>)}</tr></thead>
                        <tbody className="divide-y divide-slate-100">
                            {rows.map((r, i) => <tr key={i} className="hover:bg-slate-50">{r.map((c, j) => <td key={j} className={cx(td, j === r.length - 1 && 'text-right')}>{c}</td>)}</tr>)}
                        </tbody>
                    </table>
                </div>
            )}
            {note && <p className="border-t border-slate-200 px-4 py-2.5 text-xs text-slate-500">{note}</p>}
        </Card>
    );
}

function EditDialog({ v, busy, onClose, onSave }: { v: Detail; busy: boolean; onClose: () => void; onSave: (body: Record<string, string>) => void }) {
    const [form, setForm] = useState({ businessName: v.businessName ?? '', phoneNumber: v.phoneNumber ?? '', language: v.language ?? 'English' });
    const changed = Object.fromEntries(Object.entries(form).filter(([k, val]) => val.trim() && val.trim() !== String((v as Record<string, unknown>)[k] ?? (k === 'language' ? 'English' : ''))));
    return (
        <div className="fixed inset-0 z-[90] flex items-end justify-center bg-slate-900/40 p-4 sm:items-center" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
            <form
                role="dialog" aria-modal="true" aria-labelledby="edit-title"
                onSubmit={e => { e.preventDefault(); if (Object.keys(changed).length) onSave(changed as Record<string, string>); else onClose(); }}
                onKeyDown={e => { if (e.key === 'Escape') onClose(); }}
                className="w-full max-w-md space-y-4 rounded-2xl bg-white p-5 shadow-2xl"
            >
                <h2 id="edit-title" className="text-base font-semibold text-slate-900">Edit shop details</h2>
                <Field label="Shop name" htmlFor="e-name">
                    <input id="e-name" autoFocus className={inputClass} value={form.businessName} maxLength={100} onChange={e => setForm({ ...form, businessName: e.target.value })} />
                </Field>
                <Field label="Phone number" htmlFor="e-phone" hint="The shop signs in with this number. It must not belong to another shop.">
                    <input id="e-phone" type="tel" className={inputClass} value={form.phoneNumber} onChange={e => setForm({ ...form, phoneNumber: e.target.value })} />
                </Field>
                <Field label="Language" htmlFor="e-lang">
                    <select id="e-lang" className={inputClass} value={form.language} onChange={e => setForm({ ...form, language: e.target.value })}>
                        {['English', 'Hindi', 'Malayalam', 'Tamil', 'Kannada', 'Telugu', 'Arabic'].map(l => <option key={l}>{l}</option>)}
                        {!['English', 'Hindi', 'Malayalam', 'Tamil', 'Kannada', 'Telugu', 'Arabic'].includes(form.language) && <option>{form.language}</option>}
                    </select>
                </Field>
                <div className="flex justify-end gap-2 pt-1">
                    <Button type="button" onClick={onClose}>Cancel</Button>
                    <Button type="submit" variant="primary" loading={busy} disabled={!Object.keys(changed).length}>Save changes</Button>
                </div>
                <p className="flex items-center gap-1 text-xs text-slate-500"><ExternalLink className="h-3 w-3" aria-hidden />Changes are recorded in the activity log.</p>
            </form>
        </div>
    );
}
