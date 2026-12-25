'use client';

import { useState } from 'react';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { AlertTriangle, Bell, FlaskConical, Send, Smartphone } from 'lucide-react';
import {
    adminApi, ago, Badge, Button, Card, CardHeader, cx, date, EmptyState, ErrorState, Field, inputClass, num, PageHeader, Skeleton, Tabs, td, th,
    useAdminData, useConfirm,
} from '@/components/admin/ui';

type Campaign = { id: string; title: string; message: string; target: string; mode?: string; createdAt: unknown; sentCount?: number; failureCount?: number; totalDevices?: number; status?: string; retriedAt?: unknown };
type Stats = { overview: { totalVendors: number; activePaid: number; activeTrials: number; activeFree: number }; push: { activeDevices: number } };
type Settings = { campaignsEnabled?: boolean };

const AUDIENCE = [
    { value: 'ALL', label: 'Everyone', hint: 'All shops' },
    { value: 'PAID', label: 'Paying', hint: 'Monthly, yearly and lifetime' },
    { value: 'FREE', label: 'Free and trial', hint: 'Good for upgrade offers' },
];
const TITLE_MAX = 65;
const BODY_MAX = 180;

export default function CampaignsPage() {
    const confirm = useConfirm();
    const { data: history, error, loading, reload } = useAdminData<Campaign[]>('/api/admin/campaigns?limit=50');
    const { data: stats } = useAdminData<Stats>('/api/admin/stats');
    const { data: settings } = useAdminData<Settings>('/api/admin/settings');
    const [tab, setTab] = useState<'compose' | 'test'>('compose');
    const [form, setForm] = useState({ title: '', body: '', target: 'ALL' });
    const [test, setTest] = useState({ vendorId: '', token: '' });
    const [sending, setSending] = useState(false);
    const disabled = settings?.campaignsEnabled === false;

    const audience = !stats ? null : form.target === 'PAID' ? stats.overview.activePaid
        : form.target === 'FREE' ? stats.overview.activeFree + stats.overview.activeTrials : stats.overview.totalVendors;
    const valid = form.title.trim().length >= 3 && form.body.trim().length >= 5 && form.title.length <= TITLE_MAX && form.body.length <= BODY_MAX;

    const send = async (mode: 'BROADCAST' | 'TEST') => {
        if (mode === 'BROADCAST') {
            const ok = await confirm({
                title: `Send to ${AUDIENCE.find(a => a.value === form.target)?.label.toLowerCase()}?`,
                body: <>This notification goes to about <b>{num(audience ?? 0)} shops</b> right away, on every phone they have signed in on. It cannot be recalled.</>,
                confirmLabel: 'Send now',
            });
            if (!ok) return;
        }
        setSending(true);
        try {
            const body = mode === 'TEST'
                ? { title: form.title, body: form.body, target: 'ALL', mode: 'TEST', testVendorId: test.vendorId.trim() || undefined, testToken: test.token.trim() || undefined }
                : { title: form.title, body: form.body, target: form.target };
            const r = await adminApi<{ sentCount?: number; failureCount?: number; totalDevices?: number }>('/api/notifications/send', { method: 'POST', body: JSON.stringify(body) });
            const failed = r.failureCount ?? 0;
            if (!r.totalDevices) toast('Saved, but no signed-in phones were found for this audience.', { icon: '⚠️' });
            else toast.success(`Delivered to ${num(r.sentCount)} of ${num(r.totalDevices)} phones${failed ? ` · ${num(failed)} failed` : ''}`);
            if (mode === 'BROADCAST') setForm({ title: '', body: '', target: form.target });
            reload();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not send');
        } finally {
            setSending(false);
        }
    };

    const resend = async (c: Campaign) => {
        const ok = await confirm({ title: 'Send this campaign again?', body: <>“{c.title}” goes out again to the same audience ({c.target.toLowerCase()}). Shops who got it before will get it twice.</>, confirmLabel: 'Send again' });
        if (!ok) return;
        try {
            await adminApi(`/api/admin/campaigns/${c.id}/retry`, { method: 'POST' });
            toast.success('Sent again');
            reload();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not send');
        }
    };

    const totals = (history ?? []).filter(c => c.mode !== 'TEST').reduce((t, c) => ({ sent: t.sent + Number(c.sentCount || 0), failed: t.failed + Number(c.failureCount || 0) }), { sent: 0, failed: 0 });

    return (
        <>
            <PageHeader title="Push campaigns" description="Send a notification to shop owners' phones. Use it for announcements, upgrade offers and important fixes." />

            {disabled && (
                <div className="mb-6 flex flex-wrap items-center gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900" role="status">
                    <AlertTriangle className="h-4 w-4" aria-hidden />
                    <span className="flex-1">Campaigns are switched off, so sending will fail.</span>
                    <Link href="/admin/settings" className="font-medium underline">Turn on in Settings</Link>
                </div>
            )}

            <div className="grid gap-6 xl:grid-cols-5">
                <Card className="xl:col-span-3">
                    <Tabs label="Send mode" value={tab} onChange={setTab} items={[{ value: 'compose', label: 'Send to shops' }, { value: 'test', label: 'Send a test' }]} />
                    <div className="mt-5 space-y-4">
                        <Field label="Title" htmlFor="c-title" hint={<span className={cx(form.title.length > TITLE_MAX && 'text-red-700')}>{form.title.length}/{TITLE_MAX}. Short and specific works best.</span>}>
                            <input id="c-title" className={inputClass} value={form.title} onChange={e => setForm({ ...form, title: e.target.value })} placeholder="GST reports are here" />
                        </Field>
                        <Field label="Message" htmlFor="c-body" hint={<span className={cx(form.body.length > BODY_MAX && 'text-red-700')}>{form.body.length}/{BODY_MAX}. Phones cut long messages.</span>}>
                            <textarea id="c-body" rows={3} className={cx(inputClass, 'h-auto py-2')} value={form.body} onChange={e => setForm({ ...form, body: e.target.value })} placeholder="Open Reports to see this month's GSTR-1 summary." />
                        </Field>

                        {tab === 'compose' ? (
                            <>
                                <fieldset>
                                    <legend className="mb-1.5 text-[13px] font-medium text-slate-700">Audience</legend>
                                    <div className="grid gap-2 sm:grid-cols-3">
                                        {AUDIENCE.map(a => (
                                            <label key={a.value} className={cx('cursor-pointer rounded-lg border p-3 transition', form.target === a.value ? 'border-[#c4532b] bg-[#fff8f4] ring-1 ring-[#c4532b]' : 'border-slate-200 hover:border-slate-300')}>
                                                <input type="radio" name="audience" value={a.value} checked={form.target === a.value} onChange={() => setForm({ ...form, target: a.value })} className="sr-only" />
                                                <span className="block text-sm font-medium text-slate-900">{a.label}</span>
                                                <span className="block text-xs text-slate-500">{a.hint}</span>
                                            </label>
                                        ))}
                                    </div>
                                </fieldset>
                                <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 pt-4">
                                    <p className="text-[13px] text-slate-500">{audience == null ? 'Counting shops…' : <>About <b className="text-slate-900">{num(audience)}</b> shops · {num(stats?.push.activeDevices)} phones can receive push</>}</p>
                                    <Button variant="primary" onClick={() => send('BROADCAST')} loading={sending} disabled={!valid || disabled} icon={<Send className="h-4 w-4" aria-hidden />}>Send now</Button>
                                </div>
                            </>
                        ) : (
                            <>
                                <div className="grid gap-4 sm:grid-cols-2">
                                    <Field label="Shop ID" htmlFor="t-vendor" hint="Sends to every phone this shop is signed in on.">
                                        <input id="t-vendor" className={cx(inputClass, 'font-mono text-[13px]')} value={test.vendorId} onChange={e => setTest({ ...test, vendorId: e.target.value })} placeholder="v_…" />
                                    </Field>
                                    <Field label="Or a device token" htmlFor="t-token">
                                        <input id="t-token" className={cx(inputClass, 'font-mono text-[13px]')} value={test.token} onChange={e => setTest({ ...test, token: e.target.value })} />
                                    </Field>
                                </div>
                                <div className="flex justify-end border-t border-slate-100 pt-4">
                                    <Button onClick={() => send('TEST')} loading={sending} disabled={!valid || disabled || (!test.vendorId.trim() && !test.token.trim())} icon={<FlaskConical className="h-4 w-4" aria-hidden />}>Send test</Button>
                                </div>
                            </>
                        )}
                    </div>
                </Card>

                <Card className="xl:col-span-2">
                    <CardHeader title="Preview" description="Roughly how it shows on a phone" />
                    <div className="rounded-[28px] bg-gradient-to-b from-slate-700 to-slate-900 p-4 pt-8">
                        <div className="rounded-2xl bg-white/90 p-3 shadow-lg backdrop-blur">
                            <div className="flex items-center gap-2 text-[11px] text-slate-500">
                                <span className="grid h-5 w-5 place-items-center rounded-md bg-[#c4532b] text-[10px] font-bold text-white">K</span>
                                <span className="font-medium uppercase tracking-wide">Kada Ledger</span>
                                <span className="ml-auto">now</span>
                            </div>
                            <p className="mt-1.5 line-clamp-1 text-sm font-semibold text-slate-900">{form.title || 'Your title'}</p>
                            <p className="line-clamp-3 text-[13px] text-slate-700">{form.body || 'Your message shows here.'}</p>
                        </div>
                        <div className="h-24" />
                    </div>
                    <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                        {[['Campaigns', num((history ?? []).filter(c => c.mode !== 'TEST').length)], ['Delivered', num(totals.sent)], ['Failed', num(totals.failed)]].map(([k, v]) => (
                            <div key={k} className="rounded-lg bg-slate-50 py-2">
                                <dt className="text-[11px] text-slate-500">{k}</dt>
                                <dd className="text-sm font-semibold tabular-nums text-slate-900">{v}</dd>
                            </div>
                        ))}
                    </dl>
                </Card>
            </div>

            <h2 className="mb-3 mt-8 text-[15px] font-semibold text-slate-900">Sent campaigns</h2>
            {error && <div className="mb-4"><ErrorState message={error} onRetry={reload} /></div>}
            <Card padded={false} className="overflow-hidden">
                {loading && !history ? <div className="space-y-3 p-5">{Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
                    : !history?.length ? <EmptyState icon={<Bell className="h-5 w-5" aria-hidden />} title="No campaigns yet" description="Campaigns you send show up here with delivery counts." /> : (
                        <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-slate-200">
                                <thead className="bg-slate-50"><tr>{['Sent', 'Notification', 'Audience', 'Delivered', ''].map((h, i) => <th key={i} className={cx(th, i === 3 && 'text-right')}>{h}</th>)}</tr></thead>
                                <tbody className="divide-y divide-slate-100">
                                    {history.map(c => {
                                        const failed = Number(c.failureCount || 0);
                                        return (
                                            <tr key={c.id} className="align-top hover:bg-slate-50">
                                                <td className={cx(td, 'text-slate-500')} title={date(c.createdAt, true)}>{ago(c.createdAt)}</td>
                                                <td className={cx(td, 'max-w-[380px] whitespace-normal')}>
                                                    <p className="font-medium text-slate-900">{c.title}</p>
                                                    <p className="line-clamp-2 text-[13px] text-slate-500">{c.message}</p>
                                                </td>
                                                <td className={td}>
                                                    <span className="flex gap-1">
                                                        {c.mode === 'TEST' ? <Badge tone="violet">Test</Badge> : <Badge>{AUDIENCE.find(a => a.value === c.target)?.label ?? c.target}</Badge>}
                                                        {c.status === 'NO_ACTIVE_DEVICES' && <Badge tone="amber">No phones</Badge>}
                                                    </span>
                                                </td>
                                                <td className={cx(td, 'text-right tabular-nums')}>
                                                    <span className="font-medium text-slate-900">{num(c.sentCount)}</span><span className="text-slate-400"> / {num(c.totalDevices)}</span>
                                                    {failed > 0 && <span className="block text-xs text-red-700">{num(failed)} failed</span>}
                                                </td>
                                                <td className={cx(td, 'text-right')}>
                                                    {c.mode !== 'TEST' && <Button size="sm" variant="ghost" onClick={() => resend(c)} disabled={disabled} icon={<Smartphone className="h-3.5 w-3.5" aria-hidden />}>Send again</Button>}
                                                </td>
                                            </tr>
                                        );
                                    })}
                                </tbody>
                            </table>
                        </div>
                    )}
            </Card>
        </>
    );
}
