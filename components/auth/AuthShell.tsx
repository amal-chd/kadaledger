'use client';

import { useId, useState } from 'react';
import Image from 'next/image';
import Link from 'next/link';
import { ArrowLeft, Check, Eye, EyeOff } from 'lucide-react';
import BrandLockup from '@/components/brand/BrandLockup';

/**
 * One question per screen, as in the mobile app: the shop drawing on ink beside
 * the form on wide screens, the form alone on phones.
 */
export default function AuthShell({ title, lead, step, steps, back, trailing, children }: {
    title?: string; lead?: string; step?: number; steps?: number;
    /** Where the back arrow goes: a path, or a function for a step within the page. */
    back?: string | (() => void); trailing?: React.ReactNode; children: React.ReactNode;
}) {
    const round = 'grid h-11 w-11 place-items-center rounded-full text-ink hover:bg-slate-200/60';
    return (
        <div className="kada-app kada-light flex min-h-dvh font-sans text-slate-700 [color-scheme:light]">
            <div className="ink-card sticky top-0 hidden h-dvh w-[46%] shrink-0 flex-col !rounded-none p-10 min-[840px]:flex">
                <Link href="/" aria-label="Kada Ledger home" className="self-start rounded-xl"><BrandLockup variant="dark" size={34} /></Link>
                <div aria-hidden="true" className="grid min-h-0 flex-1 place-items-center py-6">
                    <Image src="/brand/shop-counter.webp" alt="" width={1000} height={1000} priority className="h-auto max-h-full w-full max-w-[500px] object-contain" />
                </div>
                <ul className="grid gap-2.5 text-[15px] text-white/85">
                    {['Credit and payments for every customer, always balanced', 'GST invoices that update stock and the khata together', 'Reminders on WhatsApp, backed up to your Google Drive'].map((line) => (
                        <li key={line} className="flex items-start gap-2.5"><Check className="mt-0.5 h-4 w-4 shrink-0 text-brand-wash" aria-hidden="true" />{line}</li>
                    ))}
                </ul>
            </div>
            <main className="flex min-w-0 flex-1 flex-col">
                <header className="grid h-16 shrink-0 grid-cols-[1fr_auto_1fr] items-center px-3">
                    <div>{typeof back === 'string' ? <Link href={back} aria-label="Back" className={round}><ArrowLeft className="h-5 w-5" /></Link>
                        : back && <button type="button" onClick={back} aria-label="Back" className={round}><ArrowLeft className="h-5 w-5" /></button>}</div>
                    <div>{step && steps && <div role="img" aria-label={`Step ${step} of ${steps}`} className="flex gap-1.5">{Array.from({ length: steps }, (_, i) => <span key={i} className={`h-[5px] w-[34px] rounded-full transition-colors ${i < step ? 'bg-brand' : 'bg-slate-300'}`} />)}</div>}</div>
                    <div className="flex justify-end">{trailing}</div>
                </header>
                <div className="mx-auto flex w-full max-w-[508px] flex-1 flex-col px-6 pb-6 pt-2 md:justify-center md:pb-20">
                    {!step && <BrandLockup size={28} className="mb-6 min-[840px]:hidden" />}
                    {title && <h1 className="font-display text-[30px] font-bold leading-tight tracking-tight text-ink">{title}</h1>}
                    {lead && <p className="mt-2 text-base text-slate-600">{lead}</p>}
                    {children}
                </div>
            </main>
        </div>
    );
}

/** The main button of an auth screen: at the foot of a phone, right under the form elsewhere. */
export function AuthAction({ busy, busyLabel, footer, children, onClick }: { busy?: boolean; busyLabel?: string; footer?: React.ReactNode; children: React.ReactNode; onClick?: () => void }) {
    return (
        <div className="mt-auto pt-8 md:mt-0">
            <button type={onClick ? 'button' : 'submit'} onClick={onClick} disabled={busy} className="fill-brand flex h-14 w-full items-center justify-center gap-2 rounded-[20px] text-base font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-60">
                {busy && <span aria-hidden="true" className="h-5 w-5 animate-spin rounded-full border-2 border-white/30 border-t-white" />}{busy ? busyLabel : children}
            </button>
            {footer && <div className="mt-2 text-center">{footer}</div>}
        </div>
    );
}
export function AuthLegal() {
    return <p className="mt-2 text-[13px] leading-5 text-slate-600">By creating an account you agree to our <Link href="/legal/terms" className="font-semibold text-brand-strong underline">terms of service</Link> and <Link href="/legal/privacy" className="font-semibold text-brand-strong underline">privacy policy</Link>.</p>;
}
export const authLink = 'inline-flex min-h-11 items-center rounded-xl px-3 text-[15px] font-semibold text-brand-strong hover:bg-brand-soft';

