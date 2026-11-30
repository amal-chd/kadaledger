'use client';

import { useEffect, useState } from 'react';

/** Sticky table of contents built from the article's own h2/h3 (scoped to [data-article], not the whole page). */
export default function TableOfContents() {
    const [headings, setHeadings] = useState<{ id: string; text: string; level: number }[]>([]);
    const [activeId, setActiveId] = useState('');

    useEffect(() => {
        const elements = Array.from(document.querySelectorAll('[data-article] h2, [data-article] h3'));
        setHeadings(elements.map((el, i) => {
            if (!el.id) el.id = `heading-${i}`;
            return { id: el.id, text: el.textContent || '', level: Number(el.tagName.substring(1)) };
        }));
        const observer = new IntersectionObserver((entries) => entries.forEach((e) => e.isIntersecting && setActiveId(e.target.id)), { rootMargin: '-100px 0px -60% 0px' });
        elements.forEach((el) => observer.observe(el));
        return () => observer.disconnect();
    }, []);

    if (headings.length === 0) return null;
    return (
        <nav aria-label="On this page" className="sticky top-28 max-h-[75vh] overflow-y-auto rounded-[24px] border border-slate-200 bg-white p-6">
            <p className="text-xs font-semibold text-slate-500">On this page</p>
            <ul className="mt-4 space-y-1">
                {headings.map((h) => (
                    <li key={h.id} className={h.level === 3 ? 'pl-3' : ''}>
                        <a href={`#${h.id}`}
                            onClick={(e) => { e.preventDefault(); document.getElementById(h.id)?.scrollIntoView({ behavior: 'smooth' }); setActiveId(h.id); }}
                            className={`block rounded-lg px-3 py-1.5 text-sm leading-6 transition-colors ${activeId === h.id ? 'bg-brand-soft font-semibold text-brand-deep' : 'text-slate-600 hover:bg-slate-50 hover:text-ink'}`}>
                            {h.text}
                        </a>
                    </li>
                ))}
            </ul>
        </nav>
    );
}
