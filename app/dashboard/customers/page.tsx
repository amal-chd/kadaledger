'use client';

import { Users } from 'lucide-react';
import { EmptyState } from '@/components/dashboard/ui';

/** Beside the list on wide screens until a record is chosen; the list itself is in layout.tsx. */
export default function CustomersPage() {
    return <div className="panel grid min-h-[60dvh] place-items-center"><EmptyState icon={Users} title="Choose a customer" body="Their balance and entries open here." /></div>;
}
