'use client';

import Link from 'next/link';
import { ArrowLeft, Pencil, Trash2 } from 'lucide-react';
import { EntryAmount, entryNote, entryTime } from '@/components/dashboard/ui';

/** Title bar of an open customer or supplier. */
export function RecordBar({ kind, back, onBack, onEdit, onDelete }: { kind: 'customer' | 'supplier'; back?: string; onBack?: () => void; onEdit: () => void; onDelete: () => void }) {
    const round = 'grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-200/60 dark:hover:bg-white/10';
    return (
        <header className="flex min-h-11 items-center gap-1">
            {back && <Link href={back} onClick={onBack} aria-label={`Back to ${kind}s`} className={`${round} -ml-2 lg:hidden`}><ArrowLeft className="h-5 w-5" /></Link>}
            <p className="flex-1 font-display text-lg font-bold capitalize text-ink dark:text-white">{kind}</p>
            <button type="button" onClick={onEdit} aria-label={`Edit ${kind}`} title="Edit details" className={round}><Pencil className="h-[18px] w-[18px]" /></button>
            <button type="button" onClick={onDelete} aria-label={`Delete ${kind}`} title={`Delete ${kind}`} className={`${round} hover:!text-red-600`}><Trash2 className="h-[18px] w-[18px]" /></button>
        </header>
    );
}

/** The two main buttons of a record, kept in reach at the bottom of the screen. */
export function RecordActions({ children }: { children: React.ReactNode }) {
    return <div className="sticky mt-auto bottom-[calc(88px+env(safe-area-inset-bottom))] z-10 grid grid-cols-2 gap-3 rounded-[26px] bg-paper/85 p-1 backdrop-blur-md print:hidden md:bottom-3">{children}</div>;
}
export const recordActionCls = 'flex h-[52px] items-center justify-center gap-2 rounded-[20px] text-[15px] font-semibold transition';

/** One entry inside a customer's or supplier's khata. */
export function RecordEntry({ entry: e, payment, icon: Icon, title, amount, onUndo, children }: {
    entry: { date: string; reversedBy?: string; reversalOf?: string }; payment: boolean; icon: React.ElementType; title: string; amount: string; onUndo?: () => void; children?: React.ReactNode;
}) {
    return (
        <li className="flex items-start gap-3 px-4 py-3">
            <span aria-hidden="true" className={`grid h-11 w-11 shrink-0 place-items-center rounded-2xl ${payment ? 'bg-emerald-600/10 text-emerald-600' : 'bg-red-600/10 text-red-600'}`}><Icon className="h-5 w-5" /></span>
            <div className="min-w-0 flex-1">
                <p className={`break-words text-[15px] font-semibold text-ink dark:text-white ${e.reversedBy ? 'line-through opacity-60' : ''}`}>{title}</p>
                <p className="text-[13px] text-slate-500">{entryTime(e.date)}{entryNote(e)}</p>
                {children}
            </div>
            <div className="flex shrink-0 flex-col items-end">
                <EntryAmount payment={payment} undone={!!e.reversedBy || !!e.reversalOf}>{amount}</EntryAmount>
                {onUndo && !e.reversedBy && !e.reversalOf && <button type="button" onClick={onUndo} className="-mr-2 !min-h-8 rounded-lg px-2 text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-white/10">Undo</button>}
            </div>
        </li>
    );
}
