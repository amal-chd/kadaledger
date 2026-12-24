'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { CheckCircle2, Circle, Lock, Phone } from 'lucide-react';
import { authApi, AuthRequestError, PASSWORD_MIN, REGISTER_PHONE } from '@/lib/auth-client';
import { validateBusinessName, validatePassword, validatePhone } from '@/lib/auth-validation';
import { openSession } from '@/lib/client/session';
import SocialButtons from '@/components/auth/SocialButtons';
import AuthShell, { AuthAction, AuthError, AuthField, AuthLegal, NameOnLabel, authLink } from '@/components/auth/AuthShell';

const problem = (check: () => unknown) => { try { check(); return null; } catch (e) { return (e as Error).message; } };

/** Two steps, as in the app: name the ledger, then choose how to open it. */
export default function RegisterPage() {
    const router = useRouter();
    const [step, setStep] = useState(1);
    const [businessName, setBusinessName] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [tried, setTried] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<{ message: string; taken?: boolean } | null>(null);

    const nameProblem = problem(() => validateBusinessName(businessName));
    const phoneProblem = problem(() => validatePhone(phone));
    const passwordProblem = problem(() => validatePassword(password, { phone }));
    const go = (to: number) => { setStep(to); setTried(false); setError(null); };

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy) return;
        setTried(true);
        if (step === 1) { if (!nameProblem) go(2); return; }
        if (phoneProblem || passwordProblem) return;
        setBusy(true);
        setError(null);
        try {
            const account = await authApi.register({ businessName, phoneNumber: phone, password });
            router.push(openSession({ ...account, created: true }, window.location.search));
        } catch (err) {
            setError({ message: err instanceof Error ? err.message : 'Could not finish signup. If your account was created, sign in to continue.', taken: err instanceof AuthRequestError && err.status === 409 });
            setBusy(false);
        }
    };

    return (
        <AuthShell step={step} steps={2} back={step === 1 ? '/' : () => !busy && go(1)} title={step === 1 ? 'Name your ledger' : 'Keep it safe'} lead={step === 1 ? undefined : 'Choose how you open this ledger.'}>
            <form key={step} onSubmit={submit} noValidate className="mt-6 flex flex-1 flex-col md:flex-none">
                {step === 1 ? <>
                    <p className="mb-3 text-sm text-slate-600">New accounts get 14 days of Pro, then Free. No automatic charge.</p>
                    <NameOnLabel value={businessName} onChange={setBusinessName} error={tried ? nameProblem : null} />
                    <p className="mt-5 text-[15px] leading-6 text-slate-600">Use the name your customers know. It appears on reminders and invoices, and you can change it later.</p>
                    <AuthAction footer={<Link href="/login" className={authLink}>Already have an account? Sign in</Link>}>Continue</AuthAction>
                </> : <>
                    <SocialButtons intent={{ from: 'register', businessName: businessName.trim() }} disabled={busy} onError={(m) => setError(m ? { message: m } : null)} />
                    <div className="space-y-4">
                        <AuthField label="Phone number" icon={Phone} type="tel" inputMode="tel" autoComplete="username" hint="Outside India, start with your country code, like +971" error={tried ? phoneProblem : null} value={phone} onChange={(e) => { setPhone(e.target.value); setError(null); }} />
                        <AuthField label="Password" icon={Lock} password autoComplete="new-password" error={tried ? passwordProblem : null} value={password} onChange={(e) => setPassword(e.target.value)} />
                    </div>
                    <ul className="mt-4 space-y-1.5">
                        <Check met={password.length >= PASSWORD_MIN}>{PASSWORD_MIN} or more characters</Check>
                        <Check met={password.length >= PASSWORD_MIN && !passwordProblem}>Not your phone number or an easy guess</Check>
                    </ul>
                    {error && <AuthError action={error.taken && <button type="button" onClick={() => { sessionStorage.setItem(REGISTER_PHONE, phone.trim()); router.push('/login'); }} className="mt-1 font-semibold underline">Sign in with this number</button>}>{error.message}</AuthError>}
                    <AuthAction busy={busy} busyLabel="Opening your ledger…" footer={<AuthLegal />}>Create account</AuthAction>
                </>}
            </form>
        </AuthShell>
    );
}

function Check({ met, children }: { met: boolean; children: React.ReactNode }) {
    const Icon = met ? CheckCircle2 : Circle;
    return <li className={`flex items-center gap-2 text-sm ${met ? 'text-emerald-600' : 'text-slate-600'}`}><Icon className="h-[19px] w-[19px] shrink-0" aria-hidden="true" /><span>{children}<span className="sr-only">, {met ? 'done' : 'not yet'}</span></span></li>;
}
