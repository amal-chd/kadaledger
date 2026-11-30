'use client';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
    ArrowRight, BarChart3, BellRing, BookOpen, Boxes, ChevronDown, FileText, HelpCircle, LifeBuoy, Lock,
    Menu, ReceiptText, Smartphone, Truck, Users, X, type LucideIcon,
} from 'lucide-react';
import BrandLockup from '@/components/brand/BrandLockup';

type NavLink = { label: string; href: string; description?: string; icon?: LucideIcon };
type NavMenu = { id: string; label: string; match: string[]; columns: { title: string; links: NavLink[] }[]; footer?: NavLink };

// Every link points at a real page or section (no "#" placeholders).
const menus: NavMenu[] = [
    {
        id: 'product',
        label: 'Product',
        match: ['/features'],
        columns: [
            {
                title: 'Khata',
                links: [
                    { label: 'Customer khata', href: '/features#customers', description: 'Credit, payments, due dates', icon: Users },
                    { label: 'Supplier khata', href: '/features#suppliers', description: 'What you owe, and when', icon: Truck },
                    { label: 'Reminders with UPI', href: '/features#reminders', description: 'WhatsApp + exact-amount pay link', icon: BellRing },
                    { label: 'Statements', href: '/features#statements', description: 'PDF with running balance', icon: FileText },
                ],
            },
            {
                title: 'Billing and stock',
                links: [
                    { label: 'GST invoices', href: '/features#invoices', description: 'CGST/SGST or IGST, HSN', icon: ReceiptText },
                    { label: 'Inventory', href: '/features#inventory', description: 'Stock, low-stock alerts', icon: Boxes },
                    { label: 'GSTR-1 summary', href: '/features#invoices', description: 'B2B, B2C and HSN tables', icon: BarChart3 },
                ],
            },
            {
                title: 'Everywhere',
                links: [
                    { label: 'Phone and web', href: '/features#apps', description: 'One account, same numbers', icon: Smartphone },
                    { label: 'Security', href: '/features#security', description: 'Undo with audit trail', icon: Lock },
                ],
            },
        ],
        footer: { label: 'See all features', href: '/features' },
    },
    {
        id: 'resources',
        label: 'Resources',
        match: ['/blog', '/resources', '/contact'],
        columns: [
            { title: 'Learn', links: [{ label: 'Guides', href: '/blog', icon: BookOpen }, { label: 'Help centre', href: '/resources', icon: HelpCircle }] },
            { title: 'Help', links: [{ label: 'FAQs', href: '/#faq', icon: HelpCircle }, { label: 'Contact us', href: '/contact', icon: LifeBuoy }] },
        ],
    },
];
const directLinks: NavLink[] = [{ label: 'Pricing', href: '/pricing' }, { label: 'About', href: '/about' }];
const isActive = (pathname: string, prefixes: string[]) => prefixes.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export default function MarketingHeader() {
    const pathname = usePathname() || '/';
    const [mobileOpen, setMobileOpen] = useState(false);
    const [openMenu, setOpenMenu] = useState<string | null>(null);
    const [scrolled, setScrolled] = useState(false);
    const navRef = useRef<HTMLElement>(null);
    const closeTimer = useRef<number | null>(null);

    const [lastPath, setLastPath] = useState(pathname);
    if (lastPath !== pathname) {
        setLastPath(pathname);
        setMobileOpen(false);
        setOpenMenu(null);
    }

    useEffect(() => {
        const onScroll = () => setScrolled(window.scrollY > 8);
        onScroll();
        window.addEventListener('scroll', onScroll, { passive: true });
        return () => window.removeEventListener('scroll', onScroll);
    }, []);
    useEffect(() => {
        const onDown = (e: MouseEvent) => { if (navRef.current && !navRef.current.contains(e.target as Node)) setOpenMenu(null); };
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpenMenu(null); setMobileOpen(false); } };
        document.addEventListener('mousedown', onDown);
        window.addEventListener('keydown', onKey);
        return () => { document.removeEventListener('mousedown', onDown); window.removeEventListener('keydown', onKey); };
    }, []);
    useEffect(() => {
        document.body.style.overflow = mobileOpen ? 'hidden' : '';
        return () => { document.body.style.overflow = ''; };
    }, [mobileOpen]);

    const hoverOpen = (id: string) => { if (closeTimer.current) window.clearTimeout(closeTimer.current); setOpenMenu(id); };
    const hoverClose = () => {
        if (closeTimer.current) window.clearTimeout(closeTimer.current);
        closeTimer.current = window.setTimeout(() => setOpenMenu(null), 120);
    };

    return (
        <>
            <a href="#main-content" className="skip-link">Skip to content</a>
            <header id="top" className="sticky top-0 z-50 px-3 pt-3 sm:px-5">
                <div className={`mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 rounded-2xl bg-white/95 pl-4 pr-2.5 ring-1 ring-ink/5 backdrop-blur-xl transition-shadow sm:pl-5 ${scrolled || openMenu ? 'shadow-[0_12px_32px_-12px_rgba(11,27,51,0.25)]' : 'shadow-[0_4px_18px_-10px_rgba(11,27,51,0.18)]'}`}>
                    <Link href="/" aria-label="Kada Ledger home" className="flex shrink-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-strong">
                        <BrandLockup size={32} />
                    </Link>

                    <nav ref={navRef} aria-label="Main" className="hidden flex-1 items-center justify-center gap-1 lg:flex">
                        {menus.map((menu) => {
                            const open = openMenu === menu.id;
                            const active = isActive(pathname, menu.match);
                            return (
                                <div key={menu.id} className="relative" onMouseEnter={() => hoverOpen(menu.id)} onMouseLeave={hoverClose}>
                                    <button type="button" aria-expanded={open} aria-controls={`menu-${menu.id}`} onClick={() => setOpenMenu(open ? null : menu.id)}
                                        className={`flex items-center gap-1 rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${open || active ? 'bg-brand-soft text-ink' : 'text-slate-600 hover:bg-slate-50 hover:text-ink'}`}>
                                        {menu.label}
                                        <ChevronDown className={`h-3.5 w-3.5 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                                    </button>
                                    {open ? (
                                        <div id={`menu-${menu.id}`} className="absolute left-1/2 top-full z-50 -translate-x-1/2 pt-3">
                                            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl shadow-slate-900/10">
                                                <div className={`grid gap-8 p-6 ${menu.columns.length === 3 ? 'w-[760px] grid-cols-3' : 'w-[480px] grid-cols-2'}`}>
                                                    {menu.columns.map((col) => (
                                                        <div key={col.title}>
                                                            <p className="px-2 text-xs font-medium text-slate-500">{col.title}</p>
                                                            <ul className="mt-2 space-y-0.5">
                                                                {col.links.map((link) => {
                                                                    const Icon = link.icon;
                                                                    return (
                                                                        <li key={link.label}>
                                                                            <Link href={link.href} onClick={() => setOpenMenu(null)} className="group flex gap-3 rounded-xl p-2 transition-colors hover:bg-slate-50">
                                                                                {Icon ? <span className="grid h-8 w-8 shrink-0 place-items-center rounded-lg bg-brand-soft text-brand-strong ring-1 ring-inset ring-brand-wash/60"><Icon className="h-4 w-4" aria-hidden="true" /></span> : null}
                                                                                <span className="min-w-0 self-center">
                                                                                    <span className="block text-sm font-medium text-ink group-hover:text-brand-strong">{link.label}</span>
                                                                                    {link.description ? <span className="block text-xs text-slate-500">{link.description}</span> : null}
                                                                                </span>
                                                                            </Link>
                                                                        </li>
                                                                    );
                                                                })}
                                                            </ul>
                                                        </div>
                                                    ))}
                                                </div>
                                                {menu.footer ? (
                                                    <Link href={menu.footer.href} onClick={() => setOpenMenu(null)} className="flex items-center justify-between border-t border-slate-100 bg-slate-50 px-8 py-3.5 text-sm font-medium text-ink hover:text-brand-strong">
                                                        {menu.footer.label}<ArrowRight className="h-4 w-4" aria-hidden="true" />
                                                    </Link>
                                                ) : null}
                                            </div>
                                        </div>
                                    ) : null}
                                </div>
                            );
                        })}
                        {directLinks.map((link) => (
                            <Link key={link.href} href={link.href} aria-current={pathname === link.href ? 'page' : undefined}
                                className={`rounded-full px-3.5 py-2 text-sm font-medium transition-colors ${pathname === link.href ? 'bg-brand-soft text-ink' : 'text-slate-600 hover:bg-slate-50 hover:text-ink'}`}>
                                {link.label}
                            </Link>
                        ))}
                    </nav>

                    <div className="hidden shrink-0 items-center gap-2 lg:flex">
                        <Link href="/login" className="rounded-full px-4 py-2 text-sm font-medium text-slate-700 hover:text-ink">Log in</Link>
                        <Link href="/register" className="group inline-flex h-11 items-center gap-2.5 rounded-full bg-sun pl-5 pr-1.5 text-sm font-semibold text-ink transition-colors hover:bg-[#ffc824]">
                            Start free
                            <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-sun transition-transform group-hover:translate-x-0.5" aria-hidden="true"><ArrowRight className="h-4 w-4" strokeWidth={2.5} /></span>
                        </Link>
                    </div>

                    <button type="button" onClick={() => setMobileOpen((v) => !v)} aria-label={mobileOpen ? 'Close menu' : 'Open menu'} aria-expanded={mobileOpen} aria-controls="mobile-menu"
                        className="grid h-10 w-10 place-items-center rounded-full text-slate-700 ring-1 ring-slate-200 lg:hidden">
                        {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                    </button>
                </div>
            </header>
            {/* Outside <header>: its backdrop-filter would trap position:fixed children. */}
            {mobileOpen ? (
                <div id="mobile-menu" className="fixed inset-x-3 bottom-0 top-[84px] z-40 overflow-y-auto rounded-t-2xl bg-white shadow-2xl ring-1 ring-ink/5 sm:inset-x-5 lg:hidden">
                    <div className="mx-auto max-w-7xl px-5 pb-32 pt-4 sm:px-8">
                        {menus.map((menu) => (
                            <details key={menu.id} className="group border-b border-slate-100 py-1" open={isActive(pathname, menu.match)}>
                                <summary className="flex cursor-pointer list-none items-center justify-between py-3 text-base font-medium text-ink [&::-webkit-details-marker]:hidden">
                                    {menu.label}<ChevronDown className="h-4 w-4 text-slate-400 transition-transform group-open:rotate-180" aria-hidden="true" />
                                </summary>
                                <ul className="grid grid-cols-1 gap-1 pb-3 sm:grid-cols-2">
                                    {menu.columns.flatMap((c) => c.links).map((link) => (
                                        <li key={link.label}><Link href={link.href} onClick={() => setMobileOpen(false)} className="block rounded-lg px-2 py-2 text-[15px] text-slate-600 hover:bg-slate-50 hover:text-ink">{link.label}</Link></li>
                                    ))}
                                    {menu.footer ? <li><Link href={menu.footer.href} className="block rounded-lg px-2 py-2 text-[15px] font-medium text-brand-strong">{menu.footer.label}</Link></li> : null}
                                </ul>
                            </details>
                        ))}
                        {directLinks.map((link) => <Link key={link.href} href={link.href} className="block border-b border-slate-100 py-4 text-base font-medium text-ink">{link.label}</Link>)}
                    </div>
                    <div className="fixed inset-x-3 bottom-0 grid grid-cols-2 gap-3 border-t border-slate-200 bg-white p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] sm:inset-x-5">
                        <Link href="/login" className="inline-flex h-12 items-center justify-center rounded-full text-[15px] font-semibold text-slate-900 ring-1 ring-inset ring-slate-300">Log in</Link>
                        <Link href="/register" className="inline-flex h-12 items-center justify-center rounded-full bg-sun text-[15px] font-semibold text-ink">Start free</Link>
                    </div>
                </div>
            ) : null}
        </>
    );
}
