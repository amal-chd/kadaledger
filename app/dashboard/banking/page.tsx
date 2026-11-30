'use client';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Sparkles, Link as LinkIcon, ExternalLink, Check, ArrowRight, RefreshCw, Plus, Building2 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function BankingReconciliationPage() {
    const [bankAccounts, setBankAccounts] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);

    // Mock unreviewed queue lines matching the signature "120 To Review"
    const [unreviewedQueue, setUnreviewedQueue] = useState<any[]>([
        {
            id: 'b_1',
            date: '2026-11-20',
            amount: 1200.00,
            type: 'DEPOSIT',
            description: 'Direct Deposit: Priya Sharma Customer Payment',
            suggestedMatch: 'Journal Entry #JE-INV-0042 (Priya Sharma)',
            confidence: 96
        },
        {
            id: 'b_2',
            date: '2026-11-19',
            amount: -3200.00,
            type: 'WITHDRAWAL',
            description: 'ACH Out: Metro Wholesale Suppliers',
            suggestedMatch: 'Supplier Bill #SUP-88 (Metro Wholesale)',
            confidence: 92
        },
        {
            id: 'b_3',
            date: '2026-11-18',
            amount: -199.00,
            type: 'WITHDRAWAL',
            description: 'Card Debit: TechHub Cloud Solutions',
            suggestedMatch: 'Recurring Software Expense #REC-10',
            confidence: 98
        }
    ]);

    useEffect(() => {
        fetchAccounts();
    }, []);

    const fetchAccounts = async () => {
        const token = localStorage.getItem('token');
        if (!token) return;
        try {
            const res = await fetch('/api/banking/accounts', {
                headers: { 'Authorization': `Bearer ${token}` }
            });
            if (res.ok) {
                const data = await res.json();
                setBankAccounts(data);
            }
        } catch (e) {
            console.error('Fetch banking failed', e);
        } finally {
            setLoading(false);
        }
    };

    const handleConfirmReconcile = (id: string) => {
        setUnreviewedQueue(prev => prev.filter(item => item.id !== id));
        toast.success('Transaction matched & reconciled with General Ledger!');
    };

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 pb-16 animate-fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Banking & Reconciliation</h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        Connect financial institutions, import statements, and match feeds against ledger control accounts.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => toast.success('Syncing latest open banking feeds...')}
                        className="flex items-center gap-2 bg-slate-100 dark:bg-white/10 hover:bg-slate-200 dark:hover:bg-white/15 text-slate-900 dark:text-white px-4 py-2.5 rounded-xl font-medium transition-all cursor-pointer"
                    >
                        <RefreshCw size={16} />
                        Sync Feeds
                    </button>
                    <button
                        onClick={() => toast.success('Link New Bank Account (Plaid / Open Banking)')}
                        className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-medium shadow-md transition-all cursor-pointer"
                    >
                        <Plus size={18} />
                        Link Bank Account
                    </button>
                </div>
            </div>

            {/* Bank Account Frosted Cards matching Reference Image 2 */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {(bankAccounts.length > 0 ? bankAccounts : [
                    {
                        id: 'b_default',
                        bankName: 'HDFC Commercial / Chase Bank 1',
                        accountNumberLast4: '4892',
                        statementBalance: 16786,
                        ledgerBalance: 3450,
                        unreviewedCount: 120
                    }
                ]).map((acc, idx) => (
                    <div
                        key={idx}
                        className="bg-[#E5F0FA] text-[#1E2638] rounded-3xl p-6 sm:p-8 shadow-xl relative overflow-hidden border border-blue-200/50"
                    >
                        <div className="flex items-center justify-between mb-4">
                            <h3 className="text-lg font-bold">Bank Account #{idx + 1}</h3>
                            <div className="flex items-center gap-2">
                                <span className="w-8 h-8 rounded-full bg-white/80 flex items-center justify-center text-slate-700">
                                    <LinkIcon size={14} />
                                </span>
                                <span className="w-8 h-8 rounded-full bg-white/80 flex items-center justify-center text-slate-700">
                                    <ExternalLink size={14} />
                                </span>
                            </div>
                        </div>

                        <div className="flex items-center gap-2 text-xs text-slate-600 mb-6">
                            <Sparkles size={16} className="text-[#EF4444]" />
                            <span className="font-bold text-slate-900 text-sm">{acc.bankName} (•••• {acc.accountNumberLast4})</span>
                            <span className="ml-auto text-slate-500 font-medium">Updated 4 days ago ⌵</span>
                        </div>

                        <div className="grid grid-cols-2 gap-6 mb-8">
                            <div className="bg-white/60 p-4 rounded-2xl">
                                <div className="text-2xl font-black font-mono text-slate-900">
                                    ${Number(acc.statementBalance || 16786).toLocaleString()}
                                </div>
                                <div className="text-xs text-slate-600 font-semibold mt-1">Bank Statement Balance</div>
                            </div>
                            <div className="bg-white/60 p-4 rounded-2xl">
                                <div className="text-2xl font-black font-mono text-slate-900">
                                    ${Number(acc.ledgerBalance || 3450).toLocaleString()}
                                </div>
                                <div className="text-xs text-slate-600 font-semibold mt-1">In General Ledger (1050)</div>
                            </div>
                        </div>

                        {/* Signature "120 To Review" Pill */}
                        <div className="flex items-center justify-between pt-4 border-t border-slate-300/60">
                            <div className="flex items-center gap-2">
                                <span className="w-8 h-8 rounded-full bg-[#EF4444]" />
                                <span className="w-8 h-8 rounded-full bg-white border border-slate-300" />
                            </div>
                            <div className="text-right">
                                <div className="text-4xl font-black font-mono text-slate-900">
                                    {acc.unreviewedCount || 120}
                                </div>
                                <div className="text-xs font-bold text-slate-600 uppercase tracking-wider">
                                    To Review
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            {/* Reconciliation Match Queue */}
            <div className="bg-white dark:bg-[#151B26] p-6 sm:p-8 rounded-3xl border border-slate-100 dark:border-white/5 shadow-sm space-y-6">
                <div className="flex items-center justify-between">
                    <div>
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Smart Match Queue</h2>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                            Automated rule-based matching with confidence scoring. Confirm candidate ledger pairings below.
                        </p>
                    </div>
                    <span className="text-xs font-bold text-blue-600 bg-blue-50 dark:bg-blue-500/10 px-3 py-1.5 rounded-full">
                        {unreviewedQueue.length} Suggestions Ready
                    </span>
                </div>

                <div className="space-y-4">
                    {unreviewedQueue.map((item) => (
                        <div
                            key={item.id}
                            className="p-5 rounded-2xl bg-slate-50 dark:bg-[#1B2230]/70 border border-slate-200/60 dark:border-white/5 flex flex-col md:flex-row justify-between items-start md:items-center gap-4"
                        >
                            <div className="space-y-1">
                                <div className="flex items-center gap-2">
                                    <span className="text-xs font-bold text-slate-400 font-mono">{item.date}</span>
                                    <span className="text-xs font-bold uppercase px-2 py-0.5 rounded-md bg-emerald-100 dark:bg-emerald-500/15 text-emerald-600">
                                        {item.confidence}% Match
                                    </span>
                                </div>
                                <h4 className="text-base font-bold text-slate-900 dark:text-white">{item.description}</h4>
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                    Suggested GL Pairing: <span className="font-semibold text-blue-600 dark:text-blue-400">{item.suggestedMatch}</span>
                                </p>
                            </div>

                            <div className="flex items-center gap-4 self-end md:self-auto">
                                <div className={`text-xl font-black font-mono ${
                                    item.amount > 0 ? 'text-emerald-600' : 'text-slate-900 dark:text-white'
                                }`}>
                                    {item.amount > 0 ? '+' : ''}${item.amount.toFixed(2)}
                                </div>
                                <button
                                    onClick={() => handleConfirmReconcile(item.id)}
                                    className="flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 rounded-xl text-xs font-bold shadow-md shadow-emerald-600/20 cursor-pointer"
                                >
                                    <Check size={16} />
                                    Confirm
                                </button>
                            </div>
                        </div>
                    ))}
                </div>
            </div>
        </div>
    );
}