export function AuthField({ label, icon: Icon, hint, error, password, ...input }: { label: string; icon?: React.ElementType; hint?: string; error?: string | null; password?: boolean } & React.InputHTMLAttributes<HTMLInputElement>) {
    const id = useId();
    const [shown, setShown] = useState(false);
    return (
        <div>
            <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
            <div className="relative">
                {Icon && <Icon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-slate-500" aria-hidden="true" />}
                <input id={id} {...input} type={password ? (shown ? 'text' : 'password') : input.type} aria-invalid={!!error} aria-describedby={hint || error ? `${id}-note` : undefined}
                    className={`h-14 w-full rounded-[18px] border bg-white text-base text-ink outline-none transition placeholder:text-slate-400 focus:border-brand focus:ring-4 focus:ring-brand/10 ${Icon ? 'pl-12' : 'pl-4'} ${password ? 'pr-14' : 'pr-4'} ${error ? 'border-red-600' : 'border-slate-200'}`} />
                {password && <button type="button" onClick={() => setShown(!shown)} aria-label={shown ? 'Hide password' : 'Show password'} className="absolute right-1.5 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full text-slate-500 hover:bg-slate-100">{shown ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}</button>}
            </div>
            {(error || hint) && <p id={`${id}-note`} role={error ? 'alert' : undefined} className={`mt-1.5 text-[13px] ${error ? 'text-red-600' : 'text-slate-500'}`}>{error || hint}</p>}
        </div>
    );
}

export function AuthError({ children, action }: { children: React.ReactNode; action?: React.ReactNode }) {
    return <div role="alert" className="mt-4 rounded-[18px] bg-red-600/10 px-4 py-3 text-sm font-medium text-red-600"><p>{children}</p>{action}</div>;
}

/** The shop's own account book: red cloth, white stitching, a paper label. */
export function LedgerCover({ children, small }: { children: React.ReactNode; small?: boolean }) {
    return (
        <div className={`relative flex items-center overflow-hidden rounded-l-[10px] rounded-r-3xl py-9 pl-[60px] pr-[30px] shadow-[0_14px_26px_rgb(35_24_19/0.28)] ${small ? 'min-h-[172px]' : 'min-h-[248px]'}`}
            style={{ background: 'repeating-linear-gradient(to bottom, rgb(0 0 0 / 0.045) 0 1px, transparent 1px 3px), linear-gradient(135deg, #c4502a, #8f3214)' }}>
            <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[34px] border-r border-white/15 bg-black/15" />
            <span aria-hidden="true" className="absolute inset-y-3 left-4 border-l-2 border-dashed border-[#ffefe0]/85" />
            <span aria-hidden="true" className="absolute bottom-[13px] left-[45px] right-[13px] top-[13px] rounded-[13px] border-2 border-dashed border-[#ffefe0]/85" />
            <div className="relative w-full min-w-0 rounded-md bg-[#fbf3e4] px-[18px] py-3.5 text-ink shadow">{children}</div>
        </div>
    );
}
export function OpenedToday() {
    return <p suppressHydrationWarning className="mt-2 text-xs font-medium text-ink/70">Opened {new Date().toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</p>;
}

/** The business name, written straight onto the book's label. */
export function NameOnLabel({ value, onChange, error }: { value: string; onChange: (value: string) => void; error?: string | null }) {
    return (
        <LedgerCover>
            <label htmlFor="business-name" className="block text-xs font-medium text-ink/70">Business name</label>
            <input id="business-name" autoFocus maxLength={120} autoComplete="organization" value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error ? 'business-name-error' : undefined}
                className={`w-full border-b bg-transparent py-1.5 text-[22px] font-bold tracking-tight text-ink outline-none focus:border-brand ${error ? 'border-red-600' : 'border-ink/70'}`} />
            {error && <p id="business-name-error" role="alert" className="mt-1 text-[13px] text-red-600">{error}</p>}
            <OpenedToday />
        </LedgerCover>
    );
}
