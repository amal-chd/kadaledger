'use client';

import Link from 'next/link';
import { Sparkles } from 'lucide-react';
import toast from 'react-hot-toast';

/** Where a signed-in shop upgrades: the plan section of Settings. */
export const UPGRADE_HREF = '/dashboard/settings#billing';

/** Shown in place of an error when the server says this needs Kada Ledger Pro. */
export function UpgradePrompt({ message, className = '' }: { message: string; className?: string }) {
    return (
        <div role="alert" className={`flex flex-col gap-3 rounded-[18px] bg-brand-soft px-4 py-3.5 text-brand-deep sm:flex-row sm:items-center dark:bg-brand/15 dark:text-orange-100 ${className}`}>
            <span className="flex min-w-0 flex-1 items-start gap-2.5 text-sm font-medium">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <span>{message}</span>
            </span>
            <Link href={UPGRADE_HREF} className="inline-flex h-10 shrink-0 items-center justify-center rounded-xl bg-ink px-4 text-sm font-semibold text-white hover:bg-ink-soft dark:bg-white dark:text-ink">
                See Pro plans
            </Link>
        </div>
    );
}

/** Toast version, for actions that report through toasts. */
export function toastUpgrade(message: string) {
    toast((t) => (
        <span className="flex items-center gap-3 text-sm">
            <span>{message}</span>
            <Link href={UPGRADE_HREF} onClick={() => toast.dismiss(t.id)} className="shrink-0 font-semibold text-brand-strong underline underline-offset-2">See Pro</Link>
        </span>
    ), { icon: '✨', duration: 8000 });
}
