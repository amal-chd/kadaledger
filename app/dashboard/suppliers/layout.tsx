import SupplierList from '@/components/dashboard/supplier-list';
import ListDetail from '@/components/dashboard/list-detail';

export default function Layout({ children }: { children: React.ReactNode }) {
    return <ListDetail root="/dashboard/suppliers" list={<SupplierList />}>{children}</ListDetail>;
}
