'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { Search, X } from 'lucide-react';
import { Avatar, searchField } from '@/components/dashboard/ui';
import { api } from '@/lib/client/api';

type Found = { id: string; name?: string | null; phoneNumber?: string | null };

/** Finds a customer by name or number and opens their khata. `inline` lists results in place (inside a sheet). */
export default function GlobalSearch({ inline, onPicked }: { inline?: boolean; onPicked?: () => void }) {
    const router = useRouter();
    const [query, setQuery] = useState('');
    const [found, setFound] = useState<{ query: string; list: Found[] } | null>(null);
    const [failed, setFailed] = useState(false);
    const [open, setOpen] = useState(false);
    const box = useRef<HTMLDivElement>(null);
    const q = query.trim();

    useEffect(() => {
        const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
        document.addEventListener('mousedown', away);
        return () => document.removeEventListener('mousedown', away);
    }, []);
    useEffect(() => {
        if (!q) return;
        let stale = false;
        const timer = setTimeout(() => {
            api<Found[]>(`/api/customers/search?q=${encodeURIComponent(q)}`)
                .then((list) => { if (!stale) { setFound({ query: q, list }); setFailed(false); } })
                .catch(() => { if (!stale) setFailed(true); });
        }, 250);
        return () => { stale = true; clearTimeout(timer); };
    }, [q]);

    const pick = (id: string) => {
        setQuery('');
        setOpen(false);
        onPicked?.();
        router.push(`/dashboard/customers/${encodeURIComponent(id)}`);
    };
    const note = 'px-4 py-5 text-center text-sm text-slate-500';
    const results = failed ? <p role="alert" className={note}>Could not search. Check your connection and type again.</p>
        : found?.query !== q ? <p className={note}>Searching…</p>
            : !found.list.length ? <p className={note}>No customer matches “{q}”.</p>
                : <ul>{found.list.map((c) => (
                    <li key={c.id}><button type="button" onClick={() => pick(c.id)} className="flex w-full items-center gap-3 rounded-2xl px-3 py-2.5 text-left hover:bg-slate-100 dark:hover:bg-white/5">
                        <Avatar name={c.name} />
                        <span className="min-w-0"><span className="block truncate text-[15px] font-semibold text-ink dark:text-white">{c.name || 'Unnamed customer'}</span><span className="block truncate text-[13px] text-slate-500">{c.phoneNumber || 'No phone number'}</span></span>
                    </button></li>
                ))}</ul>;

    return (
        <div ref={box} className="relative w-full">
            <Search className="pointer-events-none absolute left-3.5 top-[22px] h-4 w-4 -translate-y-1/2 text-slate-500" aria-hidden="true" />
            <input type="text" inputMode="search" placeholder="Name or phone" aria-label="Find a customer by name or phone" value={query} onFocus={() => setOpen(true)}
                onChange={(e) => { setQuery(e.target.value); setOpen(true); }} className={`${searchField} !pr-10`} />
            {query && <button type="button" aria-label="Clear search" onClick={() => setQuery('')} className="absolute right-0 top-0 grid h-11 w-11 place-items-center text-slate-500"><X className="h-4 w-4" /></button>}
            {q && (inline || open) && <div className={inline ? 'mt-3 min-h-24' : 'glass-sheet absolute left-0 top-full z-50 mt-2 max-h-[60dvh] w-full overflow-y-auto !rounded-[22px] p-1.5'}>{results}</div>}
        </div>
    );
}
