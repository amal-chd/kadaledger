'use client';

import { useEffect, useRef, useState } from 'react';
import { Cloud, Download, Upload, Loader2, CheckCircle2, Unplug, FileJson, FileSpreadsheet, ShieldCheck, DatabaseBackup } from 'lucide-react';
import toast from 'react-hot-toast';

const CLIENT_ID = '530019096016-vd82gqsnk5qog03okt9o9go0bsup1pse.apps.googleusercontent.com';
const SCOPES = 'https://www.googleapis.com/auth/drive.file';

declare global {
    interface Window {
        google: any;
    }
}

interface RestoreSummary {
    customersAdded: number;
    customersMatched: number;
    entriesAdded: number;
    entriesAlreadyPresent: number;
    otherAdded: Record<string, number>;
    otherAlreadyPresent: Record<string, number>;
    balanceChange: number;
}

const authHeader = (): Record<string, string> => {
    const token = localStorage.getItem('token');
    if (!token) throw new Error('Not logged in');
    return { Authorization: `Bearer ${token}` };
};

async function serverError(res: Response, fallback: string): Promise<Error> {
    const data = await res.json().catch(() => ({}));
    return new Error(data.error || fallback);
}

async function fetchExport(format: 'json' | 'customers-csv' | 'transactions-csv'): Promise<{ blob: Blob; name: string }> {
    const res = await fetch(`/api/vendor/export-data?format=${format}`, { headers: authHeader() });
    if (!res.ok) throw await serverError(res, 'Export failed');
    const name = /filename="([^"]+)"/.exec(res.headers.get('content-disposition') || '')?.[1] || `KadaLedger_${format}.dat`;
    return { blob: await res.blob(), name };
}

function saveBlob(blob: Blob, name: string) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** Turns a file's text into the body the restore endpoint accepts. */
function restoreBody(text: string, name: string): unknown {
    const trimmed = text.replace(/^﻿/, '').trimStart();
    if (name.toLowerCase().endsWith('.json') || trimmed.startsWith('{')) {
        try {
            return JSON.parse(trimmed);
        } catch {
            throw new Error('This JSON file is damaged and cannot be restored.');
        }
    }
    return { csv: text };
}

