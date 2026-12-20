'use client';

import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useRouter } from 'next/navigation';
import AddCustomerModal from '@/components/dashboard/add-customer-modal';
import EntrySheet, { type EntryCustomer, type EntryType } from '@/components/dashboard/entry-sheet';
import { takeFirst } from '@/lib/client/setup';
import { useDataRefresh } from '@/contexts/data-refresh-context';

type QuickAdd = {
    /** Records credit or a payment; asks who for when no customer is given. */
    addEntry: (type: EntryType, customer?: EntryCustomer) => void;
    addCustomer: () => void;
};

const QuickAddContext = createContext<QuickAdd | null>(null);

/** The "New" actions, reachable from any dashboard page. */
export function QuickAddProvider({ children }: { children: React.ReactNode }) {
    const router = useRouter();
    const { triggerRefresh } = useDataRefresh();
    const [entry, setEntry] = useState<{ type: EntryType; customer?: EntryCustomer } | null>(null);
    const [customerOpen, setCustomerOpen] = useState(false);

    const addEntry = useCallback((type: EntryType, customer?: EntryCustomer) => setEntry({ type, customer }), []);
    const addCustomer = useCallback(() => setCustomerOpen(true), []);
    // Chosen on the last setup screen.
    useEffect(() => { if (takeFirst('customer')) setCustomerOpen(true); }, []);
    const value = useMemo(() => ({ addEntry, addCustomer }), [addEntry, addCustomer]);

    return (
        <QuickAddContext.Provider value={value}>
            {children}
            {entry && <EntrySheet type={entry.type} customer={entry.customer} onClose={() => setEntry(null)} onSaved={() => { setEntry(null); triggerRefresh(); }} />}
            <AddCustomerModal isOpen={customerOpen} onClose={() => setCustomerOpen(false)}
                onSuccess={(saved) => { triggerRefresh('customer'); if (saved?.id) router.push(`/dashboard/customers/${encodeURIComponent(saved.id)}`); }} />
        </QuickAddContext.Provider>
    );
}

export function useQuickAdd() {
    const ctx = useContext(QuickAddContext);
    if (!ctx) throw new Error('useQuickAdd must be used within a QuickAddProvider');
    return ctx;
}
