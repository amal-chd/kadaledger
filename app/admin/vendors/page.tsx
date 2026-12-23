'use client';
import { sumMoney } from '@/lib/ledger/balances';
import { toCsv } from '@/lib/backup/format';
import { formatMoney } from '@/lib/client/reminder';
import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Search, MoreVertical, ChevronLeft, ChevronRight, Download, CheckSquare, Square } from 'lucide-react';
import { safeFormatDate } from '@/lib/safe-date';
import toast from 'react-hot-toast';

const PLAN_OPTIONS = ['ALL', 'FREE', 'MONTHLY', 'YEARLY', 'LIFETIME'] as const;
const STATUS_OPTIONS = ['ALL', 'ACTIVE', 'SUSPENDED'] as const;
const SORT_OPTIONS = [
    { value: 'createdAt', label: 'Joined Date' },
    { value: 'pending', label: 'Pending Amount' },
    { value: 'customers', label: 'Customers' },
    { value: 'transactions', label: 'Transactions' },
] as const;

export default function VendorsPage() {
    const router = useRouter();
    const [vendors, setVendors] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [planFilter, setPlanFilter] = useState<string>('ALL');
    const [statusFilter, setStatusFilter] = useState<string>('ALL');
    const [sortBy, setSortBy] = useState<string>('createdAt');
    const [sortOrder, setSortOrder] = useState<'asc' | 'desc'>('desc');
    const [selectedVendors, setSelectedVendors] = useState<string[]>([]);
    const [bulkPlan, setBulkPlan] = useState('MONTHLY');
    const [bulkStatus, setBulkStatus] = useState<'ACTIVE' | 'SUSPENDED'>('ACTIVE');
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [requestError, setRequestError] = useState<string | null>(null);
    const [refreshVersion, setRefreshVersion] = useState(0);
    const summary = {
        totalPending: [...new Set<string>(vendors.map(v => v.currency || 'INR'))].sort().map(code =>
            formatMoney(sumMoney(vendors.filter(v => (v.currency || 'INR') === code).map(v => v.totalPending), code), code)
        ),
        active: vendors.filter((vendor) => vendor.subscription?.status === 'ACTIVE').length,
        suspended: vendors.filter((vendor) => vendor.subscription?.status === 'SUSPENDED').length,
    };
    const summaryAvailable = !loading && !requestError;

    const exportCurrentPage = () => {
        if (!vendors.length) return;
        const csv = toCsv(['Business Name', 'Phone Number', 'Plan', 'Customers', 'Transactions', 'Currency', 'Net balance'],
            vendors.map(v => [v.businessName, v.phoneNumber, v.subscription?.planType, v.customerCount, v.transactionCount,
                v.currency || 'INR', v.totalPending]));
        const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `vendors-page-${page}.csv`;
        a.click();
        URL.revokeObjectURL(url);
    };

    useEffect(() => {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => {
            void fetchVendors();
        }, 300); // Debounce search

        async function fetchVendors() {
            setLoading(true);
            setRequestError(null);
            setVendors([]);
            setSelectedVendors([]);
            try {
                const token = localStorage.getItem('admin_token');
                if (!token) {
                    router.replace('/admin/login');
                    return;
                }
                const params = new URLSearchParams({
                    page: String(page),
                    limit: '10',
                    search,
                    plan: planFilter,
                    status: statusFilter,
                    sortBy,
                    sortOrder,
                });
                const res = await fetch(`/api/admin/vendors?${params.toString()}`, {
                    headers: { Authorization: `Bearer ${token}` },
                    signal: controller.signal,
                });
                if (controller.signal.aborted) return;

                if (res.status === 401 || res.status === 403) {
                    localStorage.removeItem('admin_token');
                    router.replace('/admin/login');
                    return;
                }
                const data = await res.json();
                if (controller.signal.aborted) return;
                if (!res.ok) {
                    setRequestError(res.status === 503 && typeof data.error === 'string'
                        ? data.error : 'Could not load vendors.');
                    return;
                }
                if (page > data.meta.pages && page > 1) {
                    setPage(Math.max(1, data.meta.pages));
                    return;
                }
                setVendors(data.data);
                setTotalPages(data.meta.pages);
            } catch {
                if (!controller.signal.aborted) setRequestError('Could not load vendors.');
            } finally {
                if (!controller.signal.aborted) setLoading(false);
            }
        }

        return () => {
            clearTimeout(timeoutId);
            controller.abort();
        };
    }, [router, search, page, planFilter, statusFilter, sortBy, sortOrder, refreshVersion]);

    const toggleVendorSelection = (vendorId: string) => {
        setSelectedVendors((prev) => prev.includes(vendorId)
            ? prev.filter((id) => id !== vendorId)
            : [...prev, vendorId]);
    };

    const toggleSelectAllCurrentPage = () => {
        const pageIds = vendors.map((v) => v.id);
        const allSelected = pageIds.length > 0 && pageIds.every((id) => selectedVendors.includes(id));
        setSelectedVendors(allSelected ? [] : pageIds);
    };

    const runBulkAction = async (action: 'SET_PLAN' | 'SET_STATUS', value: string) => {
        if (!selectedVendors.length) {
            toast.error('Select at least one vendor');
            return;
        }
        if (!window.confirm(`Set ${action === 'SET_PLAN' ? 'plan' : 'status'} to ${value} for ${selectedVendors.length} selected businesses?`)) return;
        try {
            const token = localStorage.getItem('admin_token');
            const res = await fetch('/api/admin/vendors/bulk', {
                method: 'PATCH',
                headers: {
                    'Authorization': `Bearer ${token}`,
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({
                    vendorIds: selectedVendors,
                    action,
                    value
                })
            });
            const data = await res.json();
            if (!res.ok) {
                toast.error(data.error || 'Bulk update failed');
                return;
            }
            toast.success(`Updated ${data.updated} vendors`);
            setRefreshVersion((version) => version + 1);
        } catch (error) {
            toast.error('Bulk update failed');
        }
    };

    return (
        <div className="space-y-6">
            <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div>
                    <h1 className="text-2xl font-bold text-white mb-2">Vendor Management</h1>
                    <p className="text-slate-400">Manage all registered businesses and their subscriptions.</p>
                </div>
                <button onClick={exportCurrentPage} className="flex items-center gap-2 px-4 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-xl font-medium transition-colors">
                    <Download size={18} />
                    Export CSV
                </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div className="bg-[#0B0F19] border border-white/5 rounded-xl p-4">
                    <div className="text-xs text-slate-400 uppercase">Pending on this page</div>
                    <div className="mt-1 text-xl font-bold tabular-nums text-red-400">{summaryAvailable && summary.totalPending.length ? summary.totalPending.map((t) => <span key={t} className="block whitespace-nowrap">{t}</span>) : '—'}</div>
                </div>
                <div className="bg-[#0B0F19] border border-white/5 rounded-xl p-4">
                    <div className="text-xs text-slate-400 uppercase">Active Vendors</div>
                    <div className="text-xl font-bold text-emerald-400 mt-1">{summaryAvailable ? summary.active : '—'}</div>
                </div>
                <div className="bg-[#0B0F19] border border-white/5 rounded-xl p-4">
                    <div className="text-xs text-slate-400 uppercase">Suspended Vendors</div>
                    <div className="text-xl font-bold text-amber-400 mt-1">{summaryAvailable ? summary.suspended : '—'}</div>
                </div>
            </div>

            {/* Filters */}
            <div className="bg-[#0B0F19] border border-white/5 p-4 rounded-xl flex flex-col gap-4">
                <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" size={20} />
                    <input
                        type="text"
                        placeholder="Search vendors by name or phone…"
                        aria-label="Search vendors"
                        value={search}
                        onChange={(e) => { setPage(1); setSearch(e.target.value); }}
                        className="w-full bg-[#020617] border border-white/10 rounded-lg pl-10 pr-4 py-2.5 text-white placeholder-slate-500 focus:outline-none focus:border-blue-500 transition-colors"
                    />
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                    <label className="text-xs font-medium text-slate-400">Plan
                        <select value={planFilter} onChange={(e) => { setPage(1); setPlanFilter(e.target.value); }} className="mt-1 block w-full bg-[#020617] border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white">
                            {[...PLAN_OPTIONS, 'TRIAL'].map((plan) => <option key={plan} value={plan}>{plan === 'ALL' ? 'All plans' : plan}</option>)}
                        </select>
                    </label>
                    <label className="text-xs font-medium text-slate-400">Status
                        <select value={statusFilter} onChange={(e) => { setPage(1); setStatusFilter(e.target.value); }} className="mt-1 block w-full bg-[#020617] border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white">
                            {STATUS_OPTIONS.map((status) => <option key={status} value={status}>{status === 'ALL' ? 'All statuses' : status}</option>)}
                        </select>
                    </label>
                    <label className="text-xs font-medium text-slate-400">Sort by
                        <select value={sortBy} onChange={(e) => setSortBy(e.target.value)} className="mt-1 block w-full bg-[#020617] border border-white/10 rounded-lg px-3 py-2.5 text-sm text-white">
                            {SORT_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                        </select>
                    </label>
                    <div className="text-xs font-medium text-slate-400">Order
                        <button type="button" onClick={() => setSortOrder((p) => p === 'asc' ? 'desc' : 'asc')} aria-label={`Order: ${sortOrder === 'asc' ? 'ascending' : 'descending'}. Click to reverse.`}
                            className="mt-1 block w-full bg-[#020617] border border-white/10 rounded-lg px-3 py-2.5 text-left text-sm text-white hover:border-white/20">
                            {sortOrder === 'asc' ? 'Ascending ↑' : 'Descending ↓'}
                        </button>
                    </div>
                </div>
                {selectedVendors.length > 0 && (
                    <div className="flex flex-col gap-3 rounded-lg border border-blue-500/30 bg-blue-500/5 p-3 md:flex-row md:items-center" role="region" aria-label="Bulk actions">
                        <p className="text-sm font-semibold text-white md:mr-auto">{selectedVendors.length} selected
                            <button type="button" onClick={() => setSelectedVendors([])} className="ml-3 text-xs font-medium text-slate-400 underline hover:text-white">Clear</button>
                        </p>
                        <div className="flex items-center gap-2">
                            <select aria-label="Plan to set" value={bulkPlan} onChange={(e) => setBulkPlan(e.target.value)} className="bg-[#020617] border border-white/10 rounded-lg px-3 py-2 text-sm text-white">
                                {PLAN_OPTIONS.filter((p) => p !== 'ALL').map((plan) => <option key={plan} value={plan}>{plan}</option>)}
                            </select>
                            <button type="button" onClick={() => runBulkAction('SET_PLAN', bulkPlan)} className="whitespace-nowrap px-3 py-2 bg-blue-600 hover:bg-blue-500 text-white rounded-lg text-sm font-semibold">Set plan</button>
                        </div>
                        <div className="flex items-center gap-2">
                            <select aria-label="Status to set" value={bulkStatus} onChange={(e) => setBulkStatus(e.target.value as 'ACTIVE' | 'SUSPENDED')} className="bg-[#020617] border border-white/10 rounded-lg px-3 py-2 text-sm text-white">
                                <option value="ACTIVE">ACTIVE</option>
                                <option value="SUSPENDED">SUSPENDED</option>
                            </select>
                            <button type="button" onClick={() => runBulkAction('SET_STATUS', bulkStatus)} className="whitespace-nowrap px-3 py-2 bg-amber-600 hover:bg-amber-500 text-white rounded-lg text-sm font-semibold">Set status</button>
                        </div>
                    </div>
                )}
            </div>

            {/* Vendors Table */}
            <div className="bg-[#0B0F19] border border-white/5 rounded-2xl overflow-hidden">
                <div className="overflow-x-auto">
                    <table className="w-full text-left">
                        <thead className="bg-white/5 text-slate-400 text-xs uppercase font-medium">
                            <tr>
                                <th className="px-6 py-4">
                                    <button
                                        onClick={toggleSelectAllCurrentPage}
                                        className="text-slate-400 hover:text-white"
                                    >
                                        {vendors.length > 0 && vendors.every((v) => selectedVendors.includes(v.id))
                                            ? <CheckSquare size={16} />
                                            : <Square size={16} />}
                                    </button>
                                </th>
                                <th className="px-6 py-4">Vendor Details</th>
                                <th className="px-6 py-4">Subscription</th>
                                <th className="px-6 py-4">Stats</th>
                                <th className="px-6 py-4">Total Pending</th>
                                <th className="px-6 py-4">Joined Date</th>
                                <th className="px-6 py-4 text-right">Action</th>
                            </tr>
                        </thead>
                        <tbody className="divide-y divide-white/5">
                            {loading ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-20 text-center text-slate-500">
                                        Loading vendors...
                                    </td>
                                </tr>
                            ) : requestError ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-20 text-center">
                                        <p role="alert" className="mb-3 text-slate-300">{requestError}</p>
                                        <button
                                            onClick={() => setRefreshVersion((version) => version + 1)}
                                            className="text-sm font-medium text-blue-400 hover:text-blue-300"
                                        >
                                            Retry
                                        </button>
                                    </td>
                                </tr>
                            ) : vendors.length === 0 ? (
                                <tr>
                                    <td colSpan={7} className="px-6 py-20 text-center text-slate-500">
                                        No vendors found matching your search.
                                    </td>
                                </tr>
                            ) : (
                                vendors.map((v) => (
                                    <tr
                                        key={v.id}
                                        className="text-sm hover:bg-white/5 transition-colors group cursor-pointer"
                                        onClick={() => router.push(`/admin/vendors/${v.id}`)}
                                    >
                                        <td className="px-6 py-4" onClick={(e) => { e.stopPropagation(); }}>
                                            <button
                                                onClick={() => toggleVendorSelection(v.id)}
                                                className="text-slate-400 hover:text-white"
                                            >
                                                {selectedVendors.includes(v.id) ? <CheckSquare size={16} /> : <Square size={16} />}
                                            </button>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div>
                                                <div className="font-bold text-white mb-1">{v.businessName || 'Unnamed Business'}</div>
                                                <div className="text-slate-500 text-xs font-mono">{v.phoneNumber}</div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`
                                                inline-flex items-center px-2.5 py-1 rounded-lg text-xs font-bold border
                                                ${v.subscription?.status === 'ACTIVE'
                                                    ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/20'
                                                    : 'bg-amber-500/10 text-amber-400 border-amber-500/20'
                                                }
                                            `}>
                                                {v.subscription?.planType || 'FREE'}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4">
                                            <div className="space-y-1">
                                                <div className="text-slate-300 text-xs">{v.customerCount} Customers</div>
                                                <div className="text-slate-500 text-xs">{v.transactionCount} Trans.</div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4 text-red-400 font-bold font-mono">
                                            {formatMoney(v.totalPending, v.currency)}
                                        </td>
                                        <td className="px-6 py-4 text-slate-400">
                                            {safeFormatDate(v.createdAt, 'MMM d, yyyy')}
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            <button className="p-2 hover:bg-white/10 rounded-lg text-slate-400 hover:text-white transition-colors">
                                                <MoreVertical size={18} />
                                            </button>
                                        </td>
                                    </tr>
                                ))
                            )}
                        </tbody>
                    </table>
                </div>

                {/* Pagination */}
                {!loading && vendors.length > 0 && (
                    <div className="px-6 py-4 border-t border-white/5 flex items-center justify-between">
                        <div className="text-sm text-slate-500">
                            Page {page} of {totalPages}
                        </div>
                        <div className="flex gap-2">
                            <button
                                onClick={() => setPage(p => Math.max(1, p - 1))}
                                disabled={page === 1}
                                className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronLeft size={18} />
                            </button>
                            <button
                                onClick={() => setPage(p => Math.min(totalPages, p + 1))}
                                disabled={page === totalPages}
                                className="p-2 rounded-lg border border-white/10 text-slate-400 hover:text-white hover:bg-white/5 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                                <ChevronRight size={18} />
                            </button>
                        </div>
                    </div>
                )}
            </div>
        </div>
    );
}
