'use client';

import { useCallback, useEffect, useState } from 'react';
import { useTheme } from 'next-themes';
import toast from 'react-hot-toast';
import { Banknote, CreditCard, Landmark, LockKeyhole, LogOut, Monitor, Moon, Phone, QrCode, Store, Sun, UserRoundX } from 'lucide-react';
import { Hero, IconTile, LoadError, Row, SectionHeader, Spinner, brandBtn, pageTitle } from '@/components/dashboard/ui';
import GstSettingsForm from '@/components/dashboard/gst-settings-form';
import ChangePasswordForm from '@/components/dashboard/change-password-form';
import DriveBackup from '@/components/dashboard/drive-backup';
import PlanBilling from '@/components/dashboard/plan-billing';
import GlassSheet, { fieldCls, labelCls, secondaryBtn } from '@/components/ui/glass-sheet';
import { useDataRefresh } from '@/contexts/data-refresh-context';
import { useConfirm } from '@/contexts/confirm-context';
import { SocialLogo } from '@/components/auth/SocialButtons';
import { api } from '@/lib/client/api';
import { SOCIAL_NAMES, socialOffered, startSocial, type SocialProvider } from '@/lib/client/social';

type Profile = { businessName: string; phoneNumber?: string | null; currency: string; upiId?: string | null; signInMethods?: Record<'password' | SocialProvider, boolean>; subscription?: { planType?: string } };
type Sheet = 'name' | 'upi' | 'gst' | 'password' | 'signout';
const THEMES = [{ id: 'system', label: 'System', icon: Monitor }, { id: 'light', label: 'Light', icon: Sun }, { id: 'dark', label: 'Dark', icon: Moon }];

