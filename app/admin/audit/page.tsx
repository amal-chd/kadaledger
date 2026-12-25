'use client';

import { useMemo, useState } from 'react';
import Link from 'next/link';
import { Ban, Layers, Pencil, RefreshCw, Settings, Store, Trash2 } from 'lucide-react';
import { ago, Button, Card, cx, date, EmptyState, ErrorState, PageHeader, selectClass, Skeleton, useAdminData } from '@/components/admin/ui';
import { auditText } from '@/components/admin/audit-text';

type Entry = Record<string, unknown> & { id: string; action: string; createdAt: unknown; vendorId?: string; vendorIds?: string[] };

const KINDS: Record<string, { label: string; icon: typeof Store }> = {
    SET_PLAN: { label: 'Plan changes', icon: Layers },
    UPDATE_VENDOR: { label: 'Shop edits', icon: Pencil },
    SET_STATUS: { label: 'Suspensions', icon: Ban },
    CLOSE_ACCOUNT: { label: 'Closures', icon: Trash2 },
    UPDATE_PLAN: { label: 'Pricing', icon: Layers },
    UPDATE_SETTINGS: { label: 'Settings', icon: Settings },
};

export default function AuditPage() {
    const { data, error, loading, reload } = useAdminData<Entry[]>('/api/admin/audit?limit=200');
    const [kind, setKind] = useState('ALL');
    const rows = useMemo(() => (data ?? []).filter(a => kind === 'ALL' || a.action === kind), [data, kind]);

    // Group by day so a long list stays scannable.
    const groups = useMemo(() => {
        const map = new Map<string, Entry[]>();
        for (const a of rows) {
            const key = date(a.createdAt);
            map.set(key, [...(map.get(key) ?? []), a]);
        }
        return [...map];
    }, [rows]);

    return (
        <>
            <PageHeader
                title="Activity log"
                description="Every change made from this console: plans, suspensions, shop edits, pricing and settings."
                actions={<>
                    <select aria-label="Filter by change" value={kind} onChange={e => setKind(e.target.value)} className={selectClass}>
                        <option value="ALL">All changes</option>
                        {Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
                    </select>
                    <Button onClick={reload} loading={loading && Boolean(data)} icon={<RefreshCw className="h-4 w-4" aria-hidden />}>Refresh</Button>
                </>}
            />
            {error && <div className="mb-4"><ErrorState message={error} onRetry={reload} /></div>}
            <Card padded={false}>
                {!data ? <div className="space-y-3 p-5">{Array.from({ length: 8 }, (_, i) => <Skeleton key={i} className="h-10" />)}</div>
                    : rows.length === 0 ? <EmptyState title="No changes recorded" description="Changes you make to shops, plans and settings appear here." /> : (
                        <div>
                            {groups.map(([day, entries]) => (
                                <section key={day}>
                                    <h2 className="sticky top-14 z-10 border-y border-slate-200 bg-slate-50/95 px-5 py-1.5 text-xs font-semibold text-slate-500 first:border-t-0">{day}</h2>
                                    <ol className="divide-y divide-slate-100">
                                        {entries.map(a => {
                                            const Icon = KINDS[a.action]?.icon ?? Store;
                                            const danger = a.action === 'CLOSE_ACCOUNT' || a.value === 'SUSPENDED' || a.status === 'SUSPENDED';
                                            const href = a.vendorId ? `/admin/vendors/${a.vendorId}` : a.vendorIds?.length === 1 ? `/admin/vendors/${a.vendorIds[0]}`
                                                : a.action === 'UPDATE_PLAN' ? '/admin/plans' : a.action === 'UPDATE_SETTINGS' ? '/admin/settings' : null;
                                            const body = (
                                                <>
                                                    <span className={cx('grid h-8 w-8 shrink-0 place-items-center rounded-full', danger ? 'bg-red-50 text-red-600' : 'bg-slate-100 text-slate-500')}>
                                                        <Icon className="h-4 w-4" aria-hidden />
                                                    </span>
                                                    <span className="min-w-0 flex-1">
                                                        <span className="block text-sm text-slate-900">{auditText(a)}</span>
                                                        {Array.isArray(a.vendorIds) && a.vendorIds.length > 1 && Array.isArray(a.vendorNames) && (
                                                            <span className="block truncate text-xs text-slate-500">{(a.vendorNames as string[]).join(', ')}{a.vendorIds.length > 3 ? ` and ${a.vendorIds.length - 3} more` : ''}</span>
                                                        )}
                                                    </span>
                                                    <time className="shrink-0 text-xs text-slate-500" title={date(a.createdAt, true)}>{ago(a.createdAt)}</time>
                                                </>
                                            );
                                            return (
                                                <li key={a.id}>
                                                    {href ? <Link href={href} className="flex items-center gap-3 px-5 py-3 hover:bg-slate-50">{body}</Link>
                                                        : <div className="flex items-center gap-3 px-5 py-3">{body}</div>}
                                                </li>
                                            );
                                        })}
                                    </ol>
                                </section>
                            ))}
                        </div>
                    )}
            </Card>
            {data && data.length >= 200 && <p className="mt-3 text-xs text-slate-500">Showing the latest 200 changes.</p>}
        </>
    );
}
