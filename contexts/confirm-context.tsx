'use client';

import { createContext, useCallback, useContext, useState } from 'react';
import GlassSheet, { primaryBtn, secondaryBtn } from '@/components/ui/glass-sheet';

type Question = { title: string; body: string; action: string; danger?: boolean };
type Ask = (question: Question) => Promise<boolean>;

const ConfirmContext = createContext<Ask | null>(null);

/** Asks before something that cannot simply be repeated, in the same sheet as everything else. */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
    const [pending, setPending] = useState<(Question & { answer: (yes: boolean) => void }) | null>(null);
    const ask = useCallback<Ask>((question) => new Promise((answer) => setPending((open) => { open?.answer(false); return { ...question, answer }; })), []);
    const reply = (yes: boolean) => { pending?.answer(yes); setPending(null); };
    return (
        <ConfirmContext.Provider value={ask}>
            {children}
            <GlassSheet open={!!pending} onClose={() => reply(false)} title={pending?.title ?? ''}>
                <p className="whitespace-pre-line break-words text-sm text-slate-600 dark:text-slate-300">{pending?.body}</p>
                <div className="mt-5 grid grid-cols-2 gap-3">
                    <button type="button" onClick={() => reply(false)} className={secondaryBtn}>Cancel</button>
                    <button type="button" onClick={() => reply(true)} className={`${primaryBtn} ${pending?.danger ? '!bg-[#bf2b2b]' : ''}`}>{pending?.action}</button>
                </div>
            </GlassSheet>
        </ConfirmContext.Provider>
    );
}

export function useConfirm() {
    const ask = useContext(ConfirmContext);
    if (!ask) throw new Error('useConfirm must be used within a ConfirmProvider');
    return ask;
}
