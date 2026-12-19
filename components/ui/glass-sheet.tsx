'use client';

import { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

/**
 * Modal sheet with the liquid glass look: slides up from the bottom on phones,
 * centred on larger screens. Closes on Escape and backdrop click; focus moves in.
 */
export default function GlassSheet({ open, onClose, title, children, wide }: {
    open: boolean; onClose: () => void; title: string; children: React.ReactNode; wide?: boolean;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const close = useRef(onClose);
    useEffect(() => { close.current = onClose; }, [onClose]);
    useEffect(() => {
        if (!open) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current(); };
        document.addEventListener('keydown', onKey);
        const prev = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        ref.current?.querySelector<HTMLElement>('input, select, textarea, button:not([data-close])')?.focus();
        return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = prev; };
    }, [open]);
    if (!open) return null;
    return (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4" role="presentation">
            <div className="absolute inset-0 bg-slate-900/30 backdrop-blur-[2px] animate-backdrop-in dark:bg-black/50" onClick={onClose} aria-hidden="true" />
            <div ref={ref} role="dialog" aria-modal="true" aria-label={title}
                className={`glass-sheet relative max-h-[92dvh] w-full overflow-y-auto !rounded-b-none p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] animate-sheet-in sm:!rounded-[28px] sm:p-6 ${wide ? 'sm:max-w-2xl' : 'sm:max-w-md'}`}>
                <div className="mx-auto mb-3 h-1.5 w-10 rounded-full bg-slate-300/80 sm:hidden dark:bg-white/20" aria-hidden="true" />
                <div className="mb-4 flex items-center justify-between gap-3">
                    <h2 className="font-display text-lg font-bold text-ink dark:text-white">{title}</h2>
                    <button type="button" data-close onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-full bg-slate-900/5 text-slate-600 hover:bg-slate-900/10 dark:bg-white/10 dark:text-slate-300 dark:hover:bg-white/15"><X className="h-4 w-4" /></button>
                </div>
                {children}
            </div>
        </div>
    );
}

export const fieldCls = 'h-11 w-full rounded-xl border border-slate-200 bg-white/80 px-3 text-sm text-ink outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/20 dark:border-white/10 dark:bg-white/5 dark:text-white';
export const labelCls = 'mb-1.5 block text-[13px] font-medium text-slate-600 dark:text-slate-300';
export const primaryBtn = 'inline-flex h-11 items-center justify-center gap-1.5 rounded-xl bg-ink px-5 text-sm font-semibold text-white transition hover:bg-ink-soft disabled:opacity-50 dark:bg-white dark:text-ink';
export const secondaryBtn = 'inline-flex h-11 items-center justify-center rounded-xl border border-slate-200 px-5 text-sm font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-white/10 dark:text-slate-200 dark:hover:bg-white/5';
