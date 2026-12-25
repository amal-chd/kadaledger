'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import {
    Activity, Bell, CreditCard, History, Layers, LayoutDashboard, LogOut, Menu, MessageSquare, Search, Settings, Store, Wallet, Wrench, X,
} from 'lucide-react';
import { adminApi, ConfirmProvider, cx } from '@/components/admin/ui';

const NAV = [
    { group: null, items: [{ href: '/admin', label: 'Overview', icon: LayoutDashboard }] },
    { group: 'Customers', items: [{ href: '/admin/vendors', label: 'Shops', icon: Store }] },
    {
        group: 'Money', items: [
            { href: '/admin/revenue', label: 'Revenue', icon: Wallet },
            { href: '/admin/plans', label: 'Plans & pricing', icon: Layers },
            { href: '/admin/transactions', label: 'Ledger activity', icon: CreditCard },
        ],
    },
    {
        group: 'Engage', items: [
            { href: '/admin/notifications', label: 'Push campaigns', icon: Bell },
            { href: '/admin/whatsapp', label: 'WhatsApp templates', icon: MessageSquare },
        ],
    },
    {
        group: 'System', items: [
            { href: '/admin/audit', label: 'Activity log', icon: History },
            { href: '/admin/settings', label: 'Settings', icon: Settings },
        ],
    },
];

