'use client';

import { useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Eye, EyeOff, Lock, ShieldCheck, User } from 'lucide-react';

import { socialOffered, startSocial } from '@/lib/client/social';
import { SocialLogo } from '@/components/auth/SocialButtons';

/** Sign-in for the operations console. Keeps the console's own dark theme. */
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

    const field = 'h-12 w-full rounded-xl border border-slate-700 bg-slate-950/60 pl-11 text-white outline-none transition placeholder:text-slate-500 focus:border-blue-500 focus:ring-2 focus:ring-blue-500/30';

    return (
        <div className="flex min-h-dvh items-center justify-center bg-slate-950 px-4 py-10 [background:radial-gradient(80%_60%_at_50%_0%,rgb(37_99_235/0.18),transparent_70%),#020617]">
            <main className="w-full max-w-[420px]">
                <div className="mb-8 flex flex-col items-center text-center">
                    <img src="/brand/kada-mark.svg" alt="" className="h-14 w-14" />
                    <h1 className="mt-5 font-display text-[28px] font-bold tracking-tight text-white">Operations console</h1>
                    <p className="mt-1.5 flex items-center gap-1.5 text-sm text-slate-400"><ShieldCheck className="h-4 w-4" aria-hidden="true" />Kada Ledger staff only</p>
                </div>

                <div className="rounded-2xl border border-slate-800 bg-slate-900/80 p-6 shadow-2xl shadow-black/40 sm:p-8">
                    {socialOffered.includes('google') && (
                        <>
                            <button type="button" disabled={loading}
                                onClick={() => { setError(null); startSocial('google', { from: 'login', search: '' }).catch(() => setError('Could not open Google sign-in. Please try again.')); }}
                                className="flex h-12 w-full items-center justify-center gap-3 rounded-xl bg-white px-4 font-semibold text-slate-900 transition hover:bg-slate-100 disabled:opacity-60">
                                <SocialLogo provider="google" />Continue with Google
                            </button>
                            <div className="my-6 flex items-center gap-3 text-xs text-slate-500"><span className="h-px flex-1 bg-slate-800" />or with email<span className="h-px flex-1 bg-slate-800" /></div>
                        </>
                    )}
                    <form onSubmit={handleLogin} className="space-y-5" noValidate>
                        <div>
                            <label htmlFor={`${id}-email`} className="mb-1.5 block text-sm font-medium text-slate-300">Email or username</label>
                            <div className="relative">
                                <User className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                                <input id={`${id}-email`} type="text" inputMode="email" autoComplete="username" autoFocus required value={email} onChange={(e) => setEmail(e.target.value)}
                                    placeholder="admin@kadaledger.com" className={`${field} pr-4`} />
                            </div>
                        </div>
                        <div>
                            <label htmlFor={`${id}-password`} className="mb-1.5 block text-sm font-medium text-slate-300">Password</label>
                            <div className="relative">
                                <Lock className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
                                <input id={`${id}-password`} type={shown ? 'text' : 'password'} autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)}
                                    className={`${field} pr-12`} />
                                <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'}
                                    className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white">
                                    {shown ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                                </button>
                            </div>
                        </div>
                        {error && <p role="alert" className="rounded-xl bg-red-500/10 px-4 py-3 text-sm font-medium text-red-300">{error}</p>}
                        <button type="submit" disabled={loading || !email.trim() || !password}
                            className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-blue-600 font-semibold text-white transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-50">
                            {loading && <span aria-hidden="true" className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />}
                            {loading ? 'Signing in…' : 'Sign in'}
                        </button>
                    </form>
                </div>
            </main>
        </div>
    );
}
