'use client';
import { useState, useEffect } from 'react';
import Link from 'next/link';
import {
    Users,
    DollarSign,
    Activity,
    CreditCard,
    Calendar,
    type LucideIcon,
} from 'lucide-react';
import { safeFormatDate } from '@/lib/safe-date';
import { getDeviceTimeHeaders } from '@/lib/client-time';
import type { AdminPlanType } from '@/lib/admin-plans';

interface DashboardStats {
    dataSource: 'emulator' | 'firestore';
    overview: {
        totalVendors: number;
        totalCustomers: number;
        totalPending: number;
        todaysVolume: number;
        todaysCount: number;
        activeTrials: number; activeFree: number; newVendors: number; converted: number;
        activePaid: number;
    };
    push: {
        sentCount: number;
        failedCount: number;
        activeDevices: number;
        totalCampaigns: number;
    };
    recentVendors: {
        id: string;
        businessName?: string;
        phoneNumber?: string;
        createdAt?: string;
        subscription: { planType: AdminPlanType; status: string | null };
    }[];
}

export default function AdminDashboard() {
    const [stats, setStats] = useState<DashboardStats | null>(null);
    const [loading, setLoading] = useState(true);

    const fetchStats = async () => {
        try {
            const token = localStorage.getItem('admin_token');
            if (!token) {
                setStats(null);
                return;
            }
            const res = await fetch('/api/admin/stats', {
                headers: {
                    'Authorization': `Bearer ${token}`,
                    ...getDeviceTimeHeaders()
                }
            });

            if (res.ok) {
                const data = await res.json();
                setStats(data);
            } else {
                setStats(null);
            }
        } catch (error) {
            console.error('Failed to fetch admin stats', error);
            setStats(null);
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        fetchStats();
    }, []);

    if (loading) {
        return <div className="text-white text-center py-20">Loading stats...</div>;
    }

    if (!stats) {
        return <div className="text-white text-center py-20">Failed to load data</div>;
    }

    return (
        <div className="space-y-8">
            {/* Page Header */}
            <div>
                <h1 className="text-2xl font-bold text-white mb-2">Dashboard Overview</h1>
                <p className="text-slate-400">
                    {stats.dataSource === 'emulator' ? 'Demo data from the Firestore emulator' : 'Live data from Cloud Firestore'}
                </p>
            </div>

            {/* Stats Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
                <StatCard
                    title="Total Vendors"
                    subtitle={`${stats.overview.newVendors} joined in the past 7 days`}
                    value={stats.overview.totalVendors}
                    icon={Users}
                    color="blue"
                />
                <StatCard
                    title="Total Customers"
                    value={stats.overview.totalCustomers}
                    icon={Activity}
                    color="purple"
                />
                <StatCard
                    title="Total Outstanding"
                    value={`₹${stats.overview.totalPending.toLocaleString()}`}
                    icon={DollarSign}
                    color="amber"
                />
                <StatCard
                    title="Today's Volume"
                    value={`₹${stats.overview.todaysVolume.toLocaleString()}`}
                    icon={CreditCard}
                    subtitle={`${stats.overview.todaysCount} transactions`}
                    color="emerald"
                />
                <StatCard
                    title="Push Notifications Sent"
                    value={stats.push.sentCount.toLocaleString()}
                    icon={Calendar}
                    subtitle={`${stats.push.failedCount} failed across the latest ${stats.push.totalCampaigns} campaigns`}
                    color="blue"
                />
                <StatCard
                    title="Registered Push Devices"
                    value={stats.push.activeDevices.toLocaleString()}
                    icon={Activity}
                    color="purple"
                />
                <StatCard
                    title="Active Pro trials"
                    subtitle={`${stats.overview.activeFree} on Free`}
                    value={stats.overview.activeTrials}
                    icon={Users}
                    color="blue"
                />
                <StatCard
                    title="Paid-plan Vendors"
                    subtitle={`${stats.overview.converted} started on trial`}
                    value={stats.overview.activePaid}
                    icon={CreditCard}
                    color="emerald"
                />
            </div>

            {/* Recent Vendors Section */}
            <div className="space-y-6">
                <div className="flex items-center justify-between">
                    <h2 className="text-xl font-bold text-white">Recent Vendors</h2>
                    <Link href="/admin/vendors" className="text-sm text-blue-400 hover:text-blue-300">View All</Link>
                </div>

                <div className="bg-[#0B0F19] border border-white/5 rounded-2xl overflow-hidden">
                    <div className="overflow-x-auto">
                        <table className="w-full text-left">
                            <thead className="bg-white/5 text-slate-400 text-xs uppercase font-medium">
                                <tr>
                                    <th className="px-6 py-4">Business</th>
                                    <th className="px-6 py-4">Plan</th>
                                    <th className="px-6 py-4">Joined</th>
                                    <th className="px-6 py-4 text-right">Action</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-white/5">
                                {stats.recentVendors.map((vendor) => (
                                    <tr key={vendor.id} className="text-sm hover:bg-white/5 transition-colors">
                                        <td className="px-6 py-4">
                                            <div>
                                                <div className="font-medium text-white">{vendor.businessName || 'N/A'}</div>
                                                <div className="text-slate-500 text-xs">{vendor.phoneNumber}</div>
                                            </div>
                                        </td>
                                        <td className="px-6 py-4">
                                            <span className={`
                                                inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium
                                                ${vendor.subscription.status === 'ACTIVE'
                                                    ? 'bg-emerald-500/10 text-emerald-500'
                                                    : 'bg-amber-500/10 text-amber-500'
                                                }
                                            `}>
                                                {vendor.subscription.planType}
                                            </span>
                                        </td>
                                        <td className="px-6 py-4 text-slate-400">
                                            {safeFormatDate(vendor.createdAt, 'MMM d, yyyy')}
                                        </td>
                                        <td className="px-6 py-4 text-right">
                                            <Link href={`/admin/vendors/${encodeURIComponent(vendor.id)}`} className="text-slate-400 hover:text-white transition-colors">
                                                Manage
                                            </Link>
                                        </td>
                                    </tr>
                                ))}
                                {stats.recentVendors.length === 0 && (
                                    <tr>
                                        <td colSpan={4} className="px-6 py-8 text-center text-slate-500">
                                            No vendors found
                                        </td>
                                    </tr>
                                )}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
        </div>
    );
}

const statColors = {
    blue: 'bg-blue-500/10 text-blue-500',
    purple: 'bg-purple-500/10 text-purple-500',
    amber: 'bg-amber-500/10 text-amber-500',
    emerald: 'bg-emerald-500/10 text-emerald-500',
};

function StatCard({ title, value, icon: Icon, subtitle, color }: {
    title: string;
    value: string | number;
    icon: LucideIcon;
    subtitle?: string;
    color: keyof typeof statColors;
}) {
    return (
        <div className="bg-[#0B0F19] border border-white/5 p-6 rounded-2xl hover:border-white/10 transition-colors">
            <div className="flex items-start justify-between mb-4">
                <div className={`w-12 h-12 rounded-xl flex items-center justify-center ${statColors[color]}`}>
                    <Icon size={24} />
                </div>
            </div>
            <div>
                <p className="text-slate-400 text-sm font-medium mb-1">{title}</p>
                <h3 className="text-2xl font-bold text-white">{value}</h3>
                {subtitle && <p className="text-xs text-slate-500 mt-1">{subtitle}</p>}
            </div>
        </div>
    );
}
