'use client';

import Link from 'next/link';
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { AlertTriangle, Check, ChevronRight, Copy, Inbox, Loader2, RefreshCw, X } from 'lucide-react';

/* ---------- Data ---------- */

export class ApiError extends Error {
    constructor(message: string, public status: number, public body?: unknown) { super(message); }
}

/** Fetch an admin endpoint with the stored token. Sends people back to sign-in when the token stops working. */
export async function adminApi<T = unknown>(path: string, init: RequestInit = {}): Promise<T> {
    const token = typeof window !== 'undefined' ? localStorage.getItem('admin_token') : null;
    const headers = new Headers(init.headers);
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (init.body && !headers.has('Content-Type')) headers.set('Content-Type', 'application/json');
    headers.set('X-Timezone', Intl.DateTimeFormat().resolvedOptions().timeZone);
    const res = await fetch(path, { ...init, headers });
    const body = await res.json().catch(() => null);
    if (res.status === 401) {
        localStorage.removeItem('admin_token');
        // A full reload on purpose: it drops every cached admin response along with the expired session.
        // eslint-disable-next-line @next/next/no-location-assign-relative-destination
        window.location.href = '/admin/login';
    }
    if (!res.ok) throw new ApiError((body && typeof body === 'object' && 'error' in body ? String(body.error) : '') || `Request failed (${res.status})`, res.status, body);
    return body as T;
}

export function useAdminData<T>(path: string | null) {
    const [data, setData] = useState<T | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [loading, setLoading] = useState(Boolean(path));
    const [tick, setTick] = useState(0);
    useEffect(() => {
        if (!path) return;
        let live = true;
        setLoading(true);
        setError(null);
        adminApi<T>(path)
            .then(d => { if (live) setData(d); })
            .catch(e => { if (live) setError(e instanceof Error ? e.message : 'Could not load'); })
            .finally(() => { if (live) setLoading(false); });
        return () => { live = false; };
    }, [path, tick]);
    const reload = useCallback(() => setTick(t => t + 1), []);
    return { data, error, loading, reload, setData };
}

/* ---------- Formatting ---------- */

/** Whole amounts drop their decimals in headlines; pass `fixed` in amount columns so every row lines up. */
export function money(amount: number | string | null | undefined, currency = 'INR', compact = false, fixed = false) {
    const n = Number(amount ?? 0);
    try {
        const digits = ['KWD', 'BHD', 'OMR'].includes(currency) ? 3 : 2;
        return new Intl.NumberFormat(currency === 'INR' ? 'en-IN' : 'en', {
            style: 'currency', currency, notation: compact && Math.abs(n) >= 100000 ? 'compact' : 'standard',
            minimumFractionDigits: fixed ? digits : 0,
            maximumFractionDigits: compact || (!fixed && Number.isInteger(n)) ? 0 : digits,
        }).format(n);
    } catch {
        return `${currency} ${n.toFixed(2)}`;
    }
}

export const num = (n: number | null | undefined) => new Intl.NumberFormat('en-IN').format(Number(n ?? 0));

export function toDate(value: unknown): Date | null {
    if (value == null || value === '') return null;
    if (typeof value === 'object' && value && '_seconds' in value) return new Date(Number((value as { _seconds: number })._seconds) * 1000);
    if (typeof value === 'object' && value && 'seconds' in value) return new Date(Number((value as { seconds: number }).seconds) * 1000);
    const d = new Date(value as string | number);
    return Number.isNaN(+d) ? null : d;
}

export function date(value: unknown, withTime = false) {
    const d = toDate(value);
    if (!d) return '—';
    return d.toLocaleString('en-IN', withTime
        ? { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }
        : { day: 'numeric', month: 'short', year: 'numeric' });
}

export function ago(value: unknown) {
    const d = toDate(value);
    if (!d) return '—';
    const s = (Date.now() - d.getTime()) / 1000;
    const future = s < 0;
    const a = Math.abs(s);
    const f = Math.floor;
    const unit = a < 60 ? 'just now' : a < 3600 ? `${f(a / 60)} min` : a < 86400 ? `${f(a / 3600)} h`
        : a < 86400 * 30 ? `${f(a / 86400)} d` : a < 86400 * 365 ? `${f(a / 86400 / 30)} mo` : `${f(a / 86400 / 365)} y`;
    if (unit === 'just now') return unit;
    return future ? `in ${unit}` : `${unit} ago`;
}

