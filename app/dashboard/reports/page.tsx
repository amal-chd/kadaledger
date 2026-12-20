import { redirect } from 'next/navigation';

/** Statements moved into Reports; old links and bookmarks still work. */
export default function StatementsPage() {
    redirect('/dashboard/analytics');
}
