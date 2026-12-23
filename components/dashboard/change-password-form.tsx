'use client';

import { useState } from 'react';
import toast from 'react-hot-toast';
import { brandBtn } from '@/components/dashboard/ui';
import { fieldCls, labelCls } from '@/components/ui/glass-sheet';
import { authApi, PASSWORD_MIN } from '@/lib/auth-client';

/** Change password (requires the current one). */
export default function ChangePasswordForm({ onSaved }: { onSaved: () => void }) {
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
            const token = localStorage.getItem('token');
            const result = await authApi.changePassword(token || '', current, next);
            if (!result?.success) throw new Error('Could not confirm the password change. Sign in again.');
            if (result.access_token && token === localStorage.getItem('token')) localStorage.setItem('token', result.access_token);
            toast.success('Password changed');
            onSaved();
        } catch (err: any) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    };

    const field = (id: string, label: string, value: string, set: (v: string) => void, autoComplete: string) => (
        <div>
            <label htmlFor={id} className={labelCls}>{label}</label>
            <input id={id} type="password" required autoComplete={autoComplete} value={value} onChange={(e) => set(e.target.value)} className={fieldCls} />
        </div>
    );
    return (
        <form onSubmit={submit} className="space-y-4">
            {field('pw-current', 'Current password', current, setCurrent, 'current-password')}
            {field('pw-next', 'New password', next, setNext, 'new-password')}
            {field('pw-confirm', 'New password again', confirm, setConfirm, 'new-password')}
            {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
            <button type="submit" disabled={busy} className={`${brandBtn} w-full`}>{busy ? 'Changing…' : 'Change password'}</button>
        </form>
    );
}
