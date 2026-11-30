'use client';
import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import Link from 'next/link';
import toast from 'react-hot-toast';
import { Eye, EyeOff } from 'lucide-react';
import { authApi, PASSWORD_MIN } from '@/lib/auth-client';
import AuthShell, { authButton, authInput, authLabel } from '@/components/auth/AuthShell';

const PLAN_NAMES: Record<string, string> = { MONTHLY: 'Monthly', YEARLY: 'Yearly', LIFETIME: 'Lifetime' };

function RegisterContent() {
    const [businessName, setBusinessName] = useState('');
    const [phone, setPhone] = useState('');
    const [password, setPassword] = useState('');
    const [confirmPassword, setConfirmPassword] = useState('');
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const router = useRouter();
    const plan = useSearchParams().get('plan')?.toUpperCase() ?? '';

    const handleRegister = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        if (password.length < PASSWORD_MIN) return setError(`Use a password of at least ${PASSWORD_MIN} characters`);
        if (password !== confirmPassword) return setError('Passwords do not match');
        setLoading(true);
        try {
            const { access_token } = await authApi.register({ businessName, phoneNumber: phone, password });
            localStorage.setItem('token', access_token);
            toast.success('Account created');
            router.push('/onboarding');
        } catch (err: any) {
            setError(err.message || 'Registration failed');
        } finally {
            setLoading(false);
        }
    };

    return (
        <AuthShell title={<>Start your <span className="text-brand-wash">free khata</span> in a minute</>}
            lead="Record credit and payments, send reminders with a UPI link, bill with GST and keep stock in check."
            points={['Free to start — no card needed', 'Works on phone and web', 'Your records are never quietly changed']}>
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Create your account</h1>
            <p className="mt-2 text-[15px] text-slate-500">
                {PLAN_NAMES[plan] ? <>You picked the <b className="text-ink">{PLAN_NAMES[plan]}</b> plan — you can upgrade right after signing up.</> : 'It takes less than a minute.'}
            </p>
            {error && <p role="alert" className="mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
            <form onSubmit={handleRegister} className="mt-8 space-y-5">
                <label className="block">
                    <span className={authLabel}>Business name</span>
                    <input required maxLength={120} autoComplete="organization" value={businessName} onChange={(e) => setBusinessName(e.target.value)} className={authInput} placeholder="e.g. Demo Kirana Store" />
                </label>
                <label className="block">
                    <span className={authLabel}>Phone number</span>
                    <input required type="tel" inputMode="tel" autoComplete="username" value={phone} onChange={(e) => setPhone(e.target.value)} className={authInput} placeholder="98460 12345" />
                </label>
                <label className="block">
                    <span className={authLabel}>Password</span>
                    <span className="relative block">
                        <input required type={showPassword ? 'text' : 'password'} minLength={PASSWORD_MIN} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${authInput} pr-12`} placeholder={`At least ${PASSWORD_MIN} characters`} />
                        <button type="button" onClick={() => setShowPassword((v) => !v)} aria-label={showPassword ? 'Hide password' : 'Show password'} className="absolute right-2 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-full text-slate-400 hover:bg-slate-100 hover:text-slate-600">
                            {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                        </button>
                    </span>
                </label>
                <label className="block">
                    <span className={authLabel}>Confirm password</span>
                    <input required type={showPassword ? 'text' : 'password'} autoComplete="new-password" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} className={authInput} />
                </label>
                <button type="submit" disabled={loading} className={authButton}>
                    {loading ? <span className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-label="Creating account" /> : 'Create free account'}
                </button>
                <p className="text-center text-xs leading-5 text-slate-500">
                    By creating an account you agree to the <Link href="/legal/terms" className="underline hover:text-ink">Terms</Link> and <Link href="/legal/privacy" className="underline hover:text-ink">Privacy policy</Link>.
                </p>
            </form>
            <p className="mt-8 text-center text-[15px] text-slate-600">
                Already have an account? <Link href="/login" className="font-semibold text-brand-strong hover:underline">Sign in</Link>
            </p>
        </AuthShell>
    );
}

export default function RegisterPage() {
    return (
        <Suspense fallback={<div className="grid min-h-screen place-items-center bg-white"><span className="h-10 w-10 animate-spin rounded-full border-4 border-slate-200 border-t-brand" aria-label="Loading" /></div>}>
            <RegisterContent />
        </Suspense>
    );
}
