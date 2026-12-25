'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Info, Plus, X } from 'lucide-react';
import {
    adminApi, Badge, Button, Card, ErrorState, Field, inputClass, money, num, PageHeader, PLAN_LABEL, Skeleton, Switch, useAdminData, useConfirm,
} from '@/components/admin/ui';

type Plan = { id: string; name: string; price: number; interval: string; isActive: boolean; description?: string; features?: string[] };
type Revenue = { summary: { active: Record<string, number> } };

const INTERVAL: Record<string, string> = { free: 'forever', month: 'per month', year: 'per year', lifetime: 'one time' };
const WHERE: Record<string, string> = {
    FREE: 'Every new shop lands here after the trial.',
    MONTHLY: 'Charged by web checkout. Store prices are set in App Store Connect and Play Console.',
    YEARLY: 'Charged by web checkout. Store prices are set in App Store Connect and Play Console.',
    LIFETIME: 'Not sold on web checkout. Shown for reference and admin grants.',
};

export default function PlansPage() {
    const { data, error, loading, reload } = useAdminData<Plan[]>('/api/admin/plans');
    const { data: revenue } = useAdminData<Revenue>('/api/admin/revenue');

    return (
        <>
            <PageHeader title="Plans & pricing" description="Prices, what each plan includes, and whether shops can buy it." />
            <div className="mb-6 flex gap-3 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-[13px] text-sky-900">
                <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                <p>Price changes apply to the next web purchase or renewal. Plans already paid for keep their end dates. Free plan limits (20 invoices a month, 50 items) are set in code, not here.</p>
            </div>
            {error && <div className="mb-4"><ErrorState message={error} onRetry={reload} /></div>}
            <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
                {loading && !data ? Array.from({ length: 4 }, (_, i) => <Skeleton key={i} className="h-[420px] rounded-xl" />)
                    : data?.map(p => <PlanCard key={p.id} plan={p} holders={revenue?.summary.active[p.id]} onSaved={reload} />)}
            </div>
        </>
    );
}

