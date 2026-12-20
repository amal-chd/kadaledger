import CustomerList from '@/components/dashboard/customer-list';
import ListDetail from '@/components/dashboard/list-detail';

export default function Layout({ children }: { children: React.ReactNode }) {
    return <ListDetail root="/dashboard/customers" list={<CustomerList />}>{children}</ListDetail>;
}
