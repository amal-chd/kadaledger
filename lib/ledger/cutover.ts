import { LedgerService } from './ledger-service';
import {
    reconcileBusiness, planCutover, CutoverBlockedError,
    type LegacyCustomer, type LegacyTransaction, type ReconciliationReport, type CutoverPlan,
} from './reconciliation';

/**
 * Cutover of one business from Firestore Khata to the Postgres ledger
 * (ADR-001, doc 22 §Cutover, backlog L-05).
 *
 * Vendor ledger state lives on the vendor document (`vendors/{v}.ledger`):
 *
 *   (none) ──begin──▶ CUTTING_OVER ──apply──▶ LIVE
 *
 * Once the state is set, writers that bypass the outbox (invoices, import)
 * are refused, and new customers are created ledger-tracked. Each existing
 * customer becomes ledger-tracked at its snapshot (`customer.ledgerTracked`),
 * after which every Khata write for it emits an outbox event — the write path
 * reads that flag inside its own transaction on the customer doc.
 *
 * Why this is exactly-once:
 *  - A Khata write that commits before a customer's snapshot is inside the
 *    snapshot balance; if it emitted an event, the snapshot marks that event
 *    INCLUDED_IN_OPENING in the same Firestore transaction.
 *  - A write that commits after the snapshot is not in the balance and its
 *    event stays PENDING; the relay posts it once the cutover row exists.
 *  - Firestore serialises the snapshot and the write on the customer doc, so
 *    there is no third case. The snapshot also sets ledgerTracked, so every
 *    later write emits an event.
 *  - Customers created after the cutover starts are tracked at creation
 *    (customer creation reads the vendor state in its transaction); a final
 *    sweep tracks zero-balance stragglers and reports any with a balance.
 *  - Opening entries + the cutover row commit in ONE Postgres transaction,
 *    so a crash leaves either nothing (re-run safely re-snapshots) or a
 *    complete cutover (re-run only flips the Firestore state to LIVE).
 *  - Re-snapshotting is safe: INCLUDED events stay INCLUDED and are inside
 *    the balance; newly PENDING ones get marked.
 */

export type VendorLedgerState = 'CUTTING_OVER' | 'LIVE';

export interface VendorLedgerInfo {
    state?: VendorLedgerState;
    startedAt?: string;
    cutoverAt?: string;
    reportChecksum?: string;
}

export interface CustomerSnapshot {
    customer: LegacyCustomer;
    transactions: LegacyTransaction[];
    includedEventIds: string[];
}

/** Firestore operations the cutover needs. Each method is one atomic step. */
export interface CutoverStore {
    getVendor(vendorId: string): Promise<{ exists: boolean; currency: string; ledger: VendorLedgerInfo }>;
    /** Compare-and-set of vendors/{v}.ledger.state; returns false if `from` didn't match. */
    transitionLedgerState(vendorId: string, from: VendorLedgerState | null, to: VendorLedgerState, extra: Partial<VendorLedgerInfo>): Promise<boolean>;
    listCustomerIds(vendorId: string): Promise<string[]>;
    /** Non-transactional reads for a dry run. Must not write anything. */
    readCustomerForDryRun(vendorId: string, customerId: string): Promise<{ customer: LegacyCustomer; transactions: LegacyTransaction[] } | null>;
    /**
     * ONE Firestore transaction: read the customer's balance and transactions,
     * mark every PENDING outbox event for this customer INCLUDED_IN_OPENING.
     * Returns null if the customer no longer exists.
     */
    snapshotCustomer(vendorId: string, customerId: string): Promise<CustomerSnapshot | null>;
    /**
     * After go-live: mark any customer the snapshot missed as tracked, if its
     * balance is zero (atomic check-and-set). A missed customer WITH a balance
     * means entries bypassed the ledger — reported, never silently fixed.
     */
    trackRemainingCustomers(vendorId: string): Promise<{ tracked: string[]; untrackedWithBalance: string[] }>;
}

export type CutoverResult =
    | { status: 'DRY_RUN'; report: ReconciliationReport; plan: CutoverPlan | null; blockedReason?: string }
    | { status: 'BLOCKED'; report: ReconciliationReport; reason: string }
    | { status: 'LIVE'; report: ReconciliationReport | null; plan: CutoverPlan | null; includedEvents: number; resumed: boolean;
        lateCustomersTracked: string[]; untrackedWithBalance: string[] }
    | { status: 'ALREADY_LIVE' };

export class CutoverError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'CutoverError';
    }
}