const fmtMoney = (n: number) => `₹${Math.abs(n).toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;

function describe(s: RestoreSummary): string {
    const lines = [
        `• ${s.customersAdded} customer(s) will be added back`,
        `• ${s.entriesAdded} entr${s.entriesAdded === 1 ? 'y' : 'ies'} will be added`,
        `• ${s.entriesAlreadyPresent} entr${s.entriesAlreadyPresent === 1 ? 'y is' : 'ies are'} already in your account and will be skipped`,
    ];
    const other = Object.entries(s.otherAdded).filter(([, n]) => n > 0);
    if (other.length) lines.push(`• Other records added: ${other.map(([k, n]) => `${n} ${k.replace(/_/g, ' ')}`).join(', ')}`);
    if (s.balanceChange) lines.push(`• Total outstanding will ${s.balanceChange > 0 ? 'increase' : 'decrease'} by ${fmtMoney(s.balanceChange)}`);
    return lines.join('\n');
}

const nothingToDo = (s: RestoreSummary) =>
    s.customersAdded === 0 && s.entriesAdded === 0 && Object.values(s.otherAdded).every((n) => !n);

export default function DriveBackup() {
    const [gisLoaded, setGisLoaded] = useState(false);
    const [accessToken, setAccessToken] = useState<string | null>(null);
    const [busy, setBusy] = useState<string | null>(null);
    const [lastBackup, setLastBackup] = useState<string | null>(null);
    const tokenClient = useRef<any>(null);
    const pendingAction = useRef<((token: string) => void) | null>(null);
    const fileInput = useRef<HTMLInputElement>(null);

    useEffect(() => {
        if (window.google?.accounts?.oauth2) { setGisLoaded(true); return; }
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.onload = () => setGisLoaded(true);
        document.body.appendChild(s);
    }, []);

    useEffect(() => {
        if (!gisLoaded || tokenClient.current) return;
        tokenClient.current = window.google.accounts.oauth2.initTokenClient({
            client_id: CLIENT_ID,
            scope: SCOPES,
            callback: (resp: any) => {
                if (!resp?.access_token) return;
                setAccessToken(resp.access_token);
                toast.success('Connected to Google Drive');
                const next = pendingAction.current;
                pendingAction.current = null;
                next?.(resp.access_token);
            },
        });
    }, [gisLoaded]);

    const withDrive = (action: (token: string) => void) => {
        if (accessToken) return action(accessToken);
        if (!tokenClient.current) return toast.error('Google services are still loading. Try again in a moment.');
        pendingAction.current = action;
        tokenClient.current.requestAccessToken();
    };

    const disconnect = () => {
        if (accessToken && window.google?.accounts?.oauth2) window.google.accounts.oauth2.revoke(accessToken, () => undefined);
        setAccessToken(null);
        setLastBackup(null);
        toast.success('Disconnected from Google Drive');
    };

    const run = async (label: string, fn: () => Promise<void>) => {
        if (busy) return;
        setBusy(label);
        try {
            await fn();
        } catch (e: any) {
            console.error(e);
            toast.error(e?.message || 'Something went wrong');
        } finally {
            setBusy(null);
        }
    };

    const download = (format: 'json' | 'customers-csv' | 'transactions-csv') =>
        run(format, async () => {
            const id = toast.loading('Preparing your export…');
            try {
                const { blob, name } = await fetchExport(format);
                saveBlob(blob, name);
                toast.success('Downloaded', { id });
            } catch (e) {
                toast.dismiss(id);
                throw e;
            }
        });

    /** Dry run → confirm → restore. Nothing already in the account is changed. */
    const restore = async (body: unknown, source: string) => {
        const headers = { ...authHeader(), 'Content-Type': 'application/json' };
        const payload = JSON.stringify(body);
        const preview = await fetch('/api/vendor/import-data?dryRun=1', { method: 'POST', headers, body: payload });
        if (!preview.ok) throw await serverError(preview, 'Could not read the backup');
        const { summary } = (await preview.json()) as { summary: RestoreSummary };
        if (nothingToDo(summary)) {
            toast.success('Everything in this backup is already in your account. Nothing to restore.');
            return;
        }
        const ok = window.confirm(
            `Restore from ${source}?\n\n${describe(summary)}\n\nNothing already in your account will be changed or deleted.`
        );
        if (!ok) return;
        const res = await fetch('/api/vendor/import-data', { method: 'POST', headers, body: payload });
        if (!res.ok) throw await serverError(res, 'Restore failed');
        const done = (await res.json()) as { summary: RestoreSummary };
        toast.success(`Restored ${done.summary.customersAdded} customer(s) and ${done.summary.entriesAdded} entr${done.summary.entriesAdded === 1 ? 'y' : 'ies'}.`);
        setTimeout(() => window.location.reload(), 1500);
    };

    const restoreFromFile = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (!file) return;
        run('restore-file', async () => {
            const text = await file.text();
            await restore(restoreBody(text, file.name), file.name);
        });
    };

    const backupToDrive = () =>
        withDrive((token) =>
            run('drive-backup', async () => {
                const id = toast.loading('Backing up to Google Drive…');
                try {
                    const { blob, name } = await fetchExport('json');
                    const form = new FormData();
                    form.append('metadata', new Blob([JSON.stringify({ name, mimeType: 'application/json' })], { type: 'application/json' }));
                    form.append('file', blob);
                    const res = await fetch('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart', {
                        method: 'POST',
                        headers: { Authorization: `Bearer ${token}` },
                        body: form,
                    });
                    if (res.status === 401) { setAccessToken(null); throw new Error('Google sign-in expired. Connect again.'); }
                    if (!res.ok) throw new Error('Upload to Google Drive failed');
                    setLastBackup(new Date().toLocaleString());
                    toast.success(`Saved ${name} to Google Drive`, { id });
                } catch (e) {
                    toast.dismiss(id);
                    throw e;
                }
            })
        );

    const restoreFromDrive = () =>
        withDrive((token) =>
            run('drive-restore', async () => {
                const q = "name contains 'KadaLedger' and trashed = false and (mimeType = 'application/json' or mimeType = 'text/csv')";
                const list = await fetch(
                    `https://www.googleapis.com/drive/v3/files?${new URLSearchParams({ q, fields: 'files(id,name,mimeType,createdTime)', orderBy: 'createdTime desc', pageSize: '10' })}`,
                    { headers: { Authorization: `Bearer ${token}` } }
                );
                if (list.status === 401) { setAccessToken(null); throw new Error('Google sign-in expired. Connect again.'); }
                if (!list.ok) throw new Error('Could not list your Google Drive backups');
                const files: { id: string; name: string; mimeType: string }[] = (await list.json()).files ?? [];
                // Prefer the newest full backup; fall back to an old CSV backup.
                const file = files.find((f) => f.mimeType === 'application/json') ?? files[0];
                if (!file) throw new Error('No Kada Ledger backups found in your Google Drive');
                const media = await fetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}?alt=media`, {
                    headers: { Authorization: `Bearer ${token}` },
                });
                if (!media.ok) throw new Error(`Could not download ${file.name}`);
                await restore(restoreBody(await media.text(), file.name), `${file.name} (Google Drive)`);
            })
        );

    const Spinner = ({ on }: { on: string }) => (busy === on ? <Loader2 size={20} className="animate-spin" /> : null);
    const btn = 'py-4 px-5 rounded-xl font-bold transition-all flex flex-col items-center gap-2 disabled:opacity-50 text-sm';
    const ghost = `${btn} bg-white border border-slate-200 dark:bg-white/5 dark:border-white/10 hover:bg-slate-50 dark:hover:bg-white/10 text-slate-900 dark:text-white`;

    return (
        <section className="space-y-4">
            <div className="flex items-center gap-2 mb-2">
                <DatabaseBackup size={20} className="text-emerald-500" />
                <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Backup &amp; Export</h2>
            </div>
            <div className="p-6 md:p-8 rounded-[22px] bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 shadow-sm space-y-6">
                <div>
                    <h3 className="font-semibold text-slate-900 dark:text-white">Download your data</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        The full backup has every record in your account — customers, entries, suppliers, invoices, items, stock and accounts — and can be restored later. The CSV files open in Excel or Google Sheets.
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mt-4">
                        <button onClick={() => download('json')} disabled={!!busy} className={`${btn} bg-blue-600 hover:bg-blue-500 text-white shadow-lg shadow-blue-600/20`}>
                            {busy === 'json' ? <Loader2 size={20} className="animate-spin" /> : <FileJson size={20} />}
                            Full backup (.json)
                        </button>
                        <button onClick={() => download('customers-csv')} disabled={!!busy} className={ghost}>
                            {busy === 'customers-csv' ? <Loader2 size={20} className="animate-spin" /> : <FileSpreadsheet size={20} />}
                            Customers (.csv)
                        </button>
                        <button onClick={() => download('transactions-csv')} disabled={!!busy} className={ghost}>
                            {busy === 'transactions-csv' ? <Loader2 size={20} className="animate-spin" /> : <FileSpreadsheet size={20} />}
                            All entries (.csv)
                        </button>
                    </div>
                </div>

                <div className="border-t border-slate-100 dark:border-white/5 pt-6">
                    <h3 className="font-semibold text-slate-900 dark:text-white">Restore from a file</h3>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        Accepts a full backup (.json) or a Kada Ledger CSV backup. You will see what will be added before anything is saved.
                    </p>
                    <input ref={fileInput} type="file" accept=".json,.csv,application/json,text/csv" onChange={restoreFromFile} className="hidden" />
                    <button onClick={() => fileInput.current?.click()} disabled={!!busy} className={`${ghost} mt-4 w-full sm:w-auto sm:flex-row sm:px-6`}>
                        {busy === 'restore-file' ? <Loader2 size={20} className="animate-spin" /> : <Upload size={20} />}
                        Choose backup file
                    </button>
                </div>

                <div className="border-t border-slate-100 dark:border-white/5 pt-6">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-xl bg-blue-100 dark:bg-primary/20 flex items-center justify-center text-blue-600 dark:text-primary">
                                <Cloud size={20} />
                            </div>
                            <div>
                                <h3 className="font-semibold text-slate-900 dark:text-white">Google Drive</h3>
                                <p className="text-sm text-slate-500 dark:text-slate-400">Save the full backup to your own Drive.</p>
                            </div>
                        </div>
                        {accessToken && (
                            <button onClick={disconnect} title="Disconnect Google Drive" className="p-2 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-500/10 rounded-lg transition-colors">
                                <Unplug size={20} />
                            </button>
                        )}
                    </div>
                    {!gisLoaded ? (
                        <div className="flex items-center gap-2 text-slate-500 py-4 text-sm">
                            <Loader2 size={16} className="animate-spin" /> Loading Google services…
                        </div>
                    ) : (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 mt-4">
                            <button onClick={backupToDrive} disabled={!!busy} className={`${btn} bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-green-600/20`}>
                                {busy === 'drive-backup' ? <Spinner on="drive-backup" /> : <Upload size={20} />}
                                Back up to Drive
                            </button>
                            <button onClick={restoreFromDrive} disabled={!!busy} className={ghost}>
                                {busy === 'drive-restore' ? <Spinner on="drive-restore" /> : <Download size={20} />}
                                Restore latest from Drive
                            </button>
                        </div>
                    )}
                    {accessToken && (
                        <div className="flex justify-between items-center text-xs text-slate-500 dark:text-slate-400 mt-4 bg-slate-50 dark:bg-white/5 p-3 rounded-lg border border-slate-100 dark:border-white/5">
                            <span className="flex items-center gap-1.5 text-emerald-500 font-medium"><CheckCircle2 size={12} /> Connected</span>
                            <span>{lastBackup ? `Last backup: ${lastBackup}` : 'Ready'}</span>
                        </div>
                    )}
                </div>

                <p className="flex items-start gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <ShieldCheck size={14} className="mt-0.5 shrink-0 text-emerald-500" />
                    Restoring only adds records that are missing. Customers, entries and balances already in your account are never overwritten or deleted, and restoring the same backup twice changes nothing.
                </p>
            </div>
        </section>
    );
}
