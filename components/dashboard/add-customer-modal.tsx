'use client';

import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import GlassSheet, { fieldCls, labelCls } from '@/components/ui/glass-sheet';
import { brandBtn } from '@/components/dashboard/ui';
import { api } from '@/lib/client/api';

interface AddCustomerModalProps {
    isOpen: boolean;
    onClose: () => void;
    /** Called with the saved customer before the sheet closes. */
    onSuccess: (saved?: { id?: string }) => void;
    customer?: { id: string; name?: string | null; phoneNumber?: string | null; creditLimit?: number | null; dueDate?: string | null };
}

export default function AddCustomerModal({ isOpen, onClose, onSuccess, customer }: AddCustomerModalProps) {
    const [name, setName] = useState('');
    const [phone, setPhone] = useState('');
    const [limit, setLimit] = useState('');
    const [due, setDue] = useState('');
    const [loading, setLoading] = useState(false);

    useEffect(() => {
        if (isOpen) {
            setName(customer?.name || '');
            setPhone(customer?.phoneNumber || '');
            setLimit(customer?.creditLimit ? String(customer.creditLimit) : '');
            setDue(customer?.dueDate || '');
        }
    }, [isOpen, customer]);

    const submit = async (e: React.FormEvent) => {
        e.preventDefault();
        if (loading) return;
        setLoading(true);
        try {
            const saved = await api<{ id?: string }>(customer ? `/api/customers/${encodeURIComponent(customer.id)}` : '/api/customers', {
                method: customer ? 'PATCH' : 'POST',
                json: { name, phoneNumber: phone, creditLimit: limit.trim() || null, ...(customer ? { dueDate: due || null } : {}) },
            });
            toast.success(customer ? 'Customer saved' : 'Customer added');
            onSuccess(saved);
            onClose();
        } catch (err) {
            toast.error(err instanceof Error ? err.message : 'Could not save the customer');
        } finally {
            setLoading(false);
        }
    };

    return (
        <GlassSheet open={isOpen} onClose={onClose} title={customer ? 'Edit customer' : 'Add a customer'}>
            <form onSubmit={submit} className="space-y-4">
                <div>
                    <label className={labelCls} htmlFor="c-name">Name</label>
                    <input id="c-name" required maxLength={120} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} className={fieldCls} />
                </div>
                <div>
                    <label className={labelCls} htmlFor="c-phone">Phone number (optional)</label>
                    <input id="c-phone" type="tel" inputMode="tel" autoComplete="off" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="98460 12345" className={fieldCls} />
                    <p className="mt-1.5 text-xs text-slate-500">Needed for calls and WhatsApp reminders.</p>
                </div>
                <div>
                    <label className={labelCls} htmlFor="c-limit">Credit limit (optional)</label>
                    <input id="c-limit" inputMode="decimal" autoComplete="off" value={limit} onChange={(e) => setLimit(e.target.value.replace(/[^\d.]/g, ''))} placeholder="5000" className={fieldCls} />
                    <p className="mt-1.5 text-xs text-slate-500">You will see a warning once they owe more than this.</p>
                </div>
                {customer && <div>
                    <label className={labelCls} htmlFor="c-due">Payment due date (optional)</label>
                    <input id="c-due" type="date" value={due} onChange={(e) => setDue(e.target.value)} className={fieldCls} />
                </div>}
                <button disabled={loading} className={`${brandBtn} w-full`}>{loading ? 'Saving…' : customer ? 'Save changes' : 'Add customer'}</button>
            </form>
        </GlassSheet>
    );
}
