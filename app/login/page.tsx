'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Lock, Mail, MessageSquareText, Phone } from 'lucide-react';
import { authApi, REGISTER_PHONE } from '@/lib/auth-client';
import AuthShell, { AuthAction, AuthError, AuthField, authLink } from '@/components/auth/AuthShell';
import GlassSheet, { primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';

export default function LoginPage() {
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [forgot, setForgot] = useState(false);
    const router = useRouter();

    // Sign-up found this number already has a ledger.
    useEffect(() => {
        const known = sessionStorage.getItem(REGISTER_PHONE);
        if (known) { setPhone(known); sessionStorage.removeItem(REGISTER_PHONE); }
    }, []);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
            const { access_token, role } = await authApi.login({ phoneNumber: phone, password });
            const admin = role === 'ADMIN';
            localStorage.setItem(admin ? 'admin_token' : 'token', access_token);
            localStorage.removeItem(admin ? 'token' : 'admin_token');
            const search = new URLSearchParams(window.location.search);
            const plan = search.get('plan');
            router.push(admin ? '/admin' : search.get('billing') === '1' ? `/dashboard/settings${plan ? `?plan=${encodeURIComponent(plan)}` : ''}#billing` : '/dashboard');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Sign-in failed. Please try again.');
            setBusy(false);
        }
    };

    return (
        <AuthShell title="Welcome back" lead="Sign in and pick up where you left off." back="/">
            <form onSubmit={submit} className="mt-8 flex flex-1 flex-col md:flex-none">
                <div className="space-y-4">
                    <AuthField label="Phone number" icon={Phone} type="tel" inputMode="tel" autoComplete="username" required value={phone} onChange={(e) => setPhone(e.target.value)} />
                    <AuthField label="Password" icon={Lock} password autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
                </div>
                {error && <AuthError>{error}</AuthError>}
                <div className="mt-1 text-right"><button type="button" onClick={() => setForgot(true)} className={authLink}>Forgot password?</button></div>
                <AuthAction busy={busy} busyLabel="Signing in…" footer={<Link href="/register" className={authLink}>New to Kada Ledger? Create an account</Link>}>Sign in</AuthAction>
            </form>
            {/* No self-service reset yet (needs SMS or email codes); support checks ownership and resets it. */}
            <GlassSheet open={forgot} onClose={() => setForgot(false)} title="Reset your password">
                <p className="text-sm text-slate-600">Our support team checks that the ledger is yours and then sets a new password with you. Write to us with your phone number and business name.</p>
                <div className="mt-5 grid gap-3">
                    <a href="mailto:support@thekada.in?subject=Kada%20Ledger%20password%20reset" className={primaryBtn}><Mail className="h-4 w-4" aria-hidden="true" /> Email support</a>
                    <Link href="/contact" className={`${secondaryBtn} gap-1.5`}><MessageSquareText className="h-4 w-4" aria-hidden="true" /> Use the contact form</Link>
                </div>
            </GlassSheet>
        </AuthShell>
    );
}