export const PLAN_LABEL: Record<string, string> = { FREE: 'Free', TRIAL: 'Trial', MONTHLY: 'Monthly', YEARLY: 'Yearly', LIFETIME: 'Lifetime' };

export function initials(name?: string | null) {
    const parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
    return parts.map(p => p[0]?.toUpperCase() ?? '').join('') || '?';
}

/* ---------- Primitives ---------- */

export function cx(...c: (string | false | null | undefined)[]) { return c.filter(Boolean).join(' '); }

type Tone = 'neutral' | 'brand' | 'green' | 'amber' | 'red' | 'blue' | 'violet';
const TONES: Record<Tone, string> = {
    neutral: 'bg-slate-100 text-slate-700 ring-slate-200',
    brand: 'bg-[#fff1ea] text-[#9a3a17] ring-[#f6d3c2]',
    green: 'bg-emerald-50 text-emerald-700 ring-emerald-200',
    amber: 'bg-amber-50 text-amber-800 ring-amber-200',
    red: 'bg-red-50 text-red-700 ring-red-200',
    blue: 'bg-sky-50 text-sky-700 ring-sky-200',
    violet: 'bg-violet-50 text-violet-700 ring-violet-200',
};

export function Badge({ tone = 'neutral', children, dot }: { tone?: Tone; children: ReactNode; dot?: boolean }) {
    return (
        <span className={cx('inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset', TONES[tone])}>
            {dot && <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden />}
            {children}
        </span>
    );
}

export function PlanBadge({ plan }: { plan?: string | null }) {
    const p = String(plan || 'FREE').toUpperCase();
    const tone: Tone = p === 'LIFETIME' ? 'violet' : p === 'YEARLY' || p === 'MONTHLY' ? 'green' : p === 'TRIAL' ? 'blue' : 'neutral';
    return <Badge tone={tone}>{PLAN_LABEL[p] ?? p}</Badge>;
}

export function StatusBadge({ status }: { status?: string | null }) {
    return String(status).toUpperCase() === 'SUSPENDED'
        ? <Badge tone="red" dot>Suspended</Badge>
        : <Badge tone="green" dot>Active</Badge>;
}

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
    variant?: 'primary' | 'secondary' | 'danger' | 'ghost'; size?: 'sm' | 'md'; loading?: boolean; icon?: ReactNode;
};
const VARIANTS = {
    primary: 'bg-slate-900 text-white hover:bg-slate-800 shadow-sm',
    secondary: 'bg-white text-slate-800 ring-1 ring-inset ring-slate-300 hover:bg-slate-50 shadow-sm',
    danger: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
    ghost: 'text-slate-600 hover:bg-slate-100 hover:text-slate-900',
};
export function Button({ variant = 'secondary', size = 'md', loading, icon, className, children, disabled, ...rest }: ButtonProps) {
    return (
        <button
            {...rest}
            disabled={disabled || loading}
            className={cx('inline-flex items-center justify-center gap-2 rounded-lg font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#c4532b] disabled:cursor-not-allowed disabled:opacity-50',
                size === 'sm' ? 'h-8 px-2.5 text-[13px]' : 'h-9 px-3.5 text-sm', VARIANTS[variant], className)}
        >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : icon}
            {children}
        </button>
    );
}

const fieldBase = 'h-9 rounded-lg border-0 bg-white px-3 text-sm text-slate-900 shadow-sm ring-1 ring-inset ring-slate-300 placeholder:text-slate-400 focus:ring-2 focus:ring-inset focus:ring-[#c4532b] outline-none disabled:bg-slate-50 disabled:text-slate-500';
export const inputClass = `${fieldBase} w-full`;
export const selectClass = `${fieldBase} w-auto pr-8`;

export function Field({ label, hint, children, htmlFor }: { label: string; hint?: ReactNode; children: ReactNode; htmlFor?: string }) {
    return (
        <div className="space-y-1.5">
            <label htmlFor={htmlFor} className="block text-[13px] font-medium text-slate-700">{label}</label>
            {children}
            {hint && <p className="text-xs text-slate-500">{hint}</p>}
        </div>
    );
}

