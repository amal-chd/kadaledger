'use client';

import { useParams, useRouter } from 'next/navigation';
import CustomerDetail from '@/components/dashboard/customer-detail';

export default function CustomerPage() {
    const { id } = useParams<{ id: string }>();
    const router = useRouter();
    return <CustomerDetail id={decodeURIComponent(id)} back="/dashboard/customers" onDeleted={() => router.replace('/dashboard/customers')} />;
}
