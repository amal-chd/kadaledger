'use client';
import { useCallback, useEffect, useState } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import GlobalSearch from '@/components/dashboard/global-search';
import { DataRefreshProvider } from '@/contexts/data-refresh-context';
import { ConfirmProvider } from '@/contexts/confirm-context';
import { QuickAddProvider } from '@/contexts/quick-add-context';
import { PhoneNew, PhoneTabs, SideBar } from '@/components/dashboard/app-nav';
import { setupPending } from '@/lib/client/setup';
import { LoadError, Spinner } from '@/components/dashboard/ui';

const API_URL = '/api';

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const router = useRouter();
    // As in the app, only Home has the search bar on phones; other pages bring their own search and buttons.
    const home = usePathname() === '/dashboard';
    const [checking, setChecking] = useState(true);
    const [profile, setProfile] = useState<any>(null);
    const [failed, setFailed] = useState(false);

    const checkProfile = useCallback(async () => {
        const token = localStorage.getItem('token');
        if (!token) {
            router.push('/login');
            return;
        }

        try {
            const res = await fetch(`${API_URL}/vendor/profile`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (!res.ok) {
                if (res.status === 401) {
                    localStorage.removeItem('token');
                    router.push('/login');
                } else {
                    setFailed(true);
                }
                return;
            }

            const data = await res.json();
            setProfile(data);

            if (!data.businessName || setupPending(data.id)) {
                router.push('/onboarding');
            } else {
                setChecking(false);
            }

        } catch (e) {
            console.error('Profile check failed', e);
            setFailed(true);
        }
    }, [router]);

    useEffect(() => {
        void checkProfile();
        const refresh = () => void checkProfile();
        window.addEventListener('kada:profile', refresh);
        return () => window.removeEventListener('kada:profile', refresh);
    }, [checkProfile]);

    if (failed) return (
        <div className="kada-app grid min-h-dvh place-items-center p-4">
            <LoadError message="Could not open your ledger. Check your connection and try again." onRetry={() => { setFailed(false); void checkProfile(); }} />
        </div>
    );
    if (checking) return <div className="kada-app grid min-h-dvh place-items-center"><Spinner /></div>;

    const sub = profile?.subscription;
    const plan = String(sub?.planType || 'Free');
    const planLabel = sub
        ? `${plan.charAt(0)}${plan.slice(1).toLowerCase()} plan${sub.status === 'EXPIRED' ? ' · expired' : sub.daysLeft != null ? ` · ${sub.daysLeft} days left` : ''}`
        : 'Your business';

    return (
        <DataRefreshProvider>
                <QuickAddProvider><ConfirmProvider>
                    <div className="kada-app flex min-h-dvh font-sans text-slate-700 dark:text-slate-300">
                        <SideBar businessName={profile?.businessName} planLabel={planLabel} expired={sub?.status === 'EXPIRED'} />
                        <div className="flex min-w-0 flex-1 flex-col">
                            {home && <header className="sticky top-0 z-20 flex h-[68px] shrink-0 items-center gap-2 bg-paper/90 px-4 backdrop-blur-xl print:hidden md:hidden">
                                <div className="min-w-0 flex-1"><GlobalSearch /></div>
                                <PhoneNew />
                            </header>}
                            <main className={`dashboard-content relative min-w-0 flex-1 px-4 pb-32 sm:px-6 md:pb-8 md:pt-5 ${home ? 'pt-2' : 'pt-[max(16px,env(safe-area-inset-top))]'}`}>
                                {children}
                            </main>
                        </div>
                        <PhoneTabs />
                    </div>
                </ConfirmProvider></QuickAddProvider>
        </DataRefreshProvider>
    );
}
