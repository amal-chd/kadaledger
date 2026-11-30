import type { Firestore } from 'firebase-admin/firestore';
import type { CutoverStore, VendorLedgerInfo, VendorLedgerState, CustomerSnapshot } from './cutover';

/**
 * Firestore implementation of CutoverStore.
 *
 * The server SDK runs transactions with pessimistic locks: documents read in
 * a transaction are locked until it commits. snapshotCustomer reads the
 * customer doc, so it serialises with POST /api/transactions (which also
 * reads and updates that doc) — a Khata write is either fully before the
 * snapshot or fully after it.
 *
 * Limits: one snapshot transaction marks at most ~450 pending outbox events
 * (Firestore allows 500 writes per transaction). With the outbox off before
 * cutover, a customer only has events created during the cutover window.
 */
const MAX_MARKS_PER_TX = 450;

export class FirestoreCutoverStore implements CutoverStore {
    constructor(private readonly db: Firestore) {}

    private vendorRef(vendorId: string) {
        return this.db.collection('vendors').doc(vendorId);
    }

    async getVendor(vendorId: string) {
        const snap = await this.vendorRef(vendorId).get();
        return {
            exists: snap.exists,
            currency: String(snap.get('currency') || 'INR').toUpperCase(),
            ledger: (snap.get('ledger') || {}) as VendorLedgerInfo,
        };
    }

    async transitionLedgerState(vendorId: string, from: VendorLedgerState | null, to: VendorLedgerState, extra: Partial<VendorLedgerInfo>) {
        const ref = this.vendorRef(vendorId);
        return this.db.runTransaction(async (t) => {
            const snap = await t.get(ref);
            if (!snap.exists) return false;
            const current = (snap.get('ledger')?.state ?? null) as VendorLedgerState | null;
            if (current !== from) return false;
            t.update(ref, { ledger: { ...(snap.get('ledger') || {}), ...extra, state: to } });
            return true;
        });
    }

    async listCustomerIds(vendorId: string) {
        const snap = await this.vendorRef(vendorId).collection('customers').select().get();
        return snap.docs.map(d => d.id).sort();
    }

    async readCustomerForDryRun(vendorId: string, customerId: string) {
        const ref = this.vendorRef(vendorId).collection('customers').doc(customerId);
        const [c, txs] = await Promise.all([ref.get(), ref.collection('transactions').get()]);
        if (!c.exists) return null;
        return {
            customer: { id: c.id, name: c.get('name'), balance: c.get('balance') },
            transactions: txs.docs.map(t => ({ id: t.id, customerId: c.id, type: t.get('type'), amount: t.get('amount') })),
        };
    }

    async snapshotCustomer(vendorId: string, customerId: string): Promise<CustomerSnapshot | null> {
        const vendorRef = this.vendorRef(vendorId);
        const customerRef = vendorRef.collection('customers').doc(customerId);
        const pendingQuery = vendorRef.collection('ledger_outbox')
            .where('customerId', '==', customerId)
            .where('status', '==', 'PENDING');

        return this.db.runTransaction(async (t) => {
            const c = await t.get(customerRef);
            if (!c.exists) return null;
            const [txs, pending] = await Promise.all([
                t.get(customerRef.collection('transactions')),
                t.get(pendingQuery),
            ]);
            if (pending.size > MAX_MARKS_PER_TX) {
                throw new Error(`Customer ${customerId} has ${pending.size} pending outbox events; too many to mark in one transaction`);
            }
            const now = new Date();
            for (const ev of pending.docs) {
                t.update(ev.ref, { status: 'INCLUDED_IN_OPENING', includedAt: now });
            }
            // From this commit on, every Khata write for this customer emits an event.
            t.update(customerRef, { ledgerTracked: true, ledgerSnapshotAt: now });
            return {
                customer: { id: c.id, name: c.get('name'), balance: c.get('balance') },
                transactions: txs.docs.map(x => ({ id: x.id, customerId: c.id, type: x.get('type'), amount: x.get('amount') })),
                includedEventIds: pending.docs.map(d => d.id),
            };
        });
    }

    async trackRemainingCustomers(vendorId: string) {
        const customers = this.vendorRef(vendorId).collection('customers');
        const untracked = (await customers.get()).docs.filter(d => d.get('ledgerTracked') !== true);
        const tracked: string[] = [];
        const untrackedWithBalance: string[] = [];
        for (const d of untracked) {
            const outcome = await this.db.runTransaction(async (t) => {
                const cur = await t.get(d.ref);
                if (!cur.exists || cur.get('ledgerTracked') === true) return 'SKIP';
                if (Number(cur.get('balance') || 0) !== 0) return 'BALANCE';
                t.update(d.ref, { ledgerTracked: true });
                return 'TRACKED';
            });
            if (outcome === 'TRACKED') tracked.push(d.id);
            if (outcome === 'BALANCE') untrackedWithBalance.push(d.id);
        }
        return { tracked, untrackedWithBalance };
    }
}
