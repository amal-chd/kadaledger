'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import AuthShell, { authButton, authInput, authLabel } from '@/components/auth/AuthShell';
import { api } from '@/lib/client/api';

/** Names the shop after sign-up. The dashboard sends accounts without a business name here. */
export default function Onboarding() {
    const router = useRouter();
    const [ownerName, setOwnerName] = useState('');
    const [businessName, setBusinessName] = useState('');
    const [address, setAddress] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => { if (!localStorage.getItem('token')) router.replace('/login'); }, [router]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (!ownerName.trim() || !businessName.trim()) return setError('Enter your name and your shop’s name.');
        setLoading(true);
        setError(null);
        try {
            await api('/api/vendor/profile', { method: 'PATCH', json: { name: ownerName.trim(), businessName: businessName.trim(), address: address.trim() } });
            const plan = new URLSearchParams(window.location.search).get('plan');
            router.push(plan ? `/dashboard/settings?plan=${encodeURIComponent(plan)}#billing` : '/dashboard');
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not save your shop. Try again.');
            setLoading(false);
        }
    };

    return (
        <AuthShell title={<>Your shop, <span className="text-brand-wash">on one page</span></>}
            lead="These details head your khata, reminders and invoices."
            points={['Credit and payments for every customer', 'Reminders with your UPI link', 'GST invoices that update stock']}>
            <h1 className="font-display text-3xl font-bold tracking-tight text-ink">Name your shop</h1>
            <p className="mt-2 text-[15px] text-slate-500">You can change this later in Settings.</p>
            {error && <p role="alert" className="mt-6 rounded-xl border border-red-100 bg-red-50 px-4 py-3 text-sm font-medium text-red-700">{error}</p>}
            <form onSubmit={submit} className="mt-8 space-y-5">
                <label className="block"><span className={authLabel}>Shop name</span><input required maxLength={120} autoComplete="organization" value={businessName} onChange={(e) => setBusinessName(e.target.value)} placeholder="Amit General Store" className={authInput} /></label>
                <label className="block"><span className={authLabel}>Your name</span><input required maxLength={120} autoComplete="name" value={ownerName} onChange={(e) => setOwnerName(e.target.value)} placeholder="Amit Kumar" className={authInput} /></label>
                <label className="block"><span className={authLabel}>Address (optional)</span><textarea rows={3} maxLength={500} autoComplete="street-address" value={address} onChange={(e) => setAddress(e.target.value)} className={authInput} /></label>
                <button type="submit" disabled={loading} className={authButton}>{loading ? 'Saving…' : 'Open my ledger'}</button>
            </form>
        </AuthShell>
    );
}
