'use client';

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronRight, FileText, Link2, Link2Off, QrCode, Truck, UserPlus } from 'lucide-react';
import AuthShell, { AuthAction, AuthError, AuthField, LedgerCover, NameOnLabel, OpenedToday, authLink } from '@/components/auth/AuthShell';
import { BRAND_TILE, IconTile, LoadError, Spinner } from '@/components/dashboard/ui';
import { api, ApiError } from '@/lib/client/api';
import { finishSetup, openFirst } from '@/lib/client/setup';
import { formatMoney } from '@/lib/client/reminder';

type Profile = { businessName?: string | null; currency: string; upiId?: string | null };
type Step = 'name' | 'upi' | 'start';
const UPI = /^[A-Za-z0-9._-]{2,256}@[A-Za-z][A-Za-z0-9]{1,63}$/;

/** After sign-up, as in the app: a UPI ID for reminders (India), then the first thing to do. */
export default function Onboarding() {
    const router = useRouter();
    const [profile, setProfile] = useState<Profile | null>(null);
    const [step, setStep] = useState<Step>('upi');
    const [name, setName] = useState('');
    const [upi, setUpi] = useState('');
    const [busy, setBusy] = useState(false);
    const [problem, setProblem] = useState<string | null>(null);
    const [failed, setFailed] = useState<string | null>(null);

    const afterName = (p: Profile): Step => (p.currency === 'INR' ? 'upi' : 'start');
    const load = useCallback(() => {
        if (!localStorage.getItem('token')) return router.replace('/login');
        api<Profile>('/api/vendor/profile').then((p) => {
            setProfile(p);
            setUpi(p.upiId || '');
            setStep(p.businessName ? afterName(p) : 'name');
            setFailed(null);
        }, (e) => (e instanceof ApiError && e.status === 401 ? router.replace('/login') : setFailed(e.message)));
    }, [router]);
    useEffect(() => { load(); }, [load]);

    if (failed) return <div className="kada-app kada-light grid min-h-dvh place-items-center p-4"><LoadError message={failed} onRetry={load} /></div>;
    if (!profile) return <div className="kada-app kada-light grid min-h-dvh place-items-center"><Spinner /></div>;

    const india = profile.currency === 'INR';
    const save = async (change: Partial<Profile>, next: (p: Profile) => Step) => {
        setBusy(true);
        setProblem(null);
        try {
            await api('/api/vendor/profile', { method: 'PATCH', json: change });
            const p = { ...profile, ...change };
            setProfile(p);
            setStep(next(p));
        } catch (e) {
            setProblem(e instanceof Error ? e.message : 'Could not save it. Try again.');
        } finally {
            setBusy(false);
        }
    };
    const submitName = (e: React.FormEvent) => {
        e.preventDefault();
        if (!name.trim()) return setProblem('Enter your business name');
        void save({ businessName: name.trim() }, afterName);
    };
    const submitUpi = (e: React.FormEvent) => {
        e.preventDefault();
        const value = upi.trim();
        if (value === (profile.upiId || '')) { setProblem(null); setStep('start'); return; }
        if (value && !UPI.test(value)) return setProblem('Enter a UPI ID like yourname@bank');
        void save({ upiId: value || null }, () => 'start');
    };
    const finish = (to: string, form?: 'customer' | 'supplier') => {
        finishSetup();
        if (form) openFirst(form);
        const plan = new URLSearchParams(window.location.search).get('plan');
        router.push(plan && to === '/dashboard' ? `/dashboard/settings?plan=${encodeURIComponent(plan)}#billing` : to);
    };
    const signOut = <button type="button" disabled={busy} onClick={() => { localStorage.removeItem('token'); router.replace('/login'); }} className={authLink}>Sign out</button>;

    if (step === 'name') return (
        <AuthShell title="Name your ledger" trailing={signOut}>
            <form onSubmit={submitName} className="mt-6 flex flex-1 flex-col md:flex-none">
                <NameOnLabel value={name} onChange={(v) => { setName(v); setProblem(null); }} error={problem} />
                <p className="mt-5 text-[15px] leading-6 text-slate-600">Use the name your customers know. It appears on reminders and invoices, and you can change it later.</p>
                <AuthAction busy={busy} busyLabel="Saving…">Continue</AuthAction>
            </form>
        </AuthShell>
    );

    if (step === 'upi') {
        const linked = UPI.test(upi.trim());
        return (
            <AuthShell key="upi" step={1} steps={2} trailing={signOut} title="Let customers pay you in one tap" lead="Add your UPI ID and your reminders carry a payment link.">
                <form onSubmit={submitUpi} className="mt-8 flex flex-1 flex-col md:flex-none">
                    <AuthField label="UPI ID (optional)" icon={QrCode} placeholder="yourshop@bank" inputMode="email" autoCapitalize="none" autoCorrect="off" spellCheck={false} disabled={busy} error={problem} value={upi} onChange={(e) => { setUpi(e.target.value.replace(/\s/g, '')); setProblem(null); }} />
                    <p className="mb-2 mt-6 text-sm font-medium text-slate-600">What your customer sees</p>
                    <div className="rounded-[22px] rounded-tl-md border border-slate-200 bg-white p-4 text-ink">
                        <p className="break-words leading-6">Hello Lakshmi, this is a friendly reminder from {profile.businessName}.<br />Your outstanding balance is {formatMoney(500, 'INR')}.</p>
                        <p className={`mt-2 flex items-center gap-2 font-bold transition-colors ${linked ? 'text-emerald-600' : 'text-slate-500'}`}>{linked ? <Link2 className="h-5 w-5" aria-hidden="true" /> : <Link2Off className="h-5 w-5" aria-hidden="true" />}{linked ? 'Pay by UPI' : 'Your payment link goes here'}</p>
                    </div>
                    <AuthAction busy={busy} busyLabel="Saving…">{upi.trim() ? 'Continue' : 'Skip for now'}</AuthAction>
                </form>
            </AuthShell>
        );
    }

    const first = [
        { icon: UserPlus, title: 'Add a customer', body: 'Start with someone who owes you', go: () => finish('/dashboard/customers', 'customer') },
        { icon: FileText, title: 'Make an invoice', body: 'Bill a sale', go: () => finish('/dashboard/invoices/new') },
        { icon: Truck, title: 'Add a supplier', body: 'Track what you owe', go: () => finish('/dashboard/suppliers', 'supplier') },
    ];
    return (
        <AuthShell key="start" step={india ? 2 : undefined} steps={2} back={india ? () => setStep('upi') : undefined} trailing={signOut}>
            <LedgerCover small><p className="line-clamp-2 break-words text-[23px] font-extrabold leading-tight tracking-tight">{profile.businessName}</p><OpenedToday /></LedgerCover>
            <h1 className="mt-7 font-display text-[30px] font-bold leading-tight tracking-tight text-ink">Your ledger is ready</h1>
            <p className="mt-2 text-base text-slate-600">What would you like to do first?</p>
            <ul className="panel rows mt-5">{first.map((f) => (
                <li key={f.title}><button type="button" onClick={f.go} className="flex min-h-[64px] w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-slate-50">
                    <IconTile icon={f.icon} tone={BRAND_TILE} /><span className="flex-1"><span className="block text-[15px] font-semibold text-ink">{f.title}</span><span className="block text-[13px] text-slate-500">{f.body}</span></span><ChevronRight className="h-5 w-5 text-slate-400" aria-hidden="true" />
                </button></li>
            ))}</ul>
            {problem && <AuthError>{problem}</AuthError>}
            <AuthAction onClick={() => finish('/dashboard')}>Open my ledger</AuthAction>
        </AuthShell>
    );
}
