'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const WIDE = '(min-width: 1024px)';
const subscribe = (cb: () => void) => {
    const q = window.matchMedia(WIDE);
    q.addEventListener('change', cb);
    return () => q.removeEventListener('change', cb);
};
const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => false);

/**
 * A list with the chosen record beside it, as the app does on a tablet. Below
 * 1024px only one shows at a time and a record opens as its own page. Pages
 * named in `full` (a new invoice) take the whole width.
 */
export default function ListDetail({ root, list, full = [], children }: { root: string; list: React.ReactNode; full?: string[]; children: React.ReactNode }) {
    const pathname = usePathname();
    if (full.includes(pathname)) return <>{children}</>;
    const atRoot = pathname === root;
    return (
        <div className="mx-auto max-w-7xl lg:grid lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)] lg:gap-6 lg:has-[[data-empty-list]]:block lg:has-[[data-empty-list]]:[&>:last-child]:hidden">
            <div className={`${atRoot ? '' : 'hidden lg:block'} lg:sticky lg:top-[88px] lg:h-[calc(100dvh-104px)]`}>{list}</div>
            <div className={`min-w-0 ${atRoot ? 'hidden lg:block' : ''}`}>{children}</div>
        </div>
    );
}

const removed = new Set<string>();
/** Call after deleting a record, so a list that has not reloaded yet does not reopen it. */
export const markRemoved = (id: string) => { removed.add(id); };

/** Opens the first record when there is room beside the list and nothing is chosen yet. */
export function useSuggestRecord(root: string, records: { id: string }[]) {
    const router = useRouter();
    const pathname = usePathname();
    const wide = useWide();
    const firstId = records.find((r) => !removed.has(r.id))?.id;
    useEffect(() => {
        if (wide && firstId && pathname === root) router.replace(`${root}/${encodeURIComponent(firstId)}`, { scroll: false });
    }, [wide, firstId, pathname, root, router]);
}

export function useSelectedId(root: string) {
    const pathname = usePathname();
    return pathname.startsWith(`${root}/`) ? decodeURIComponent(pathname.slice(root.length + 1).split('/')[0]) : null;
}
