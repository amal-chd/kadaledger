'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { Info } from 'lucide-react';
import { adminApi, Button, Card, CardHeader, ErrorState, Field, inputClass, PageHeader, Skeleton, Switch, useAdminData, useConfirm, cx } from '@/components/admin/ui';

type Settings = { maintenanceMode: boolean; maintenanceMessage: string; campaignsEnabled: boolean; adminName: string; supportEmail: string; dataSource?: string; updatedAt?: unknown };

export default function SettingsPage() {
    const confirm = useConfirm();
    const { data: raw, error, loading, reload } = useAdminData<Settings>('/api/admin/settings');
    const withDefaults = (r: Settings): Settings => ({ ...r, adminName: r.adminName ?? '', supportEmail: r.supportEmail ?? '', maintenanceMessage: r.maintenanceMessage ?? '' });
    const data = raw ? withDefaults(raw) : null;
    const [form, setForm] = useState<Settings | null>(null);
    const [saving, setSaving] = useState<string | null>(null);
    useEffect(() => { if (raw) setForm(withDefaults(raw)); }, [raw]);

    const save = async (section: string, payload: Partial<Settings>, done: string) => {
        setSaving(section);
        try {
            await adminApi('/api/admin/settings', { method: 'PATCH', body: JSON.stringify(payload) });
            toast.success(done);
            reload();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not save');
        } finally {
            setSaving(null);
        }
    };

    const toggleMaintenance = async (on: boolean) => {
        const ok = await confirm({
            title: on ? 'Turn on maintenance mode?' : 'Turn off maintenance mode?',
            body: on ? 'The console shows a maintenance badge and the message is stored for the apps. Shops can still sign in until the apps read this switch.' : 'The maintenance badge goes away.',
            confirmLabel: on ? 'Turn on' : 'Turn off', danger: on,
        });
        if (ok) await save('maintenance', { maintenanceMode: on }, on ? 'Maintenance mode on' : 'Maintenance mode off');
    };

    if (error && !data) return <><PageHeader title="Settings" /><ErrorState message={error} onRetry={reload} /></>;

    const dirty = (keys: (keyof Settings)[]) => Boolean(form && data && keys.some(k => form[k] !== data[k]));
    const emailOk = !form?.supportEmail || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.supportEmail);

    return (
        <>
            <PageHeader title="Settings" description="Console and platform switches. Every change is recorded in the activity log." />
            {!form || loading && !data ? <div className="space-y-6">{Array.from({ length: 3 }, (_, i) => <Skeleton key={i} className="h-48 rounded-xl" />)}</div> : (
                <div className="mx-auto max-w-3xl space-y-6">
                    <Card>
                        <CardHeader title="Maintenance mode" description="For planned downtime." action={<Switch label="Maintenance mode" checked={data!.maintenanceMode} disabled={saving === 'maintenance'} onChange={toggleMaintenance} />} />
                        <div className="mb-4 flex gap-2 rounded-lg bg-sky-50 px-3 py-2.5 text-[13px] text-sky-900">
                            <Info className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
                            <p>The web dashboard and apps do not read this switch yet, so shops are not blocked when it is on. It marks the console and keeps the message ready.</p>
                        </div>
                        <Field label="Message for shops" htmlFor="s-msg" hint={`${form.maintenanceMessage.length}/300`}>
                            <textarea id="s-msg" rows={2} maxLength={300} className={cx(inputClass, 'h-auto py-2')} value={form.maintenanceMessage} onChange={e => setForm({ ...form, maintenanceMessage: e.target.value })} />
                        </Field>
                        <div className="mt-4 flex justify-end">
                            <Button variant="primary" loading={saving === 'message'} disabled={!dirty(['maintenanceMessage']) || !form.maintenanceMessage.trim()}
                                onClick={() => save('message', { maintenanceMessage: form.maintenanceMessage }, 'Message saved')}>Save message</Button>
                        </div>
                    </Card>

                    <Card>
                        <CardHeader title="Push campaigns" description="When off, nobody can send campaigns from this console." action={
                            <Switch label="Allow push campaigns" checked={data!.campaignsEnabled} disabled={saving === 'campaigns'}
                                onChange={v => save('campaigns', { campaignsEnabled: v }, v ? 'Campaigns allowed' : 'Campaigns switched off')} />
                        } />
                    </Card>

                    <Card>
                        <CardHeader title="Console profile" description="Shown in the sidebar and used as the support contact." />
                        <div className="grid gap-4 sm:grid-cols-2">
                            <Field label="Display name" htmlFor="s-name">
                                <input id="s-name" className={inputClass} maxLength={80} value={form.adminName} onChange={e => setForm({ ...form, adminName: e.target.value })} />
                            </Field>
                            <Field label="Support email" htmlFor="s-email" hint={!emailOk ? <span className="text-red-700">Enter a valid email address</span> : undefined}>
                                <input id="s-email" type="email" className={inputClass} value={form.supportEmail} onChange={e => setForm({ ...form, supportEmail: e.target.value })} aria-invalid={!emailOk} />
                            </Field>
                        </div>
                        <div className="mt-4 flex justify-end gap-2">
                            {dirty(['adminName', 'supportEmail']) && <Button onClick={() => setForm({ ...form, adminName: data!.adminName, supportEmail: data!.supportEmail })}>Discard</Button>}
                            <Button variant="primary" loading={saving === 'profile'} disabled={!dirty(['adminName', 'supportEmail']) || !emailOk || !form.adminName.trim()}
                                onClick={() => save('profile', {
                                    ...(form.adminName !== data!.adminName ? { adminName: form.adminName } : {}),
                                    ...(form.supportEmail !== data!.supportEmail ? { supportEmail: form.supportEmail } : {}),
                                }, 'Profile saved')}>Save profile</Button>
                        </div>
                    </Card>

                    <Card>
                        <CardHeader title="Environment" />
                        <dl className="grid gap-4 text-sm sm:grid-cols-2">
                            <div><dt className="text-xs font-medium text-slate-500">Database</dt><dd className="mt-1 text-slate-900">{data!.dataSource === 'emulator' ? 'Local emulator (test data)' : 'Firestore (live)'}</dd></div>
                            <div><dt className="text-xs font-medium text-slate-500">Admin sign-in</dt><dd className="mt-1 text-slate-900">Sessions last 7 days</dd></div>
                        </dl>
                    </Card>
                </div>
            )}
        </>
    );
}
