'use client';
import { useCallback, useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Link from 'next/link';
import { Menu, X, Home, BarChart3, Users, CreditCard, FileText, Settings, Package, Landmark, Truck, ListOrdered, BookOpenText, LifeBuoy, Plus, CalendarClock, Wallet } from 'lucide-react';
import BrandLockup from '@/components/brand/BrandLockup';

import GlobalSearch from '@/components/dashboard/global-search';
import { CustomerViewProvider } from '@/contexts/customer-view-context';
import { DataRefreshProvider } from '@/contexts/data-refresh-context';
import CustomerQuickViewModal from '@/components/dashboard/customer-quick-view-modal';
import { ModeToggle } from '@/components/dashboard/mode-toggle';

const API_URL = '/api';

export default function DashboardLayout({
    children,
}: {
    children: React.ReactNode;
}) {
    const router = useRouter();
    const pathname = usePathname();
    const [checking, setChecking] = useState(true);
    const [profile, setProfile] = useState<any>(null);
    const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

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
            setChecking(false);
        }
    }, [router]);

    useEffect(() => {
        void checkProfile();
    }, [checkProfile]);

    if (checking) {
        return (
            <div className="flex min-h-screen items-center justify-center bg-[#f7f8fa] dark:bg-[#0b1220]">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-200 border-t-brand" aria-label="Loading" />
            </div>
        );
    }

    const sub = profile?.subscription;
    const planLabel = sub
        ? `${String(sub.planType || 'Free').charAt(0)}${String(sub.planType || 'Free').slice(1).toLowerCase()} plan${sub.status === 'EXPIRED' ? ' · expired' : sub.daysLeft != null ? ` · ${sub.daysLeft} days left` : ''}`
        : 'Your business';
    const isActive = (href: string) => pathname === href || (href !== '/dashboard' && pathname.startsWith(href));

    return (
        <DataRefreshProvider>
            <CustomerViewProvider>
                <div className="flex min-h-screen bg-[#f7f8fa] font-sans text-slate-700 transition-colors dark:bg-[#0b1220] dark:text-slate-300">
                    <CustomerQuickViewModal />

                    {isMobileSidebarOpen && (
                        <div className="fixed inset-0 z-30 bg-ink/40 backdrop-blur-sm lg:hidden" onClick={() => setIsMobileSidebarOpen(false)} aria-hidden="true" />
                    )}

                    <aside aria-label="Dashboard navigation"
                        className={`fixed inset-y-0 left-0 z-40 flex w-[272px] flex-col border-r border-slate-200/80 bg-white/80 backdrop-blur-2xl backdrop-saturate-150 transition-transform lg:bg-white duration-300 ease-out dark:border-white/5 dark:bg-[#0f172a]/80 lg:dark:bg-[#0f172a] print:hidden lg:sticky lg:top-0 lg:h-[100dvh] lg:translate-x-0 ${isMobileSidebarOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full'}`}>
                        <div className="flex h-16 shrink-0 items-center justify-between px-5">
                            <Link href="/dashboard" onClick={() => setIsMobileSidebarOpen(false)} className="flex items-center rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand">
                                <span className="dark:hidden"><BrandLockup size={28} /></span>
                                <span className="hidden dark:inline"><BrandLockup size={28} variant="dark" /></span>
                            </Link>
                            <button onClick={() => setIsMobileSidebarOpen(false)} aria-label="Close navigation" className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 lg:hidden dark:hover:bg-white/5">
                                <X size={20} />
                            </button>
                        </div>

                        <div className="px-4">
                            <Link href="/dashboard/settings" onClick={() => setIsMobileSidebarOpen(false)} className="flex items-center gap-2.5 rounded-2xl border border-slate-200 bg-slate-50/70 p-2.5 transition hover:border-slate-300 dark:border-white/10 dark:bg-white/5">
                                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-ink font-display text-sm font-bold text-sun">{String(profile?.businessName || 'K').trim().charAt(0).toUpperCase()}</span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-[13px] font-semibold text-ink dark:text-white">{profile?.businessName || 'Your business'}</span>
                                    <span className={`block truncate text-[11px] ${sub?.status === 'EXPIRED' ? 'text-red-600' : 'text-slate-500'}`}>{planLabel}</span>
                                </span>
                            </Link>
                        </div>

                        <nav className="mt-5 flex-1 space-y-5 overflow-y-auto px-4 pb-4">
                            {NAV.map((group) => (
                                <div key={group.label}>
                                    <p className="px-2.5 pb-2 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{group.label}</p>
                                    <ul className="space-y-0.5">
                                        {group.items.map((item) => {
                                            const active = isActive(item.href);
                                            const Icon = item.icon;
                                            return (
                                                <li key={item.href}>
                                                    <Link href={item.href} onClick={() => setIsMobileSidebarOpen(false)} aria-current={active ? 'page' : undefined}
                                                        className={`group flex h-10 items-center gap-2.5 rounded-xl px-3 text-[13px] font-medium transition-colors ${active ? 'bg-brand-soft text-brand-deep dark:bg-brand/15 dark:text-brand-wash' : 'text-slate-600 hover:bg-slate-100 hover:text-ink dark:text-slate-400 dark:hover:bg-white/5 dark:hover:text-white'}`}>
                                                        <Icon className={`h-[18px] w-[18px] shrink-0 ${active ? 'text-brand' : 'text-slate-400 group-hover:text-slate-600 dark:group-hover:text-slate-200'}`} strokeWidth={active ? 2.2 : 1.9} />
                                                        <span className="flex-1 truncate">{item.label}</span>
                                                    </Link>
                                                </li>
                                            );
                                        })}
                                    </ul>
                                </div>
                            ))}
                        </nav>

                        <div className="shrink-0 space-y-2 border-t border-slate-200/80 p-4 dark:border-white/5">
                            <Link href="/resources" className="flex h-9 items-center gap-2 rounded-xl px-2 text-[12px] font-medium text-slate-500 transition hover:bg-slate-100 hover:text-ink dark:hover:bg-white/5 dark:hover:text-white">
                                <LifeBuoy className="h-4 w-4" /> Help &amp; guides
                            </Link>
                            <Link href="/dashboard/invoices/new" onClick={() => setIsMobileSidebarOpen(false)} className="flex h-10 items-center justify-center gap-1.5 rounded-xl bg-ink text-[13px] font-semibold text-white transition hover:bg-ink-soft dark:bg-white dark:text-ink dark:hover:bg-slate-100">
                                <Plus className="h-4 w-4" strokeWidth={2.5} /> New invoice
                            </Link>
                        </div>
                    </aside>

                    <div className="flex min-w-0 flex-1 flex-col">
                        <header className="liquid-glass sticky top-0 z-20 flex h-16 items-center gap-3 !rounded-none !border-x-0 !border-t-0 px-4 print:hidden sm:px-6">
                            <button onClick={() => setIsMobileSidebarOpen(true)} aria-label="Open navigation" className="rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden dark:text-slate-300 dark:hover:bg-white/5">
                                <Menu size={22} />
                            </button>
                            <div className="min-w-0 max-w-xl flex-1"><GlobalSearch /></div>
                            <div className="ml-auto flex items-center gap-2"><ModeToggle /></div>
                        </header>
                        <main className="dashboard-content relative min-w-0 flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
                            {children}
                        </main>
                    </div>
                </div>
            </CustomerViewProvider>
        </DataRefreshProvider>
    );
}

