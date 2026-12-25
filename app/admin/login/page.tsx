'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';

import { socialOffered, startSocial } from '@/lib/client/social';
import { SocialLogo } from '@/components/auth/SocialButtons';

/** Sign-in for the operations console, in the console's light theme. */
export default function AdminLogin() {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [shown, setShown] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const router = useRouter();
    const id = useId();

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const res = await fetch('/api/admin/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email: email.trim(), password }),
            });
            if (!res.ok) {
                setError(res.status === 401 ? 'That email and password do not match an admin account.'
                    : res.status === 429 ? 'Too many attempts. Wait a few minutes, then try again.'
                        : 'The console could not be reached. Please try again.');
                return;
            }
            const data = await res.json();
            localStorage.setItem('admin_token', data.access_token);
            localStorage.removeItem('token');
            router.push('/admin');
        } catch {
            setError('No connection. Check your network and try again.');
        } finally {
            setLoading(false);
        }
    };

    const field = 'h-11 w-full rounded-lg border border-slate-300 bg-white pl-11 text-slate-900 shadow-sm outline-none transition placeholder:text-slate-400 focus:border-[#c4532b] focus:ring-2 focus:ring-[#c4532b]/25';

    return (
        <div className="admin-ui flex min-h-dvh items-center justify-center bg-slate-50 px-4 py-10 [color-scheme:light] [background:radial-gradient(70%_50%_at_50%_0%,rgb(196_83_43/0.08),transparent_70%),#f8fafc]">
            <main className="w-full max-w-[420px]">
                <div className="mb-8 flex flex-col items-center text-center">
                    <img src="/brand/kada-mark.svg" alt="" className="h-14 w-14" />
                    <h1 className="mt-5 font-display text-[26px] font-semibold tracking-tight text-slate-900">Admin console</h1>
                    <p className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-500"><ShieldCheck className="h-4 w-4" aria-hidden="true" />Kada Ledger staff only</p>
                </div>

                <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-[0_1px_3px_rgba(15,23,42,0.06),0_12px_32px_-12px_rgba(15,23,42,0.12)] sm:p-8">
                    {socialOffered.includes('google') && (
                        <>
                            <button type="button" disabled={loading}
                                onClick={() => { setError(null); startSocial('google', { from: 'login', search: '' }).catch(() => setError('Could not open Google sign-in. Please try again.')); }}
                                className="flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-slate-300 bg-white px-4 font-medium text-slate-900 shadow-sm transition hover:bg-slate-50 disabled:opacity-60">
                                <SocialLogo provider="google" />Continue with Google
                            </button>
                            <div className="my-6 flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-slate-200" />or with email<span className="h-px flex-1 bg-slate-200" /></div>
                        </>
                    )}
                    <form onSubmit={handleLogin} className="space-y-5" noValidate>
                        <div>
                            <label htmlFor={`${id}-email`} className="mb-1.5 block text-sm font-medium text-slate-700">Email or username</label>
                            <div className="relative">
                                <User className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                                <input id={`${id}-email`} type="text" inputMode="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)}
                                    placeholder="admin@kadaledger.com" className={`${field} pr-4`} />
                            </div>
                        </div>
                        <div>
                            <label htmlFor={`${id}-password`} className="mb-1.5 block text-sm font-medium text-slate-700">Password</label>
                            <div className="relative">
                                <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                                <input id={`${id}-password`} type={shown ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
                                    className={`${field} pr-12`} />
                                <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'}
                                    className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700">
                                    {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>
                        {error && <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm font-medium text-red-800">{error}</p>}
                        <button type="submit" disabled={loading || !email.trim() || !password}
                            className="flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-slate-900 font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-50">
                            {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
                            {loading ? 'Signing in…' : 'Sign in'}
                        </button>
                    </form>
                </div>
            </main>
        </div>
    );
}