/** Business details, appearance, plan, backup and account, laid out like the app's Settings. */
export default function SettingsPage() {
    const { theme, setTheme } = useTheme();
    const { triggerRefresh } = useDataRefresh();
    const confirm = useConfirm();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [sheet, setSheet] = useState<Sheet | null>(null);
    const close = () => setSheet(null);

    const load = useCallback(() => api<Profile>('/api/vendor/profile').then((p) => { setProfile(p); setError(null); }, (e) => setError(e.message)), []);
    useEffect(() => { load(); }, [load]);
    // The browser looks for #billing before this page has loaded its content.
    const ready = !!profile;
    useEffect(() => { if (ready && window.location.hash === '#billing') document.getElementById('billing')?.scrollIntoView(); }, [ready]);

    if (error && !profile) return <LoadError message={error} onRetry={load} />;
    if (!profile) return <Spinner />;

    const saved = (p: Partial<Profile>) => { setProfile({ ...profile, ...p }); close(); triggerRefresh(); };
    const signOut = () => {
        localStorage.removeItem('token');
        window.location.replace('/login');
    };
    const plan = String(profile.subscription?.planType || 'FREE').toLowerCase();
    const symbol = new Intl.NumberFormat('en-IN', { style: 'currency', currency: profile.currency }).formatToParts(0).find((x) => x.type === 'currency')?.value;
    const hasPassword = profile.signInMethods?.password !== false;
    const connected = (p: SocialProvider) => !!profile.signInMethods?.[p];
    const providers = (['apple', 'google'] as const).filter((p) => connected(p) || socialOffered.includes(p));
    const waysIn = [...(hasPassword ? ['your phone number and password'] : []), ...providers.filter(connected).map((p) => SOCIAL_NAMES[p])].join(' or ') || 'the same account';
    const toggleSocial = async (p: SocialProvider) => {
        try {
            if (!connected(p)) return await startSocial(p, { from: 'settings', search: '' });
            if (!(await confirm({ title: `Disconnect ${SOCIAL_NAMES[p]}?`, body: `${SOCIAL_NAMES[p]} will no longer open this ledger.`, action: 'Disconnect', danger: true }))) return;
            const { signInMethods } = await api<Pick<Profile, 'signInMethods'>>(`/api/auth/social/link?provider=${p}`, { method: 'DELETE' });
            setProfile({ ...profile, signInMethods });
            toast.success(`${SOCIAL_NAMES[p]} disconnected`);
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'Could not update your sign-in. Please try again.');
        }
    };

    return (
        <div className="mx-auto max-w-[720px] space-y-5">
            <h1 className={pageTitle}>Settings</h1>
            <Hero party={{ name: profile.businessName, phone: profile.phoneNumber }} />

            <section>
                <SectionHeader title="Business" />
                <ul className="panel rows">
                    <Row chevron onClick={() => setSheet('name')} leading={<IconTile icon={Store} />} title="Business name" sub={profile.businessName} />
                    <Row leading={<IconTile icon={Phone} />} title="Phone number" sub={profile.phoneNumber || 'Not added'} />
                    <Row leading={<IconTile icon={Banknote} />} title="Currency" sub={`${profile.currency}${symbol && symbol !== profile.currency ? ` · ${symbol}` : ''}`} />
                    {profile.currency === 'INR' && <>
                        <Row chevron onClick={() => setSheet('upi')} leading={<IconTile icon={QrCode} />} title="UPI ID for payments" sub={profile.upiId || 'Not set. Add it to put a pay link in reminders'} />
                        <Row chevron onClick={() => setSheet('gst')} leading={<IconTile icon={Landmark} />} title="GST details" sub="GSTIN, address, invoice numbering" />
                    </>}
                    <Row chevron onClick={() => document.getElementById('billing')?.scrollIntoView({ behavior: 'smooth' })} leading={<IconTile icon={CreditCard} />} title="Plan and billing" sub={plan.charAt(0).toUpperCase() + plan.slice(1)} />
                </ul>
            </section>

            <section>
                <SectionHeader title="Appearance" />
                <div className="flex rounded-2xl bg-slate-200/60 p-1 dark:bg-white/5" role="group" aria-label="Appearance">
                    {THEMES.map(({ id, label, icon: Icon }) => (
                        <button key={id} type="button" aria-pressed={theme === id} onClick={() => setTheme(id)} className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-2 text-sm font-semibold transition ${theme === id ? 'bg-panel text-ink shadow-sm dark:bg-white/15 dark:text-white' : 'text-slate-600 hover:text-ink dark:hover:text-white'}`}><Icon className="h-4 w-4" aria-hidden="true" />{label}</button>
                    ))}
                </div>
            </section>

            <PlanBilling />
            <DriveBackup />

            <section>
                <SectionHeader title="Account" />
                <ul className="panel rows">
                    {providers.map((p) => (
                        <Row key={p} onClick={() => toggleSocial(p)} leading={<span className="grid h-11 w-11 shrink-0 place-items-center text-ink dark:text-white"><SocialLogo provider={p} /></span>} title={SOCIAL_NAMES[p]} sub={connected(p) ? 'Opens this ledger' : 'Connect to sign in without a password'}
                            trailing={<span className="text-sm font-semibold text-brand-strong">{connected(p) ? 'Disconnect' : 'Connect'}</span>} />
                    ))}
                    {hasPassword && <Row chevron onClick={() => setSheet('password')} leading={<IconTile icon={LockKeyhole} />} title="Change password" />}
                    <Row onClick={() => setSheet('signout')} leading={<IconTile icon={LogOut} tone="bg-red-600/10 text-red-600" />} title={<span className="text-red-600">Sign out</span>} />
                    <Row chevron href="/legal/delete-account" leading={<IconTile icon={UserRoundX} />} title="Request account deletion" />
                </ul>
            </section>

            <GlassSheet open={sheet === 'name'} onClose={close} title="Business name">
                <TextForm key={String(sheet)} id="s-name" label="Shown on reminders and invoices" initial={profile.businessName} required maxLength={120}
                    save={(v) => api('/api/vendor/profile', { method: 'PATCH', json: { businessName: v } }).then(() => { saved({ businessName: v }); toast.success('Business name updated'); window.dispatchEvent(new Event('kada:profile')); })} />
            </GlassSheet>
            <GlassSheet open={sheet === 'upi'} onClose={close} title="UPI ID for payments">
                <p className="mb-4 text-sm text-slate-500">Reminders will include a UPI link so customers can pay you in one tap from their own UPI app.</p>
                <TextForm key={String(sheet)} id="s-upi" label="UPI ID" placeholder="yourshop@okaxis" initial={profile.upiId || ''} noSpaces
                    save={(v) => api('/api/vendor/profile', { method: 'PATCH', json: { upiId: v || null } }).then(() => { saved({ upiId: v || null }); toast.success(v ? 'UPI ID saved' : 'UPI ID removed'); })} />
            </GlassSheet>
            <GlassSheet open={sheet === 'gst'} onClose={close} title="GST details"><GstSettingsForm onSaved={close} /></GlassSheet>
            <GlassSheet open={sheet === 'password'} onClose={close} title="Change password"><ChangePasswordForm onSaved={close} /></GlassSheet>
            <GlassSheet open={sheet === 'signout'} onClose={close} title="Sign out?">
                <p className="text-sm text-slate-600">Your ledger stays safe. Sign in again at any time with {waysIn}.</p>
                <div className="mt-5 grid grid-cols-2 gap-3"><button type="button" onClick={close} className={secondaryBtn}>Cancel</button><button type="button" onClick={signOut} className={`${brandBtn} !h-12`}>Sign out</button></div>
            </GlassSheet>
        </div>
    );
}

function TextForm({ id, label, initial, save, noSpaces, ...input }: { id: string; label: string; initial: string; save: (value: string) => Promise<unknown>; noSpaces?: boolean; required?: boolean; maxLength?: number; placeholder?: string }) {
    const [value, setValue] = useState(initial);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');
    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError('');
        try {
            await save(value.trim());
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save it');
            setBusy(false);
        }
    };
    return (
        <form onSubmit={submit} className="space-y-4">
            <div>
                <label htmlFor={id} className={labelCls}>{label}</label>
                <input id={id} {...input} {...(noSpaces ? { autoCapitalize: 'none', spellCheck: false, inputMode: 'email' as const } : {})} value={value} onChange={(e) => setValue(noSpaces ? e.target.value.replace(/\s/g, '') : e.target.value)} className={fieldCls} />
                {error && <p role="alert" className="mt-1.5 text-sm text-red-600">{error}</p>}
            </div>
            <button type="submit" disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Saving…' : 'Save'}</button>
        </form>
    );
}
