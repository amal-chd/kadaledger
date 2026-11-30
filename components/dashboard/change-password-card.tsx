'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { KeyRound } from 'lucide-react';
import { authApi, PASSWORD_MIN } from '@/lib/auth-client';

/** Change password (requires the current one). */
export default function ChangePasswordCard() {
    const [current, setCurrent] = useState('');
    const [next, setNext] = useState('');
    const [confirm, setConfirm] = useState('');
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        setError(null);
        if (next.length < PASSWORD_MIN) return setError(`Use at least ${PASSWORD_MIN} characters for the new password`);
        if (next !== confirm) return setError('The new passwords do not match');
        setBusy(true);
        try {
            await authApi.changePassword(localStorage.getItem('token') || '', current, next);
            toast.success('Password changed');
            setCurrent(''); setNext(''); setConfirm('');
        } catch (err: any) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const input = 'w-full px-4 py-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl focus:ring-2 focus:ring-blue-600 outline-none';
    return (
        <section className="space-y-4 mt-10">
            <div className="flex items-center gap-2">
                <KeyRound size={20} className="text-slate-500" />
                <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Security</h2>
            </div>
            <form onSubmit={submit} className="rounded-2xl border border-slate-200 dark:border-slate-800 p-6 grid gap-4 md:grid-cols-3" aria-label="Change password">
                <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Current password
                    <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} className={input} />
                </label>
                <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
                    New password
                    <input type="password" autoComplete="new-password" required minLength={PASSWORD_MIN} value={next} onChange={(e) => setNext(e.target.value)} className={input} />
                </label>
                <label className="space-y-1.5 text-sm font-semibold text-slate-700 dark:text-slate-300">
                    Confirm new password
                    <input type="password" autoComplete="new-password" required value={confirm} onChange={(e) => setConfirm(e.target.value)} className={input} />
                </label>
                {error && <p role="alert" className="md:col-span-3 text-sm text-red-600">{error}</p>}
                <div className="md:col-span-3 flex justify-end">
                    <button type="submit" disabled={busy} className="px-5 py-2.5 rounded-xl bg-slate-900 dark:bg-blue-600 text-white font-semibold disabled:opacity-50">
                        {busy ? 'Changing…' : 'Change password'}
                    </button>
                </div>
            </form>
        </section>
    );
}
