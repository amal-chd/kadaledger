'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';

const WIDE = '(min-width: 1024px)';
const subscribe = (cb: () => void) => {
    const q = window.matchMedia(WIDE);
    q.addEventListener('change', cb);
    return () => q.removeEventListener('change', cb);
};
export const useWide = () => useSyncExternalStore(subscribe, () => window.matchMedia(WIDE).matches, () => false);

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
        <SplitPanes listOpen={atRoot} list={list}>{children}</SplitPanes>
    );
}

/** The two panes themselves, parted by a hairline as on the app's tablet screens. */
export function SplitPanes({ listOpen, list, children }: { listOpen: boolean; list: React.ReactNode; children: React.ReactNode }) {
    return (
        <div className="mx-auto max-w-[1320px] lg:grid lg:grid-cols-[minmax(300px,38%)_minmax(0,1fr)] lg:has-[[data-empty-list]]:block xl:grid-cols-[400px_minmax(0,1fr)] lg:has-[[data-empty-list]]:[&>:last-child]:hidden">
            <div className={`${listOpen ? '' : 'hidden lg:block'} lg:sticky lg:top-5 lg:h-[calc(100dvh-40px)] lg:pr-5`}>{list}</div>
            <div className={`min-w-0 lg:-mb-8 lg:-mt-5 lg:min-h-dvh lg:border-l lg:border-border lg:pb-8 lg:pl-5 lg:pt-5 ${listOpen ? 'hidden lg:block' : ''}`}>{children}</div>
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
