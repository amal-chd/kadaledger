'use client';
import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { authApi } from '@/lib/auth-client';
import AuthShell, { authButton, authInput, authLabel } from '@/components/auth/AuthShell';

export default function LoginPage() {
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const router = useRouter();

    const handleLogin = async (e: React.FormEvent) => {
        e.preventDefault();
        setLoading(true);
        setError(null);
        try {
            const { access_token, role } = await authApi.login({ phoneNumber: phone, password });
            if (role === 'ADMIN') {
                localStorage.setItem('admin_token', access_token);
                localStorage.removeItem('token');
            } else {
                localStorage.setItem('token', access_token);
                localStorage.removeItem('admin_token');
            }
            toast.success('Signed in');
            const search = new URLSearchParams(window.location.search);
            const plan = search.get('plan');
            const destination = search.get('billing') === '1'
                ? `/dashboard/settings${plan ? `?plan=${encodeURIComponent(plan)}` : ''}#billing`
                : '/dashboard';
            router.push(role === 'ADMIN' ? '/admin' : destination);
        } catch (err: any) {
            setError(err.message || 'Sign-in failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell title={<>Welcome back to your <span className="text-brand-wash">khata</span></>}
            lead="Balances, invoices and stock — exactly where you left them, on phone and web."
            points={['Every amount exact to the paisa', 'Corrections kept in the history', 'GST invoices and stock in one place']}>
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Sign in</h1>
            <p className="mt-2 text-[15px] text-slate-500">Use the phone number and password for your shop.</p>
            {error && <p role="alert" className="mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
            <form onSubmit={handleLogin} className="mt-8 space-y-5">
                <label className="block">
                    <span className={authLabel}>Phone number</span>
                    <input type="tel" autoComplete="username" inputMode="tel" required value={phone} onChange={(e) => setPhone(e.target.value)} className={authInput} placeholder="98460 12345" />
                </label>
                <label className="block">
                    <span className="mb-1.5 flex items-center justify-between text-sm font-medium text-slate-700">
                        Password
                        {/* No self-service reset yet (needs SMS/email codes); support verifies ownership and resets it. */}
                        <Link href="/contact" className="text-xs font-semibold text-brand-strong hover:underline">Forgot? Contact support</Link>
                    </span>
                    <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} className={authInput} />
                </label>
                <button type="submit" disabled={loading} className={authButton}>
                    {loading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-label="Signing in" /> : 'Sign in'}
                </button>
            </form>
            <p className="mt-8 text-center text-[15px] text-slate-600">
                New to Kada Ledger? <Link href="/register" className="font-semibold text-brand-strong hover:underline">Create a free account</Link>
            </p>
        </AuthShell>
    );
}