function tokenEmail(): string | null {
    try {
        const token = localStorage.getItem('admin_token');
        if (!token) return null;
        const payload = JSON.parse(atob(token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
        if (payload.role !== 'ADMIN' || (payload.exp && payload.exp * 1000 < Date.now())) return null;
        return String(payload.email || 'admin');
    } catch {
        return null;
    }
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
    const pathname = usePathname();
    const router = useRouter();
    const [open, setOpen] = useState(false);
    const [email, setEmail] = useState<string | null>(null);
    const [settings, setSettings] = useState<{ maintenanceMode?: boolean; adminName?: string } | null>(null);
    const [source, setSource] = useState<string | null>(null);
    const [query, setQuery] = useState('');
    const searchRef = useRef<HTMLInputElement>(null);
    const isLogin = pathname === '/admin/login';

    useEffect(() => {
        if (isLogin) return;
        const who = tokenEmail();
        if (!who) {
            localStorage.removeItem('admin_token');
            router.replace('/admin/login');
            return;
        }
        setEmail(who);
    }, [isLogin, router]);

    useEffect(() => {
        if (isLogin || !email) return;
        adminApi<{ maintenanceMode?: boolean; adminName?: string; dataSource?: string }>('/api/admin/settings')
            .then(s => { setSettings(s); setSource(s?.dataSource ?? null); }).catch(() => {});
    }, [isLogin, email, pathname]);

    useEffect(() => setOpen(false), [pathname]);

    // "/" or ⌘K jumps to shop search from anywhere.
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            const typing = e.target instanceof HTMLElement && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName);
            if ((e.key === 'k' && (e.metaKey || e.ctrlKey)) || (e.key === '/' && !typing)) {
                e.preventDefault();
                searchRef.current?.focus();
            }
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);

    if (isLogin) return <>{children}</>;
    if (!email) return <div className="min-h-screen bg-slate-50" />;

    const active = (href: string) => (href === '/admin' ? pathname === '/admin' : pathname.startsWith(href));
    const logout = () => { localStorage.removeItem('admin_token'); router.replace('/admin/login'); };
    const search = (e: React.FormEvent) => {
        e.preventDefault();
        const q = query.trim();
        router.push(q ? `/admin/vendors?search=${encodeURIComponent(q)}` : '/admin/vendors');
        searchRef.current?.blur();
    };

    const sidebar = (
        <div className="flex h-full flex-col">
            <div className="flex h-14 items-center gap-2.5 px-4">
                <span className="grid h-8 w-8 place-items-center rounded-lg bg-[#c4532b] font-display text-sm font-bold text-white">K</span>
                <div className="leading-tight">
                    <p className="text-sm font-semibold text-slate-900">Kada Ledger</p>
                    <p className="text-[11px] text-slate-500">Admin console</p>
                </div>
            </div>
            <nav aria-label="Admin" className="flex-1 space-y-5 overflow-y-auto px-3 py-3">
                {NAV.map(section => (
                    <div key={section.group ?? 'top'}>
                        {section.group && <p className="mb-1 px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">{section.group}</p>}
                        <ul className="space-y-0.5">
                            {section.items.map(item => (
                                <li key={item.href}>
                                    <Link
                                        href={item.href}
                                        aria-current={active(item.href) ? 'page' : undefined}
                                        className={cx('flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm transition',
                                            active(item.href) ? 'bg-white font-medium text-slate-900 shadow-sm ring-1 ring-slate-200' : 'text-slate-600 hover:bg-slate-200/60 hover:text-slate-900')}
                                    >
                                        <item.icon className={cx('h-4 w-4', active(item.href) ? 'text-[#c4532b]' : 'text-slate-400')} aria-hidden />
                                        {item.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </div>
                ))}
            </nav>
            <div className="border-t border-slate-200 p-3">
                <div className="flex items-center gap-2.5 rounded-lg px-2 py-1.5">
                    <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-slate-200 text-xs font-semibold text-slate-700">
                        {(settings?.adminName || email).slice(0, 1).toUpperCase()}
                    </span>
                    <div className="min-w-0 flex-1 leading-tight">
                        <p className="truncate text-sm font-medium text-slate-900">{settings?.adminName || 'Admin'}</p>
                        <p className="truncate text-xs text-slate-500">{email}</p>
                    </div>
                    <button type="button" onClick={logout} className="rounded-md p-1.5 text-slate-400 hover:bg-slate-200 hover:text-slate-700" aria-label="Sign out" title="Sign out">
                        <LogOut className="h-4 w-4" />
                    </button>
                </div>
            </div>
        </div>
    );

    return (
        <div className="admin-ui">
        <ConfirmProvider>
            <div className="min-h-screen bg-slate-50 text-slate-900 [color-scheme:light]">
                <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 border-r border-slate-200 bg-slate-100/70 lg:block">{sidebar}</aside>
                {open && (
                    <div className="fixed inset-0 z-40 lg:hidden">
                        <div className="absolute inset-0 bg-slate-900/30" onClick={() => setOpen(false)} />
                        <aside className="absolute inset-y-0 left-0 w-64 border-r border-slate-200 bg-slate-50 shadow-xl">
                            <button type="button" onClick={() => setOpen(false)} className="absolute right-2 top-3 rounded-md p-2 text-slate-500 hover:bg-slate-200" aria-label="Close menu"><X className="h-4 w-4" /></button>
                            {sidebar}
                        </aside>
                    </div>
                )}
                <div className="lg:pl-60">
                    <header className="sticky top-0 z-20 flex h-14 items-center gap-3 border-b border-slate-200 bg-white/85 px-4 backdrop-blur sm:px-6">
                        <button type="button" onClick={() => setOpen(true)} className="-ml-1 rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu"><Menu className="h-5 w-5" /></button>
                        <form onSubmit={search} role="search" className="relative w-full max-w-md">
                            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
                            <input
                                ref={searchRef}
                                value={query}
                                onChange={e => setQuery(e.target.value)}
                                placeholder="Search shops by name, phone or ID"
                                aria-label="Search shops"
                                className="h-9 w-full rounded-lg border-0 bg-slate-100 pl-9 pr-12 text-sm text-slate-900 placeholder:text-slate-500 outline-none ring-1 ring-inset ring-transparent focus:bg-white focus:ring-2 focus:ring-[#c4532b]"
                            />
                            <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-slate-300 bg-white px-1.5 text-[10px] font-medium text-slate-500 sm:block">⌘K</kbd>
                        </form>
                        <div className="ml-auto flex items-center gap-2">
                            {source === 'emulator' && (
                                <span className="hidden items-center gap-1.5 rounded-full bg-sky-50 px-2.5 py-1 text-xs font-medium text-sky-700 ring-1 ring-inset ring-sky-200 sm:flex">
                                    <Wrench className="h-3 w-3" aria-hidden />Local test data
                                </span>
                            )}
                            {settings?.maintenanceMode && (
                                <Link href="/admin/settings" className="flex items-center gap-1.5 rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 ring-1 ring-inset ring-amber-200">
                                    <Activity className="h-3 w-3" aria-hidden />Maintenance on
                                </Link>
                            )}
                        </div>
                    </header>
                    <main className="mx-auto w-full max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 lg:py-8">{children}</main>
                </div>
            </div>
        </ConfirmProvider>
        </div>
    );
}
