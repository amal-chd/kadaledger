'use client';

import { useState } from 'react';
import { Check, Share2 } from 'lucide-react';

/** Shares the current page with the system share sheet, or copies the link where that isn't available. */
export default function ShareButton({ title }: { title: string }) {
    const [copied, setCopied] = useState(false);
    const share = async () => {
        const url = window.location.href;
        if (navigator.share) {
            try { await navigator.share({ title, url }); } catch { /* dismissed */ }
            return;
        }
        try {
            await navigator.clipboard.writeText(url);
            setCopied(true);
            setTimeout(() => setCopied(false), 2000);
        } catch {
            window.prompt('Copy this link', url);
        }
    };
    return (
        <button type="button" onClick={share} className="inline-flex h-11 items-center gap-2 rounded-full bg-white px-5 text-sm font-semibold text-ink ring-1 ring-inset ring-slate-300 hover:bg-slate-50">
            {copied ? <Check className="h-4 w-4 text-brand" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
            {copied ? 'Link copied' : 'Share'}
        </button>
    );
}
