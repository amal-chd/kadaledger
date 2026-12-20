'use client';

import { Truck } from 'lucide-react';
import { EmptyState } from '@/components/dashboard/ui';

/** Beside the list on wide screens until a record is chosen; the list itself is in layout.tsx. */
export default function SuppliersPage() {
    return <div className="panel grid min-h-[60dvh] place-items-center"><EmptyState icon={Truck} title="Choose a supplier" body="What you owe them and their entries open here." /></div>;
}