/** Snapshots until no new customers appear (customers created mid-cutover). */
async function snapshotAll(store: CutoverStore, vendorId: string, maxRounds = 5) {
    const snaps = new Map<string, CustomerSnapshot>();
    for (let round = 0; round < maxRounds; round++) {
        const ids = (await store.listCustomerIds(vendorId)).filter(id => !snaps.has(id));
        if (ids.length === 0) return [...snaps.values()];
        for (const id of ids) {
            const s = await store.snapshotCustomer(vendorId, id);
            if (s) snaps.set(id, s);
        }
    }
    throw new CutoverError('Customers kept being created during the cutover; retry at a quieter time');
}

export async function runCutover(args: {
    store: CutoverStore;
    ledger: LedgerService;
    vendorId: string;
    cutoverDate: string;
    performedBy: string;
    dryRun: boolean;
    acceptRecordedBalances?: boolean;
}): Promise<CutoverResult> {
    const { store, ledger, vendorId } = args;
    const vendor = await store.getVendor(vendorId);
    if (!vendor.exists) throw new CutoverError(`Vendor ${vendorId} not found`);
    if (vendor.ledger.state === 'LIVE') return { status: 'ALREADY_LIVE' };

    // ------------------------------------------------------------ dry run
    if (args.dryRun) {
        const customers: LegacyCustomer[] = [];
        const transactions: LegacyTransaction[] = [];
        for (const id of await store.listCustomerIds(vendorId)) {
            const r = await store.readCustomerForDryRun(vendorId, id);
            if (!r) continue;
            customers.push(r.customer);
            transactions.push(...r.transactions);
        }
        const report = reconcileBusiness({ businessId: vendorId, currency: vendor.currency, customers, transactions });
        try {
            return { status: 'DRY_RUN', report, plan: planCutover(report, { cutoverDate: args.cutoverDate, acceptRecordedBalances: args.acceptRecordedBalances }) };
        } catch (e) {
            if (e instanceof CutoverBlockedError) return { status: 'DRY_RUN', report, plan: null, blockedReason: e.message };
            throw e;
        }
    }

    // ---------------------------------------------- resume a finished apply
    if (await ledger.hasCutover(vendorId)) {
        if (vendor.ledger.state !== 'CUTTING_OVER') {
            throw new CutoverError(`Ledger has a cutover for ${vendorId} but Firestore state is ${vendor.ledger.state ?? 'none'}; investigate before continuing`);
        }
        await store.transitionLedgerState(vendorId, 'CUTTING_OVER', 'LIVE', { cutoverAt: new Date().toISOString() });
        const sweep = await store.trackRemainingCustomers(vendorId);
        return { status: 'LIVE', report: null, plan: null, includedEvents: 0, resumed: true,
            lateCustomersTracked: sweep.tracked, untrackedWithBalance: sweep.untrackedWithBalance };
    }

    // ------------------------------------------- 1. start emitting outbox
    if (vendor.ledger.state !== 'CUTTING_OVER') {
        const ok = await store.transitionLedgerState(vendorId, null, 'CUTTING_OVER', { startedAt: new Date().toISOString() });
        if (!ok) throw new CutoverError('Vendor ledger state changed concurrently; re-run');
    }

    // ------------------------------------------- 2. snapshot + mark events
    const snaps = await snapshotAll(store, vendorId);
    const report = reconcileBusiness({
        businessId: vendorId,
        currency: vendor.currency,
        customers: snaps.map(s => s.customer),
        transactions: snaps.flatMap(s => s.transactions),
    });

    // ------------------------------------------------------------ 3. plan
    let plan: CutoverPlan;
    try {
        plan = planCutover(report, { cutoverDate: args.cutoverDate, acceptRecordedBalances: args.acceptRecordedBalances });
    } catch (e) {
        // State stays CUTTING_OVER: events keep accumulating and will be
        // included by the next snapshot. Nothing is lost by stopping here.
        if (e instanceof CutoverBlockedError) return { status: 'BLOCKED', report, reason: e.message };
        throw e;
    }

    // ---------------------------------- 4. post openings + cutover (atomic)
    await ledger.applyCutover(plan, args.performedBy);

    // ------------------------------------------------------------ 5. live
    await store.transitionLedgerState(vendorId, 'CUTTING_OVER', 'LIVE', {
        cutoverAt: new Date().toISOString(),
        reportChecksum: plan.reportChecksum,
    });
    // ------------------------------------------------- 6. safety-net sweep
    const sweep = await store.trackRemainingCustomers(vendorId);
    return {
        status: 'LIVE', report, plan, resumed: false,
        includedEvents: snaps.reduce((n, s) => n + s.includedEventIds.length, 0),
        lateCustomersTracked: sweep.tracked,
        untrackedWithBalance: sweep.untrackedWithBalance,
    };
}