const NAV: { label: string; items: { href: string; label: string; icon: typeof Home }[] }[] = [
    { label: 'Overview', items: [
        { href: '/dashboard', label: 'Home', icon: Home },
        { href: '/dashboard/analytics', label: 'Analytics', icon: BarChart3 },
    ] },
    { label: 'Khata', items: [
        { href: '/dashboard/customers', label: 'Customers', icon: Users },
        { href: '/dashboard/collections', label: 'Collections', icon: CalendarClock },
        { href: '/dashboard/suppliers', label: 'Suppliers', icon: Truck },
        { href: '/dashboard/transactions', label: 'All entries', icon: ListOrdered },
    ] },
    { label: 'Billing & stock', items: [
        { href: '/dashboard/invoices', label: 'Invoices', icon: FileText },
        { href: '/dashboard/inventory', label: 'Inventory', icon: Package },
        { href: '/dashboard/gst', label: 'GST returns', icon: Landmark },
    ] },
    { label: 'Accounts', items: [
        { href: '/dashboard/expenses', label: 'Expenses', icon: Wallet },
        { href: '/dashboard/banking', label: 'Bank accounts', icon: CreditCard },
        { href: '/dashboard/reports', label: 'Financial statements', icon: BookOpenText },
        { href: '/dashboard/settings', label: 'Settings', icon: Settings },
    ] },
];