export function Card({ children, className, padded = true }: { children: ReactNode; className?: string; padded?: boolean }) {
    return <section className={cx('rounded-xl border border-slate-200 bg-white shadow-[0_1px_2px_rgba(15,23,42,0.04)]', padded && 'p-5', className)}>{children}</section>;
}

export function CardHeader({ title, description, action, id }: { title: string; description?: ReactNode; action?: ReactNode; id?: string }) {
    return (
        <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
                <h2 id={id} className="text-[15px] font-semibold text-slate-900">{title}</h2>
                {description && <p className="mt-0.5 text-[13px] text-slate-500">{description}</p>}
            </div>
            {action}
        </div>
    );
}

export function PageHeader({ title, description, actions, crumbs }: {
    title: ReactNode; description?: ReactNode; actions?: ReactNode; crumbs?: { label: string; href?: string }[];
}) {
    return (
        <header className="mb-6">
            {crumbs && (
                <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-1 text-[13px] text-slate-500">
                    {crumbs.map((c, i) => (
                        <span key={i} className="flex items-center gap-1">
                            {i > 0 && <ChevronRight className="h-3.5 w-3.5 text-slate-400" aria-hidden />}
                            {c.href ? <Link href={c.href} className="hover:text-slate-900">{c.label}</Link> : <span className="text-slate-700">{c.label}</span>}
                        </span>
                    ))}
                </nav>
            )}
            <div className="flex flex-wrap items-end justify-between gap-4">
                <div className="min-w-0">
                    <h1 className="font-display text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
                    {description && <p className="mt-1 text-sm text-slate-500">{description}</p>}
                </div>
                {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
            </div>
        </header>
    );
}

export function Stat({ label, value, hint, href, icon, tone }: {
    label: string; value: ReactNode; hint?: ReactNode; href?: string; icon?: ReactNode; tone?: 'warn' | 'bad';
}) {
    const body = (
        <>
            <div className="flex items-center justify-between gap-2">
                <p className="text-[13px] font-medium text-slate-500">{label}</p>
                {icon && <span className="text-slate-400" aria-hidden>{icon}</span>}
            </div>
            <p className={cx('mt-2 font-display text-[26px] font-semibold leading-none tracking-tight tabular-nums',
                tone === 'bad' ? 'text-red-700' : tone === 'warn' ? 'text-amber-700' : 'text-slate-900')}>{value}</p>
            {hint && <div className="mt-2 text-xs text-slate-500">{hint}</div>}
        </>
    );
    const cls = 'block rounded-xl border border-slate-200 bg-white p-4 shadow-[0_1px_2px_rgba(15,23,42,0.04)]';
    return href
        ? <Link href={href} className={cx(cls, 'transition hover:border-slate-300 hover:shadow-md focus-visible:outline-2 focus-visible:outline-[#c4532b]')}>{body}</Link>
        : <div className={cls}>{body}</div>;
}

export function Skeleton({ className }: { className?: string }) {
    return <div className={cx('animate-pulse rounded-md bg-slate-200/70', className)} aria-hidden />;
}

export function EmptyState({ title, description, action, icon }: { title: string; description?: ReactNode; action?: ReactNode; icon?: ReactNode }) {
    return (
        <div className="flex flex-col items-center justify-center px-6 py-12 text-center">
            <div className="mb-3 grid h-10 w-10 place-items-center rounded-full bg-slate-100 text-slate-500">{icon ?? <Inbox className="h-5 w-5" aria-hidden />}</div>
            <p className="text-sm font-medium text-slate-900">{title}</p>
            {description && <p className="mt-1 max-w-sm text-[13px] text-slate-500">{description}</p>}
            {action && <div className="mt-4">{action}</div>}
        </div>
    );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
    return (
        <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            <span className="flex items-center gap-2"><AlertTriangle className="h-4 w-4" aria-hidden />{message}</span>
            {onRetry && <Button size="sm" onClick={onRetry} icon={<RefreshCw className="h-3.5 w-3.5" aria-hidden />}>Try again</Button>}
        </div>
    );
}

export function CopyButton({ value, label = 'Copy' }: { value: string; label?: string }) {
    const [done, setDone] = useState(false);
    return (
        <button
            type="button"
            onClick={() => { navigator.clipboard?.writeText(value); setDone(true); setTimeout(() => setDone(false), 1500); }}
            className="inline-grid h-7 w-7 place-items-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label={done ? 'Copied' : `${label}: ${value}`}
            title={done ? 'Copied' : label}
        >
            {done ? <Check className="h-3.5 w-3.5 text-emerald-600" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
        </button>
    );
}

export function Tabs<T extends string>({ value, onChange, items, label }: {
    value: T; onChange: (v: T) => void; items: { value: T; label: string; count?: number }[]; label: string;
}) {
    return (
        <div role="tablist" aria-label={label} className="flex gap-1 overflow-x-auto border-b border-slate-200">
            {items.map(item => (
                <button
                    key={item.value}
                    role="tab"
                    type="button"
                    aria-selected={value === item.value}
                    onClick={() => onChange(item.value)}
                    className={cx('-mb-px flex shrink-0 items-center gap-1.5 border-b-2 px-3 py-2.5 text-sm font-medium transition',
                        value === item.value ? 'border-[#c4532b] text-slate-900' : 'border-transparent text-slate-500 hover:text-slate-800')}
                >
                    {item.label}
                    {item.count != null && <span className="rounded-full bg-slate-100 px-1.5 text-xs text-slate-600 tabular-nums">{num(item.count)}</span>}
                </button>
            ))}
        </div>
    );
}

export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
    return (
        <button
            type="button"
            role="switch"
            aria-checked={checked}
            aria-label={label}
            disabled={disabled}
            onClick={() => onChange(!checked)}
            className={cx('relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition disabled:opacity-50', checked ? 'bg-[#c4532b]' : 'bg-slate-300')}
        >
            <span className={cx('inline-block h-5 w-5 rounded-full bg-white shadow transition', checked ? 'translate-x-[22px]' : 'translate-x-0.5')} />
        </button>
    );
}

/* ---------- Table ---------- */

export const th = 'px-4 py-2.5 text-left text-xs font-medium text-slate-500 whitespace-nowrap';
export const td = 'px-4 py-3 text-sm text-slate-700 whitespace-nowrap';

export function TableShell({ children, footer, toolbar }: { children: ReactNode; footer?: ReactNode; toolbar?: ReactNode }) {
    return (
        <Card padded={false} className="overflow-hidden">
            {toolbar && <div className="border-b border-slate-200 p-3">{toolbar}</div>}
            <div className="overflow-x-auto">
                <table className="min-w-full divide-y divide-slate-200">{children}</table>
            </div>
            {footer && <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 text-[13px] text-slate-500">{footer}</div>}
        </Card>
    );
}

export function SkeletonRows({ rows = 6, cols = 5 }: { rows?: number; cols?: number }) {
    return (
        <>
            {Array.from({ length: rows }, (_, r) => (
                <tr key={r}>{Array.from({ length: cols }, (_, c) => <td key={c} className={td}><Skeleton className="h-4 w-full max-w-[140px]" /></td>)}</tr>
            ))}
        </>
    );
}

/* ---------- Chart ---------- */

/** One series of bars with a hover tooltip and a screen-reader table. */
export function BarChart({ data, format = num, height = 140, label }: {
    data: { key: string; label: string; value: number }[]; format?: (n: number) => string; height?: number; label: string;
}) {
    const [hover, setHover] = useState<number | null>(null);
    const max = Math.max(1, ...data.map(d => d.value));
    const gap = 2;
    return (
        <figure className="relative">
            <div className="relative" style={{ height }} onMouseLeave={() => setHover(null)}>
                {[0.5, 1].map(f => (
                    <div key={f} className="absolute inset-x-0 border-t border-dashed border-slate-200" style={{ bottom: `${f * 100}%` }}>
                        <span className="absolute -top-2.5 right-0 bg-white pl-1 text-[10px] text-slate-400 tabular-nums">{format(Math.round(max * f))}</span>
                    </div>
                ))}
                <div className="absolute inset-0 flex items-end pr-8" style={{ gap }}>
                    {data.map((d, i) => (
                        <div key={d.key} className="relative flex h-full flex-1 items-end" onMouseEnter={() => setHover(i)} onFocus={() => setHover(i)} tabIndex={-1}>
                            <div
                                className={cx('w-full rounded-t-[4px] transition-colors', hover === i ? 'bg-[#a8431f]' : 'bg-[#c4532b]', d.value === 0 && 'bg-slate-200')}
                                style={{ height: d.value === 0 ? 2 : `${Math.max(3, (d.value / max) * 100)}%` }}
                            />
                        </div>
                    ))}
                </div>
                {hover != null && data[hover] && (
                    <div
                        className="pointer-events-none absolute -top-2 z-10 -translate-x-1/2 -translate-y-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
                        style={{ left: `calc(${((hover + 0.5) / data.length) * 100}% - ${((hover + 0.5) / data.length) * 32}px)` }}
                    >
                        <div className="text-slate-300">{data[hover].label}</div>
                        <div className="font-semibold tabular-nums">{format(data[hover].value)}</div>
                    </div>
                )}
            </div>
            <div className="mt-2 flex justify-between pr-8 text-[11px] text-slate-400">
                <span>{data[0]?.label}</span>
                <span>{data[data.length - 1]?.label}</span>
            </div>
            <table className="sr-only">
                <caption>{label}</caption>
                <tbody>{data.map(d => <tr key={d.key}><th scope="row">{d.label}</th><td>{format(d.value)}</td></tr>)}</tbody>
            </table>
        </figure>
    );
}

/* ---------- Confirm dialog ---------- */

type ConfirmOptions = { title: string; body?: ReactNode; confirmLabel?: string; danger?: boolean; typeToConfirm?: string };
const ConfirmContext = createContext<(o: ConfirmOptions) => Promise<boolean>>(async () => false);
export const useConfirm = () => useContext(ConfirmContext);

export function ConfirmProvider({ children }: { children: ReactNode }) {
    const [state, setState] = useState<(ConfirmOptions & { resolve: (v: boolean) => void }) | null>(null);
    const [typed, setTyped] = useState('');
    const ask = useCallback((o: ConfirmOptions) => new Promise<boolean>(resolve => { setTyped(''); setState({ ...o, resolve }); }), []);
    const close = (v: boolean) => { state?.resolve(v); setState(null); };
    useEffect(() => {
        if (!state) return;
        const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close(false); };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, [state]);
    const blocked = Boolean(state?.typeToConfirm) && typed.trim() !== state?.typeToConfirm;
    return (
        <ConfirmContext.Provider value={ask}>
            {children}
            {state && (
                <div className="fixed inset-0 z-[100] flex items-end justify-center bg-slate-900/40 p-4 backdrop-blur-[2px] sm:items-center" onMouseDown={e => { if (e.target === e.currentTarget) close(false); }}>
                    <div role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl">
                        <div className="flex items-start justify-between gap-3">
                            <h2 id="confirm-title" className="text-base font-semibold text-slate-900">{state.title}</h2>
                            <button type="button" onClick={() => close(false)} className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close"><X className="h-4 w-4" /></button>
                        </div>
                        {state.body && <div className="mt-2 text-sm leading-relaxed text-slate-600">{state.body}</div>}
                        {state.typeToConfirm && (
                            <div className="mt-4">
                                <Field label={`Type "${state.typeToConfirm}" to confirm`} htmlFor="confirm-type">
                                    <input id="confirm-type" autoFocus className={inputClass} value={typed} onChange={e => setTyped(e.target.value)} autoComplete="off" />
                                </Field>
                            </div>
                        )}
                        <div className="mt-5 flex justify-end gap-2">
                            <Button onClick={() => close(false)}>Cancel</Button>
                            <Button autoFocus={!state.typeToConfirm} variant={state.danger ? 'danger' : 'primary'} disabled={blocked} onClick={() => close(true)}>
                                {state.confirmLabel ?? 'Confirm'}
                            </Button>
                        </div>
                    </div>
                </div>
            )}
        </ConfirmContext.Provider>
    );
}
