'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import AuthShell, { AuthAction, AuthError, AuthLegal, NameOnLabel, authLink } from '@/components/auth/AuthShell';
import { Spinner } from '@/components/dashboard/ui';
import { authApi, AuthRequestError } from '@/lib/auth-client';
import { validateBusinessName } from '@/lib/auth-validation';
import { openSession } from '@/lib/client/session';
import { SOCIAL_NAMES, takeSocialReturn, type SocialReturn } from '@/lib/client/social';

const HOME = { login: '/login', register: '/register', settings: '/dashboard/settings' };
const message = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Please try again.');

/** Where Google and Apple send people back: sign in, name a new ledger, or finish connecting from Settings. */
export default function SocialCallbackPage() {
    const router = useRouter();
    const [answer, setAnswer] = useState<SocialReturn | null>(null);
    const [naming, setNaming] = useState(false);
    const [name, setName] = useState('');
    const [nameProblem, setNameProblem] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const started = useRef(false);

    useEffect(() => {
        if (started.current) return; // the answer can be read only once
        started.current = true;
        const a = takeSocialReturn(window.location.hash);
        // Keep the token out of the address bar and the history.
        window.history.replaceState(null, '', window.location.pathname);
        if (!a) { setError('This sign-in has ended. Please start again.'); return; }
        setAnswer(a);
        const home = HOME[a.from] + (a.from === 'settings' ? '' : a.search);
        if (!a.idToken) { router.replace(home); return; }
        const body = { provider: a.provider, idToken: a.idToken, nonce: a.nonce };
        if (a.from === 'settings') {
            authApi.connectSocial(localStorage.getItem('token') ?? '', body).then(() => {
                toast.success(`${SOCIAL_NAMES[a.provider]} connected`);
                router.replace(home);
            }, (e) => setError(message(e)));
            return;
        }
        authApi.social({ ...body, businessName: a.businessName }).then(
            (session) => router.replace(openSession(session, a.search)),
            (e) => (e instanceof AuthRequestError && e.status === 404 ? setNaming(true) : setError(message(e))),
        );
    }, [router]);

    const open = async (e: React.FormEvent) => {
        e.preventDefault();
        if (busy || !answer?.idToken) return;
        try { validateBusinessName(name); } catch (err) { setNameProblem(message(err)); return; }
        setBusy(true);
        setError(null);
        try {
            router.replace(openSession(await authApi.social({ provider: answer.provider, idToken: answer.idToken, nonce: answer.nonce, businessName: name }), answer.search));
        } catch (err) {
            setError(message(err));
            setBusy(false);
        }
    };

    if (naming && answer) return (
        <AuthShell back="/login" title="Name your ledger">
            <form onSubmit={open} noValidate className="mt-6 flex flex-1 flex-col md:flex-none">
                <NameOnLabel value={name} onChange={(v) => { setName(v); setNameProblem(null); }} error={nameProblem} />
                <p className="mt-5 text-[15px] leading-6 text-slate-600">Use the name your customers know. It appears on reminders and invoices, and you can change it later.</p>
                <p className="mt-3 text-[15px] leading-6 text-slate-600">Already keep a ledger with your phone number? <Link href="/login" className="font-semibold text-brand-strong underline">Sign in with it</Link> first, then connect {SOCIAL_NAMES[answer.provider]} in Settings.</p>
                {error && <AuthError>{error}</AuthError>}
                <AuthAction busy={busy} busyLabel="Opening your ledger…" footer={<AuthLegal />}>Open my ledger</AuthAction>
            </form>
        </AuthShell>
    );
    if (error) {
        const settings = answer?.from === 'settings';
        return (
            <AuthShell title={settings ? `${SOCIAL_NAMES[answer.provider]} isn't connected` : 'That did not work'}>
                <AuthError>{error}</AuthError>
                <AuthAction onClick={() => router.replace(settings ? HOME.settings : '/login')} footer={!settings && <Link href="/register" className={authLink}>Create an account</Link>}>{settings ? 'Back to Settings' : 'Back to sign in'}</AuthAction>
            </AuthShell>
        );
    }
    return <div className="kada-app kada-light grid min-h-dvh place-items-center" role="status" aria-label="Signing you in"><Spinner /></div>;
}
