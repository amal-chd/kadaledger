import Link from 'next/link';
import { Check } from 'lucide-react';
import BrandLockup from '@/components/brand/BrandLockup';

/**
 * Sign-in / sign-up frame in the Kada family style: an ink brand panel on the
 * left (desktop) and a clean white form on the right.
 */
export default function AuthShell({ title, lead, points, children }: { title: React.ReactNode; lead: string; points: string[]; children: React.ReactNode }) {
    return (
        <div className="kada-app kada-light flex min-h-[100dvh] font-sans text-slate-700 [color-scheme:light]">
            <aside className="relative ink-card m-3 hidden w-[44%] p-12 lg:!flex lg:flex-col">
                <Link href="/" aria-label="Kada Ledger home" className="relative z-10 inline-flex w-fit rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sun">
                    <BrandLockup size={36} variant="dark" />
                </Link>
                <div className="relative z-10 my-auto max-w-md">
                    <h2 className="font-display text-4xl font-bold leading-[1.1] tracking-[-0.03em] !text-white">{title}</h2>
                    <p className="mt-4 text-lg leading-8 text-slate-300">{lead}</p>
                    <ul className="mt-10 space-y-4">
                        {points.map((p) => (
                            <li key={p} className="flex items-center gap-3 text-[15px] text-slate-200">
                                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-white/10 text-sun"><Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden="true" /></span>
                                {p}
                            </li>
                        ))}
                    </ul>
                </div>
                <p className="relative z-10 text-sm text-slate-400">© {new Date().getFullYear()} Thekada Digital Ventures Pvt Ltd</p>
            </aside>
            <main className="flex flex-1 flex-col">
                <header className="flex items-center justify-between p-6 lg:justify-end">
                    <Link href="/" aria-label="Kada Ledger home" className="lg:hidden"><BrandLockup size={30} /></Link>
                    <Link href="/" className="text-sm font-medium text-slate-500 hover:text-ink">Back to site</Link>
                </header>
                <div className="flex flex-1 items-center justify-center px-6 pb-16">
                    <div className="w-full max-w-sm">{children}</div>
                </div>
            </main>
        </div>
    );
}

export const authInput = 'w-full rounded-2xl border border-slate-200 bg-white px-4 py-3.5 text-[15px] text-ink outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10';
export const authLabel = 'mb-1.5 block text-sm font-medium text-slate-700';
export const authButton = 'group flex h-12 w-full items-center justify-center gap-2 rounded-2xl fill-brand text-[15px] font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60';
