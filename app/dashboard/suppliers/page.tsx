'use client';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { Plus, Search, Building2, Phone, Mail, FileText, ArrowUpRight, CheckCircle2 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function SuppliersPage() {
    const [suppliers, setSuppliers] = useState<any[]>([]);
    const [bills, setBills] = useState<any[]>([]);
    const [loading, setLoading] = useState(true);
    const [searchQuery, setSearchQuery] = useState('');
    const [isAddSupplierOpen, setIsAddSupplierOpen] = useState(false);
    const [isAddBillOpen, setIsAddBillOpen] = useState(false);
    const [selectedSupplierId, setSelectedSupplierId] = useState('');

    // Form inputs for new supplier
    const [newSupName, setNewSupName] = useState('');
    const [newSupPhone, setNewSupPhone] = useState('');
    const [newSupEmail, setNewSupEmail] = useState('');
    const [newSupTaxId, setNewSupTaxId] = useState('');

    // Form inputs for new bill
    const [newBillNumber, setNewBillNumber] = useState('');
    const [newBillAmount, setNewBillAmount] = useState('');
    const [newBillDate, setNewBillDate] = useState(new Date().toISOString().split('T')[0]);

    useEffect(() => {
        fetchData();
    }, []);

    const fetchData = async () => {
        const token = localStorage.getItem('token');
        if (!token) return;
        try {
            const headers = { 'Authorization': `Bearer ${token}` };
            const [resSuppliers, resBills] = await Promise.all([
                fetch('/api/suppliers', { headers }),
                fetch('/api/suppliers/bills', { headers })
            ]);

            if (resSuppliers.ok) {
                const data = await resSuppliers.json();
                setSuppliers(data);
            }
            if (resBills.ok) {
                const data = await resBills.json();
                setBills(data);
            }
        } catch (e) {
            console.error('Fetch suppliers failed', e);
        } finally {
            setLoading(false);
        }
    };

    const handleCreateSupplier = async (e: React.FormEvent) => {
        e.preventDefault();
        const token = localStorage.getItem('token');
        if (!newSupName) {
            toast.error('Supplier name is required');
            return;
        }

        try {
            const res = await fetch('/api/suppliers', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    name: newSupName,
                    phoneNumber: newSupPhone,
                    email: newSupEmail,
                    taxId: newSupTaxId
                })
            });

            if (res.ok) {
                toast.success('Supplier added successfully');
                setIsAddSupplierOpen(false);
                setNewSupName('');
                setNewSupPhone('');
                setNewSupEmail('');
                setNewSupTaxId('');
                fetchData();
            } else {
                const err = await res.json();
                toast.error(err.error || 'Failed to add supplier');
            }
        } catch (err) {
            toast.error('Network error creating supplier');
        }
    };

    const handleCreateBill = async (e: React.FormEvent) => {
        e.preventDefault();
        const token = localStorage.getItem('token');
        if (!selectedSupplierId || !newBillNumber || !newBillAmount) {
            toast.error('Supplier, bill number, and amount are required');
            return;
        }

        try {
            const res = await fetch('/api/suppliers/bills', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${token}`
                },
                body: JSON.stringify({
                    supplierId: selectedSupplierId,
                    billNumber: newBillNumber,
                    amount: newBillAmount.trim(), // exact decimal; the server parses it strictly
                    billDate: newBillDate,
                    description: `Inventory Bill #${newBillNumber}`
                })
            });

            if (res.ok) {
                toast.success('Supplier bill recorded & journal posted to GL');
                setIsAddBillOpen(false);
                setNewBillNumber('');
                setNewBillAmount('');
                fetchData();
            } else {
                const err = await res.json();
                toast.error(err.error || 'Failed to record bill');
            }
        } catch (err) {
            toast.error('Network error creating bill');
        }
    };

    const filteredSuppliers = suppliers.filter(s =>
        (s.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
        (s.phoneNumber || '').includes(searchQuery)
    );

    const totalPayables = suppliers.reduce((sum, s) => sum + Number(s.currentPayable || 0), 0);

    return (
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8 pb-16 animate-fade-in">
            {/* Header */}
            <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <div>
                    <h1 className="text-3xl font-bold text-slate-900 dark:text-white">Supplier Management (AP)</h1>
                    <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                        Track accounts payable, vendor purchase bills, and disbursement schedules.
                    </p>
                </div>
                <div className="flex items-center gap-3">
                    <button
                        onClick={() => setIsAddBillOpen(true)}
                        className="flex items-center gap-2 bg-[#D9653B] hover:bg-[#C5572E] text-white px-4 py-2.5 rounded-xl font-medium shadow-md transition-all cursor-pointer"
                    >
                        <FileText size={18} />
                        Record Bill
                    </button>
                    <button
                        onClick={() => setIsAddSupplierOpen(true)}
                        className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2.5 rounded-xl font-medium shadow-md transition-all cursor-pointer"
                    >
                        <Plus size={18} />
                        Add Supplier
                    </button>
                </div>
            </div>

            {/* Total Payables Banner */}
            <div className="bg-gradient-to-r from-slate-900 to-slate-800 text-white p-6 sm:p-8 rounded-3xl border border-slate-700/60 shadow-xl flex flex-col sm:flex-row justify-between items-start sm:items-center gap-6">
                <div>
                    <div className="text-xs uppercase tracking-wider text-slate-400 font-bold mb-1">
                        Total Accounts Payable (Control Account 2010)
                    </div>
                    <div className="text-4xl sm:text-5xl font-black font-mono text-rose-400">
                        ${totalPayables.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                    </div>
                </div>
                <div className="flex items-center gap-6 text-sm">
                    <div>
                        <div className="font-bold text-white text-xl">{suppliers.length}</div>
                        <div className="text-slate-400 text-xs">Suppliers</div>
                    </div>
                    <div className="w-px h-10 bg-slate-700" />
                    <div>
                        <div className="font-bold text-white text-xl">{bills.length}</div>
                        <div className="text-slate-400 text-xs">Active Bills</div>
                    </div>
                </div>
            </div>

            {/* Search */}
            <div className="relative">
                <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                    type="text"
                    placeholder="Search supplier name, tax ID, or phone..."
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="w-full pl-11 pr-4 py-3 rounded-2xl bg-white dark:bg-[#151B26] border border-slate-200 dark:border-white/10 text-slate-900 dark:text-white placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
            </div>

            {/* Suppliers Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredSuppliers.map((supplier) => (
                    <div
                        key={supplier.id}
                        className="bg-white dark:bg-[#151B26] p-6 rounded-3xl border border-slate-100 dark:border-white/5 shadow-sm space-y-4 hover:shadow-md transition-shadow"
                    >
                        <div className="flex items-start justify-between">
                            <div className="flex items-center gap-3">
                                <div className="w-12 h-12 rounded-2xl bg-slate-100 dark:bg-white/5 flex items-center justify-center font-bold text-slate-700 dark:text-slate-200 text-lg">
                                    {supplier.name.substring(0, 1)}
                                </div>
                                <div>
                                    <Link href={`/dashboard/suppliers/${supplier.id}`} className="font-bold text-slate-900 dark:text-white text-base hover:underline">{supplier.name}</Link>
                                    <p className="text-xs text-slate-500 dark:text-slate-400">{supplier.phoneNumber || 'No phone'}</p>
                                </div>
                            </div>
                        </div>

                        <div className="pt-3 border-t border-slate-100 dark:border-white/5 flex items-center justify-between">
                            <div>
                                <span className="text-xs text-slate-500 dark:text-slate-400">Outstanding Payable:</span>
                                <div className="text-lg font-bold font-mono text-rose-500">
                                    ${Number(supplier.currentPayable || 0).toFixed(2)}
                                </div>
                            </div>
                            <button
                                onClick={() => {
                                    setSelectedSupplierId(supplier.id);
                                    setIsAddBillOpen(true);
                                }}
                                className="text-xs font-bold text-blue-600 dark:text-blue-400 hover:underline flex items-center gap-1 cursor-pointer"
                            >
                                Add Bill <ArrowUpRight size={14} />
                            </button>
                        </div>
                    </div>
                ))}
            </div>

            {/* Add Supplier Modal */}
            {isAddSupplierOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-white dark:bg-[#151B26] rounded-3xl p-6 sm:p-8 max-w-md w-full border border-slate-200 dark:border-white/10 shadow-2xl space-y-6"
                    >
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Add New Supplier</h2>
                        <form onSubmit={handleCreateSupplier} className="space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Company / Vendor Name</label>
                                <input
                                    type="text"
                                    required
                                    value={newSupName}
                                    onChange={(e) => setNewSupName(e.target.value)}
                                    placeholder="e.g. Metro Wholesale Goods"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Phone Number</label>
                                <input
                                    type="text"
                                    value={newSupPhone}
                                    onChange={(e) => setNewSupPhone(e.target.value)}
                                    placeholder="+1 555 123 4567"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Email</label>
                                <input
                                    type="email"
                                    value={newSupEmail}
                                    onChange={(e) => setNewSupEmail(e.target.value)}
                                    placeholder="vendor@company.com"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Tax ID / GSTIN / VAT</label>
                                <input
                                    type="text"
                                    value={newSupTaxId}
                                    onChange={(e) => setNewSupTaxId(e.target.value)}
                                    placeholder="e.g. 29AAAAA0000A1Z5"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white"
                                />
                            </div>
                            <div className="flex justify-end gap-3 pt-4">
                                <button
                                    type="button"
                                    onClick={() => setIsAddSupplierOpen(false)}
                                    className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 font-medium"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-6 py-2.5 rounded-xl bg-blue-600 text-white font-bold hover:bg-blue-700 shadow-lg shadow-blue-600/20"
                                >
                                    Save Supplier
                                </button>
                            </div>
                        </form>
                    </motion.div>
                </div>
            )}

            {/* Record Bill Modal */}
            {isAddBillOpen && (
                <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <motion.div
                        initial={{ opacity: 0, scale: 0.95 }}
                        animate={{ opacity: 1, scale: 1 }}
                        className="bg-white dark:bg-[#151B26] rounded-3xl p-6 sm:p-8 max-w-md w-full border border-slate-200 dark:border-white/10 shadow-2xl space-y-6"
                    >
                        <h2 className="text-xl font-bold text-slate-900 dark:text-white">Record Supplier Bill</h2>
                        <form onSubmit={handleCreateBill} className="space-y-4">
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Supplier</label>
                                <select
                                    required
                                    value={selectedSupplierId}
                                    onChange={(e) => setSelectedSupplierId(e.target.value)}
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white"
                                >
                                    <option value="">Select Supplier...</option>
                                    {suppliers.map(s => (
                                        <option key={s.id} value={s.id}>{s.name}</option>
                                    ))}
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Bill Reference Number</label>
                                <input
                                    type="text"
                                    required
                                    value={newBillNumber}
                                    onChange={(e) => setNewBillNumber(e.target.value)}
                                    placeholder="e.g. BILL-99201"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Bill Amount</label>
                                <input
                                    type="number"
                                    step="0.01"
                                    required
                                    value={newBillAmount}
                                    onChange={(e) => setNewBillAmount(e.target.value)}
                                    placeholder="0.00"
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white font-mono"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-500 uppercase mb-1">Bill Date</label>
                                <input
                                    type="date"
                                    required
                                    value={newBillDate}
                                    onChange={(e) => setNewBillDate(e.target.value)}
                                    className="w-full px-4 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 bg-slate-50 dark:bg-white/5 text-slate-900 dark:text-white"
                                />
                            </div>
                            <div className="flex justify-end gap-3 pt-4">
                                <button
                                    type="button"
                                    onClick={() => setIsAddBillOpen(false)}
                                    className="px-5 py-2.5 rounded-xl border border-slate-200 dark:border-white/10 text-slate-600 dark:text-slate-400 font-medium"
                                >
                                    Cancel
                                </button>
                                <button
                                    type="submit"
                                    className="px-6 py-2.5 rounded-xl bg-[#D9653B] text-white font-bold hover:bg-[#C5572E] shadow-lg shadow-[#D9653B]/20"
                                >
                                    Record & Post GL
                                </button>
                            </div>
                        </form>
                    </motion.div>
                </div>
            )}
        </div>
    );
}
