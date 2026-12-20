'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import GlobalSearch from '@/components/dashboard/global-search';
import { CustomerViewProvider } from '@/contexts/customer-view-context';
import { DataRefreshProvider } from '@/contexts/data-refresh-context';
import CustomerQuickViewModal from '@/components/dashboard/customer-quick-view-modal';
import { QuickAddProvider } from '@/contexts/quick-add-context';
import { PhoneNew, PhoneTabs, SideBar } from '@/components/dashboard/app-nav';
import { LoadError, Spinner } from '@/components/dashboard/ui';
import { ModeToggle } from '@/components/dashboard/mode-toggle';

const API_URL = '/api';

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const router = useRouter();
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

            if (!data.businessName) {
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
            <CustomerViewProvider>
                <QuickAddProvider>
                    <div className="kada-app flex min-h-dvh font-sans text-slate-700 dark:text-slate-300">
                        <CustomerQuickViewModal />
                        <SideBar businessName={profile?.businessName} planLabel={planLabel} expired={sub?.status === 'EXPIRED'} />
                        <div className="flex min-w-0 flex-1 flex-col">
                            <header className="sticky top-0 z-20 flex h-[72px] shrink-0 items-center gap-3 bg-paper/90 px-4 backdrop-blur-xl print:hidden sm:px-6">
                                <div className="min-w-0 max-w-xl flex-1"><GlobalSearch /></div>
                                <div className="ml-auto flex shrink-0 gap-2"><ModeToggle /><PhoneNew /></div>
                            </header>
                            <main className="dashboard-content relative min-w-0 flex-1 px-4 pb-32 pt-2 sm:px-6 md:pb-10">
                                {children}
                            </main>
                        </div>
                        <PhoneTabs />
                    </div>
                </QuickAddProvider>
            </CustomerViewProvider>
        </DataRefreshProvider>
    );
}