function PlanCard({ plan, holders, onSaved }: { plan: Plan; holders?: number; onSaved: () => void }) {
    const confirm = useConfirm();
    const [form, setForm] = useState(plan);
    const [feature, setFeature] = useState('');
    const [saving, setSaving] = useState(false);
    useEffect(() => setForm(plan), [plan]);

    const dirty = JSON.stringify({ ...form, features: form.features ?? [] }) !== JSON.stringify({ ...plan, features: plan.features ?? [] });
    const free = plan.id === 'FREE';

    const save = async () => {
        const changes: Record<string, unknown> = { id: plan.id };
        if (form.price !== plan.price) changes.price = Number(form.price);
        if (form.isActive !== plan.isActive) changes.isActive = form.isActive;
        if ((form.description ?? '') !== (plan.description ?? '')) changes.description = form.description;
        if (JSON.stringify(form.features ?? []) !== JSON.stringify(plan.features ?? [])) changes.features = form.features ?? [];
        if ('price' in changes || 'isActive' in changes) {
            const lines = [
                'price' in changes && `Price: ${money(plan.price)} → ${money(Number(form.price))} ${INTERVAL[plan.interval] ?? ''}.`,
                'isActive' in changes && (form.isActive ? 'Shops can buy this plan again.' : 'Shops can no longer buy this plan. Current holders keep it until it ends.'),
            ].filter(Boolean);
            const ok = await confirm({ title: `Update the ${PLAN_LABEL[plan.id] ?? plan.name} plan?`, body: <ul className="list-disc space-y-1 pl-5">{lines.map(l => <li key={String(l)}>{l}</li>)}</ul>, confirmLabel: 'Save plan' });
            if (!ok) return;
        }
        setSaving(true);
        try {
            await adminApi('/api/admin/plans', { method: 'PUT', body: JSON.stringify(changes) });
            toast.success(`${PLAN_LABEL[plan.id] ?? plan.name} plan saved`);
            onSaved();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not save');
        } finally {
            setSaving(false);
        }
    };

    const addFeature = () => {
        const f = feature.trim();
        if (!f) return;
        setForm({ ...form, features: [...(form.features ?? []), f] });
        setFeature('');
    };

    return (
        <Card className="flex flex-col">
            <div className="flex items-start justify-between gap-2">
                <div>
                    <h2 className="text-base font-semibold text-slate-900">{PLAN_LABEL[plan.id] ?? plan.name}</h2>
                    <p className="mt-0.5 text-xs text-slate-500">{holders != null ? `${num(holders)} shop${holders === 1 ? '' : 's'} on it now` : free ? 'Default plan' : ' '}</p>
                </div>
                {form.isActive ? <Badge tone="green" dot>On sale</Badge> : <Badge dot>Hidden</Badge>}
            </div>
            <p className="mt-4 font-display text-3xl font-semibold tracking-tight text-slate-900 tabular-nums">
                {money(Number(form.price) || 0)}<span className="ml-1 text-sm font-normal text-slate-500">{INTERVAL[plan.interval] ?? ''}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">{WHERE[plan.id]}</p>

            <div className="mt-5 space-y-4">
                {!free && (
                    <Field label="Price (₹)" htmlFor={`price-${plan.id}`}>
                        <input id={`price-${plan.id}`} type="number" min={1} step={1} inputMode="numeric" className={inputClass}
                            value={form.price} onChange={e => setForm({ ...form, price: e.target.value === '' ? 0 : Number(e.target.value) })} />
                    </Field>
                )}
                <Field label="Short description" htmlFor={`desc-${plan.id}`}>
                    <input id={`desc-${plan.id}`} className={inputClass} value={form.description ?? ''} maxLength={200} onChange={e => setForm({ ...form, description: e.target.value })} />
                </Field>
                <div>
                    <p className="mb-1.5 text-[13px] font-medium text-slate-700">Includes</p>
                    <ul className="space-y-1">
                        {(form.features ?? []).map((f, i) => (
                            <li key={`${f}-${i}`} className="group flex items-center gap-2 rounded-md bg-slate-50 px-2.5 py-1.5 text-[13px] text-slate-700">
                                <span className="flex-1">{f}</span>
                                <button type="button" aria-label={`Remove “${f}”`} onClick={() => setForm({ ...form, features: (form.features ?? []).filter((_, j) => j !== i) })}
                                    className="rounded p-0.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700"><X className="h-3.5 w-3.5" /></button>
                            </li>
                        ))}
                    </ul>
                    <div className="mt-2 flex gap-2">
                        <input aria-label={`New feature for ${plan.id}`} placeholder="Add a line" className={inputClass} value={feature} maxLength={120}
                            onChange={e => setFeature(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); addFeature(); } }} />
                        <Button type="button" aria-label="Add line" onClick={addFeature} disabled={!feature.trim()} icon={<Plus className="h-4 w-4" aria-hidden />} />
                    </div>
                </div>
                {!free && (
                    <div className="flex items-center justify-between gap-3 rounded-lg border border-slate-200 px-3 py-2.5">
                        <div>
                            <p className="text-[13px] font-medium text-slate-800">On sale</p>
                            <p className="text-xs text-slate-500">Shown at checkout</p>
                        </div>
                        <Switch label={`${plan.id} on sale`} checked={form.isActive} onChange={v => setForm({ ...form, isActive: v })} />
                    </div>
                )}
            </div>

            <div className="mt-auto flex justify-end gap-2 pt-5">
                {dirty && <Button onClick={() => setForm(plan)} disabled={saving}>Discard</Button>}
                <Button variant="primary" onClick={save} loading={saving} disabled={!dirty || (!free && !(Number(form.price) >= 1))}>Save</Button>
            </div>
        </Card>
    );
}
