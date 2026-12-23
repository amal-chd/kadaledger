'use client';

import { useEffect, useState } from 'react';
import { api } from '@/lib/client/api';
import { getDeviceTimeHeaders } from '@/lib/client-time';

type Stats = {
    vendorId: string;
    totalOutstanding: number;
    totalCustomers: number;
    todaysActivity: { credits: number; payments: number };
};

/** Legacy hook name. Merchant documents are private to the server. */
export function useFirestoreVendorStats(vendorId: string | undefined) {
    const [result, setResult] = useState<{ id: string; stats: Stats | null } | null>(null);
    useEffect(() => {
        if (!vendorId) {
            setResult(null);
            return;
        }
        const controller = new AbortController();
        api<Stats>('/api/vendor/dashboard?view=home', {
            headers: getDeviceTimeHeaders(), signal: controller.signal,
        }).then(stats => {
            if (!controller.signal.aborted) setResult({ id: vendorId, stats: stats.vendorId === vendorId ? stats : null });
        }).catch(() => {
            if (!controller.signal.aborted) setResult({ id: vendorId, stats: null });
        });
        return () => controller.abort();
    }, [vendorId]);
    return {
        stats: result?.id === vendorId ? result?.stats ?? null : null,
        loading: !!vendorId && result?.id !== vendorId,
        error: !!vendorId && result?.id === vendorId && !result.stats,
    };
}
