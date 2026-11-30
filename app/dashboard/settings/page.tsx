'use client';
import { useState, useEffect } from 'react';
import toast from 'react-hot-toast';
import GstSettingsCard from '@/components/dashboard/gst-settings-card';
import ChangePasswordCard from '@/components/dashboard/change-password-card';
import DriveBackup from '@/components/dashboard/drive-backup';
import { User, Store, Globe, Save, Settings as SettingsIcon, Shield, CreditCard, Sparkles, Check, Download } from 'lucide-react';

export default function SettingsPage() {
    const [mounted, setMounted] = useState(false);
    const [profile, setProfile] = useState({
        businessName: '',
        phoneNumber: '',
        language: 'English'
    });
    const [subscription, setSubscription] = useState<any>(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);

    // Prevent hydration mismatch
    useEffect(() => {
        setMounted(true);
        fetchProfile();
    }, []);

    const fetchProfile = async () => {
        try {
            const token = localStorage.getItem('token');
            if (!token) return;

            const res = await fetch('/api/vendor/profile', {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (res.ok) {
                const data = await res.json();
                setProfile({
                    businessName: data.businessName || '',
                    phoneNumber: data.phoneNumber || '',
                    language: data.language || 'English'
                });
                setSubscription(data.subscription || null);
            }
        } catch (error) {
            console.error('Failed to fetch profile', error);
            toast.error('Failed to load settings');
        } finally {
            setLoading(false);
        }
    };

    const handleSave = async (e: React.FormEvent) => {
        e.preventDefault();
        setSaving(true);
        try {
            const token = localStorage.getItem('token');
            const res = await fetch('/api/vendor/profile', {
                method: 'PATCH',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify(profile)
            });

            if (res.ok) {
                toast.success('Settings saved successfully');
            } else {
                toast.error('Failed to save settings');
            }
        } catch (error) {
            toast.error('Something went wrong');
        } finally {
            setSaving(false);
        }
    };

    if (!mounted) return null;

    if (loading) {
        return (
            <div className="flex h-[80vh] items-center justify-center">
                <div className="w-8 h-8 rounded-full border-2 border-blue-600 border-t-transparent animate-spin"></div>
            </div>
        );
    }

    return (
        <div className="max-w-4xl mx-auto space-y-8 pb-20 animate-fade-in">
            {/* Header */}
            <div className="flex items-center gap-3 mb-8">
                <div className="p-3 bg-blue-600 rounded-2xl shadow-lg shadow-blue-600/20 text-white">
                    <SettingsIcon size={24} />
                </div>
                <div>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Settings</h1>
                    <p className="text-slate-500 dark:text-slate-400">Manage your account and preferences</p>
                </div>
            </div>

            <form onSubmit={handleSave} className="space-y-8">

                {/* Account Section */}
                <section className="space-y-4">
                    <div className="flex items-center gap-2 mb-2">
                        <Store size={20} className="text-blue-500" />
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Business Profile</h2>
                    </div>
                    <div className="p-8 rounded-3xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 shadow-sm relative overflow-hidden">
                        {/* Decorative bg */}
                        <div className="absolute top-0 right-0 w-64 h-64 bg-slate-50 dark:bg-white/[0.02] rounded-full blur-3xl -translate-y-1/2 translate-x-1/2 pointer-events-none"></div>

                        <div className="grid md:grid-cols-2 gap-6 relative z-10">
                            <div className="space-y-2">
                                <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Business Name</label>
                                <div className="relative">
                                    <input
                                        type="text"
                                        value={profile.businessName}
                                        onChange={(e) => setProfile({ ...profile, businessName: e.target.value })}
                                        className="w-full pl-10 pr-4 py-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-blue-500 outline-none transition-all"
                                        placeholder="Enter your business name"
                                    />
                                    <Store size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
                                </div>
                            </div>
                            <div className="space-y-2">
                                <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">Phone Number</label>
                                <div className="relative opacity-75">
                                    <input
                                        type="text"
                                        value={profile.phoneNumber}
                                        disabled
                                        className="w-full pl-10 pr-4 py-3 bg-slate-100 dark:bg-white/5 border border-slate-200 dark:border-white/10 rounded-xl text-slate-500 dark:text-slate-400 cursor-not-allowed"
                                    />
                                    <User size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
                                    <div className="absolute right-3 top-3.5 text-xs font-bold text-slate-400 bg-slate-200 dark:bg-white/10 px-2 py-0.5 rounded">VERIFIED</div>
                                </div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Preferences Section */}
                <section className="space-y-4">
                    <div className="flex items-center gap-2 mb-2">
                        <Globe size={20} className="text-purple-500" />
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Preferences</h2>
                    </div>
                    <div className="p-8 rounded-3xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 shadow-sm">
                        <div className="max-w-md space-y-2">
                            <label className="text-sm font-semibold text-slate-700 dark:text-slate-300">App Language</label>
                            <div className="relative">
                                <select
                                    value={profile.language}
                                    onChange={(e) => setProfile({ ...profile, language: e.target.value })}
                                    className="w-full pl-10 pr-10 py-3 bg-slate-50 dark:bg-slate-900/50 border border-slate-200 dark:border-white/10 rounded-xl text-slate-900 dark:text-white focus:ring-2 focus:ring-purple-500 outline-none appearance-none cursor-pointer hover:bg-slate-100 dark:hover:bg-white/10 transition-colors"
                                >
                                    <option>English</option>
                                    <option>Hindi</option>
                                    <option>Malayalam</option>
                                    <option>Tamil</option>
                                </select>
                                <Globe size={18} className="absolute left-3.5 top-3.5 text-slate-400" />
                                <div className="absolute right-3.5 top-4 w-2 h-2 border-r-2 border-b-2 border-slate-400 transform rotate-45 pointer-events-none"></div>
                            </div>
                        </div>
                    </div>
                </section>

                {/* Plan & Billing Section */}
                <section className="space-y-4">
                    <div className="flex items-center gap-2 mb-2">
                        <CreditCard size={20} className="text-violet-500" />
                        <h2 className="text-lg font-bold text-slate-800 dark:text-slate-200">Plan & Billing</h2>
                    </div>

                    <div className="grid md:grid-cols-3 gap-6">
                        {/* Glassmorphic Premium Subscription Card */}
                        <div className="md:col-span-2 relative overflow-hidden rounded-3xl p-8 bg-gradient-to-br from-violet-600/90 via-purple-700/80 to-amber-600/90 dark:from-violet-950/80 dark:via-purple-900/60 dark:to-amber-950/80 border border-violet-200/50 dark:border-white/10 shadow-2xl backdrop-blur-xl group">
                            {/* Shimmer overlay & decorative ambient lights */}
                            <div className="absolute top-0 left-0 w-full h-full bg-gradient-to-tr from-white/0 via-white/5 to-white/0 transform -translate-x-full group-hover:translate-x-full transition-transform duration-1000 ease-out pointer-events-none"></div>
                            <div className="absolute -top-12 -right-12 w-40 h-40 bg-amber-400/20 rounded-full blur-2xl pointer-events-none animate-pulse"></div>
                            <div className="absolute -bottom-12 -left-12 w-40 h-40 bg-purple-500/20 rounded-full blur-2xl pointer-events-none"></div>

                            <div className="relative z-10 flex flex-col h-full justify-between gap-6 text-white">
                                <div>
                                    <div className="flex items-start justify-between">
                                        <div>
                                            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-400/25 border border-amber-400/50 text-amber-200 uppercase tracking-wider mb-3">
                                                <Sparkles size={12} /> {subscription?.status === 'EXPIRED' ? 'Expired' : 'Active'}
                                            </div>
                                            <h3 className="text-3xl font-extrabold tracking-tight">{planTitle(subscription?.planType)}</h3>
                                        </div>
                                    </div>
                                    <p className="mt-4 text-purple-100 text-sm leading-relaxed max-w-md">
                                        {String(subscription?.planType || '').toUpperCase().includes('LIFETIME')
                                            ? 'Your plan does not need renewing.'
                                            : subscription?.endDate
                                                ? `${subscription?.status === 'EXPIRED' ? 'Expired on' : 'Renews or ends on'} ${new Date(subscription.endDate).toLocaleDateString()}.`
                                                : 'Plan details are shown as recorded on your account.'}
                                    </p>
                                </div>

                                <div className="grid grid-cols-2 gap-4 mt-2 pt-6 border-t border-white/10">
                                    <div>
                                        <p className="text-xs text-purple-200 font-semibold uppercase tracking-wider">Status</p>
                                        <p className="text-base font-bold text-emerald-300 flex items-center gap-1.5 mt-0.5">
                                            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping"></span> Active
                                        </p>
                                    </div>
                                    <div>
                                        <p className="text-xs text-purple-200 font-semibold uppercase tracking-wider">Renewal Date</p>
                                        <p className="text-base font-bold text-amber-300 mt-0.5">Never (Lifetime Free)</p>
                                    </div>
                                </div>
                            </div>
                        </div>

                        {/* Features list */}
                        <div className="p-8 rounded-3xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 shadow-sm flex flex-col justify-between">
                            <div>
                                <h4 className="font-bold text-slate-800 dark:text-slate-200 text-sm uppercase tracking-wider mb-4">Included Features</h4>
                                <ul className="space-y-3.5">
                                    {[
                                        'Unlimited Customers',
                                        'Unlimited Transactions',
                                        'PDF & CSV PDF Reports',
                                        'Drive Auto-Backups',
                                        'Premium Reminders'
                                    ].map((feat, index) => (
                                        <li key={index} className="flex items-center gap-2.5 text-sm text-slate-600 dark:text-slate-300 font-medium">
                                            <div className="p-0.5 rounded-full bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400">
                                                <Check size={14} className="stroke-[3]" />
                                            </div>
                                            {feat}
                                        </li>
                                    ))}
                                </ul>
                            </div>
                            <div className="mt-6 text-xs text-slate-400 dark:text-slate-500 leading-relaxed italic border-t border-slate-100 dark:border-white/5 pt-4">
                                All professional features are 100% unlocked for your enterprise.
                            </div>
                        </div>
                    </div>

                    {/* Billing History Table */}
                    <div className="p-8 rounded-3xl bg-white dark:bg-white/5 border border-slate-200 dark:border-white/10 shadow-sm relative overflow-hidden mt-6">
                        <h4 className="font-bold text-slate-900 dark:text-white text-lg mb-4">Billing & Activation History</h4>
                        <div className="overflow-x-auto">
                            <table className="w-full text-left text-sm border-collapse">
                                <thead>
                                    <tr className="border-b border-slate-200 dark:border-white/10 text-slate-500 font-semibold">
                                        <th className="pb-3 pr-4">Date Activated</th>
                                        <th className="pb-3 px-4">Tier / Plan</th>
                                        <th className="pb-3 px-4">Amount Paid</th>
                                        <th className="pb-3 px-4">Status</th>
                                        <th className="pb-3 pl-4 text-right">Invoice</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100 dark:divide-white/5 text-slate-700 dark:text-slate-300">
                                    <tr>
                                        <td className="py-4 pr-4 font-medium">
                                            {subscription?.startDate ? new Date(subscription.startDate).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : 'May 15, 2026'}
                                        </td>
                                        <td className="py-4 px-4">
                                            <span className="font-bold text-purple-600 dark:text-purple-400">LIFETIME UNLIMITED</span>
                                        </td>
                                        <td className="py-4 px-4 font-bold text-emerald-600 dark:text-emerald-400">₹0 (Free Forever)</td>
                                        <td className="py-4 px-4">
                                            <span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-bold bg-emerald-100 dark:bg-emerald-950/50 text-emerald-600 dark:text-emerald-400 border border-emerald-200/50 dark:border-emerald-900/30">
                                                Completed
                                            </span>
                                        </td>
                                        <td className="py-4 pl-4 text-right">
                                            <button 
                                                type="button"
                                                onClick={() => toast.success('Receipt details: Lifetime Free Activation (ID: KADA-LIFE-FREE-001)')}
                                                className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 dark:text-primary hover:underline hover:text-blue-500"
                                            >
                                                <Download size={12} /> KADA-LIFE-FREE-001
                                            </button>
                                        </td>
                                    </tr>
                                </tbody>
                            </table>
                        </div>
                    </div>
                </section>

                {/* Fixed Save Button */}
                <div className="fixed bottom-6 right-6 z-30">
                    <button
                        type="submit"
                        disabled={saving}
                        className="flex items-center gap-2 bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-500 text-white font-bold py-3 px-6 rounded-full shadow-xl shadow-blue-600/20 transition-all disabled:opacity-50 disabled:scale-95 active:scale-95"
                    >
                        {saving ? (
                            <div className="w-5 h-5 border-2 border-white/30 border-t-white rounded-full animate-spin"></div>
                        ) : (
                            <Save size={20} />
                        )}
                        {saving ? 'Saving Changes...' : 'Save Changes'}
                    </button>
                </div>

            </form>
            <DriveBackup />
            <GstSettingsCard />
            <ChangePasswordCard />
        </div>
    );
}

/** "MONTHLY STARTER" → "Monthly Starter"; empty → "Free". */
function planTitle(planType?: string) {
    const t = String(planType || '').trim();
    if (!t) return 'Free';
    return t.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase());
}
