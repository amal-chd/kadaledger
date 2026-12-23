import Link from 'next/link';
import BrandLockup from '@/components/brand/BrandLockup';
import { ArrowRight, Smartphone } from 'lucide-react';

// Real destinations only.
const linkGroups: { title: string; links: [string, string][] }[] = [
    {
        title: 'Product',
        links: [
            ['Customer khata', '/features#customers'],
            ['Supplier khata', '/features#suppliers'],
            ['GST invoices', '/features#invoices'],
            ['Inventory', '/features#inventory'],
            ['Reminders with UPI', '/features#reminders'],
            ['Pricing', '/pricing'],
        ],
    },
    {
        title: 'Resources',
        links: [
            ['Guides', '/blog'],
            ['Help centre', '/resources'],
            ['FAQs', '/#faq'],
            ['Contact', '/contact'],
        ],
    },
    {
        title: 'Company',
        links: [
            ['About', '/about'],
            ['Log in', '/login'],
            ['Start free', '/register'],
            ['Android app', 'https://play.google.com/store/apps/details?id=com.thekadaledger.app'],
        ],
    },
];

export default function Footer() {
    return (
        <footer className="relative isolate mt-8 overflow-hidden rounded-t-[40px] bg-ink text-slate-300">
            <div aria-hidden="true" className="absolute -right-24 -top-24 -z-10 h-72 w-72 rounded-full bg-brand/20 blur-3xl" />
            <div aria-hidden="true" className="absolute -bottom-32 -left-24 -z-10 h-72 w-72 rounded-full bg-sun/10 blur-3xl" />
            <div className="mx-auto w-full max-w-7xl px-5 py-16 sm:px-8">
                <div className="grid gap-12 lg:grid-cols-[1.2fr_2fr]">
                    <div className="max-w-sm">
                        <Link href="/" aria-label="Kada Ledger home" className="inline-flex rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sun">
                            <BrandLockup size={36} variant="dark" />
                        </Link>
                        <p className="mt-5 text-sm leading-6 text-slate-400">
                            Customer and supplier khata, GST invoices, inventory and reminders with a UPI link — for shops that want records they can trust.
                        </p>
                        <div className="mt-6 space-y-1.5 text-sm">
                            <a href="mailto:support@thekada.in" className="block font-medium text-white hover:text-sun">support@thekada.in</a>
                            <a href="tel:+919496491654" className="block text-slate-400 hover:text-sun">+91 94964 91654</a>
                        </div>
                        <div className="mt-7 flex flex-wrap items-center gap-3">
                        <Link href="/register" className="group inline-flex h-11 items-center gap-2.5 rounded-full bg-sun pl-5 pr-1.5 text-sm font-semibold text-ink hover:bg-[#ffc824]">
                            Start free
                            <span className="grid h-8 w-8 place-items-center rounded-full bg-ink text-sun transition-transform group-hover:translate-x-0.5" aria-hidden="true"><ArrowRight className="h-4 w-4" strokeWidth={2.5} /></span>
                        </Link>
                        <a href="https://play.google.com/store/apps/details?id=com.thekadaledger.app" className="inline-flex h-11 items-center gap-2 rounded-full px-5 text-sm font-semibold text-white ring-1 ring-inset ring-white/20 transition hover:bg-white/5 hover:ring-white/40">
                            <Smartphone className="h-4 w-4" aria-hidden="true" /> Android app
                        </a>
                        </div>
                    </div>

                    <nav aria-label="Footer" className="grid grid-cols-2 gap-x-6 gap-y-10 sm:grid-cols-3">
                        {linkGroups.map((group) => (
                            <div key={group.title}>
                                <h2 className="text-sm font-semibold text-white">{group.title}</h2>
                                <ul className="mt-4 space-y-2.5">
                                    {group.links.map(([label, href]) => (
                                        <li key={label}><Link href={href} className="text-sm text-slate-400 transition-colors hover:text-sun">{label}</Link></li>
                                    ))}
                                </ul>
                            </div>
                        ))}
                    </nav>
                </div>

                <div className="mt-14 flex flex-col gap-4 border-t border-white/10 pt-8 text-sm text-slate-400 md:flex-row md:items-center md:justify-between">
                    <p>© {new Date().getFullYear()} Thekada Digital Ventures Pvt Ltd. Made in Kerala, India.</p>
                    <div className="flex flex-wrap gap-x-6 gap-y-2">
                        <Link href="/legal/privacy" className="hover:text-white">Privacy</Link>
                        <Link href="/legal/terms" className="hover:text-white">Terms</Link>
                        <Link href="/legal/delete-account" className="hover:text-white">Account deletion</Link>
                    </div>
                </div>
            </div>
            <p aria-hidden="true" className="kada-wordmark pointer-events-none -mb-[0.22em] select-none overflow-hidden whitespace-nowrap text-center -mt-4 text-[17vw] leading-[0.8] text-white/[0.04] xl:text-[13rem]">kadaledger</p>
        </footer>
    );
}
