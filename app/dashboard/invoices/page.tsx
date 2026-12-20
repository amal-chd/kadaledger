'use client';

import { FileText } from 'lucide-react';
import { EmptyState } from '@/components/dashboard/ui';

/** Beside the list on wide screens until a record is chosen; the list itself is in layout.tsx. */
export default function InvoicesPage() {
    return <div className="panel grid min-h-[60dvh] place-items-center"><EmptyState icon={FileText} title="Choose an invoice" body="The document opens here, ready to print or send." /></div>;
}
