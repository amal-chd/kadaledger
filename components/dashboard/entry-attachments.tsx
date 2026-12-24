'use client';

import { useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { FileText, Image as ImageIcon, Paperclip, X } from 'lucide-react';
import { useConfirm } from '@/contexts/confirm-context';
import { toastUpgrade } from '@/components/dashboard/upgrade-prompt';
import { api, ApiError, fetchBlobUrl } from '@/lib/client/api';

export type Attachment = { id: string; name: string; contentType: string; size: number };

/**
 * Bill / receipt attachments on one khata entry: attach (photo or PDF, ≤ 5 MB,
 * up to 5), open, remove. Files are fetched with the session token, so they
 * are never exposed through a public URL.
 */
export default function EntryAttachments({ kind, partyId, entryId, attachments, onChange }: {
    kind: 'customer' | 'supplier'; partyId: string; entryId: string; attachments?: Attachment[]; onChange: () => void;
}) {
    const confirm = useConfirm();
    const input = useRef<HTMLInputElement>(null);
    const [busy, setBusy] = useState(false);
    const list = attachments ?? [];

    const upload = async (file: File) => {
        if (file.size > 5 * 1024 * 1024) return toast.error('File is larger than 5 MB');
        const form = new FormData();
        form.set('file', file);
        form.set('kind', kind);
        form.set('partyId', partyId);
        form.set('entryId', entryId);
        setBusy(true);
        try {
            await api('/api/attachments', { method: 'POST', body: form });
            toast.success('Attached');
            onChange();
        } catch (e: any) {
            if (e instanceof ApiError && e.proRequired) toastUpgrade(e.message);
            else toast.error(e.message);
        } finally {
            setBusy(false);
            if (input.current) input.current.value = '';
        }
    };
    const open = async (a: Attachment) => {
        const w = window.open('', '_blank');
        try {
            const url = await fetchBlobUrl(`/api/attachments/${a.id}`);
            if (w) w.location.href = url; else window.location.assign(url);
        } catch (e: any) {
            w?.close();
            toast.error(e.message);
        }
    };
    const remove = async (a: Attachment) => {
        if (!await confirm({ title: 'Remove this bill?', body: `${a.name} will be removed from the entry.`, action: 'Remove', danger: true })) return;
        try {
            await api(`/api/attachments/${a.id}`, { method: 'DELETE' });
            onChange();
        } catch (e: any) {
            toast.error(e.message);
        }
    };

    return (
        <div className="-mb-2 -ml-2 flex flex-wrap items-center gap-1.5">
            {list.map((a) => (
                <span key={a.id} className="inline-flex items-center gap-1 rounded-full bg-slate-100 py-0.5 pl-2 pr-1 text-xs text-slate-600 dark:bg-white/10 dark:text-slate-300">
                    <button onClick={() => open(a)} className="inline-flex items-center gap-1 hover:underline" title={`Open ${a.name}`}>
                        {a.contentType === 'application/pdf' ? <FileText size={12} /> : <ImageIcon size={12} />}
                        <span className="max-w-[120px] truncate">{a.name}</span>
                    </button>
                    <button onClick={() => remove(a)} aria-label={`Remove ${a.name}`} className="rounded-full p-0.5 hover:bg-slate-200 dark:hover:bg-white/20"><X size={10} /></button>
                </span>
            ))}
            {list.length < 5 && (
                <button disabled={busy} onClick={() => input.current?.click()} className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-white/10" aria-label="Attach bill or receipt">
                    <Paperclip size={12} /> {busy ? 'Uploading…' : list.length ? 'Add' : 'Attach bill'}
                </button>
            )}
            <input ref={input} type="file" hidden accept="image/jpeg,image/png,image/webp,image/heic,application/pdf" onChange={(e) => e.target.files?.[0] && upload(e.target.files[0])} />
        </div>
    );
}
