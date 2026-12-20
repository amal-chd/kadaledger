import InvoiceList from '@/components/dashboard/invoice-list';
import ListDetail from '@/components/dashboard/list-detail';

export default function Layout({ children }: { children: React.ReactNode }) {
    return <ListDetail root="/dashboard/invoices" list={<InvoiceList />} full={['/dashboard/invoices/new']}>{children}</ListDetail>;
}
