/**
 * Restore planner — pure. Given what is live and what is in the backup, it
 * works out which documents to CREATE and how balances move. It never plans
 * an overwrite or a delete, so a restore can only add what is missing:
 *
 * - A customer that still exists (same id, or same phone number) is kept as
 *   it is; only Khata entries missing from it are added, and its balance moves
 *   by exactly those entries.
 * - An entry already present (same id, or same date + type + amount +
 *   description) is skipped, so restoring the same file twice changes nothing.
 * - A customer that no longer exists comes back with its entries and, for a
 *   v2 backup, the balance it had when the backup was taken.
 * - Any other record (suppliers, invoices, items, …) is added only if its
 *   document is missing, together with everything under it.
 */
import { BackupDoc, BackupV2, LegacyImport, phoneKey } from './format';

export interface LiveState {
    customers: Map<string, Record<string, any>>;
    /** customerId → (transactionId → data) */
    customerTx: Map<string, Map<string, Record<string, any>>>;
    vendorTxIds: Set<string>;
    /** other top-level collections → ids that exist */
    topLevel: Map<string, Set<string>>;
}

export interface PlannedWrite {
    /** Path relative to the vendor document, e.g. `customers/c1/transactions/t1`. */
    path: string;
    data: Record<string, unknown>;
}

/**
 * Writes that must land together (one Firestore batch). A group's balance
 * effects travel with it, so an interrupted restore never leaves a balance
 * that disagrees with the entries — re-running it just finishes the job.
 */
export interface WriteGroup {
    writes: PlannedWrite[];
    /** customers/{customerId}.balance and vendor.totalPending both move by delta. */
    balance?: { customerId: string; delta: number };
    /** vendor counters moved by a restored customer document. */
    vendor?: { totalPending: number; totalCustomers: number };
}

export interface RestoreSummary {
    customersAdded: number;
    customersMatched: number;
    entriesAdded: number;
    entriesAlreadyPresent: number;
    otherAdded: Record<string, number>;
    otherAlreadyPresent: Record<string, number>;
    balanceChange: number;
}

export interface RestorePlan {
    groups: WriteGroup[];
    summary: RestoreSummary;
}

const KHATA = new Set(['customers', 'transactions']);

const cents = (n: unknown) => Math.round(Number(n || 0) * 100);
const fromCents = (c: number) => c / 100;

function deltaCents(tx: Record<string, any>): number {
    const t = String(tx.type ?? '').toUpperCase();
    if (t === 'CREDIT') return cents(tx.amount);
    if (t === 'PAYMENT' || t === 'DEBIT') return -cents(tx.amount);
    return 0;
}

function dateMs(v: unknown): number {
    if (v instanceof Date) return v.getTime();
    if (v && typeof (v as any).toDate === 'function') return (v as any).toDate().getTime();
    const d = new Date(v as any);
    return Number.isNaN(d.getTime()) ? 0 : d.getTime();
}

function signature(tx: Record<string, any>): string {
    const t = String(tx.type ?? '').toUpperCase() === 'DEBIT' ? 'PAYMENT' : String(tx.type ?? '').toUpperCase();
    return `${dateMs(tx.date)}|${t}|${cents(tx.amount)}|${String(tx.description ?? '').trim()}`;
}

/** Small deterministic hash for ids of rows that came without one (legacy CSV). */
export function stableId(prefix: string, s: string): string {
    let h1 = 0x811c9dc5, h2 = 0x01000193;
    for (let i = 0; i < s.length; i++) {
        const c = s.charCodeAt(i);
        h1 = Math.imul(h1 ^ c, 16777619) >>> 0;
        h2 = Math.imul(h2 ^ c, 2246822519) >>> 0;
    }
    return `${prefix}${h1.toString(36)}${h2.toString(36)}`;
}

function emptySummary(): RestoreSummary {
    return { customersAdded: 0, customersMatched: 0, entriesAdded: 0, entriesAlreadyPresent: 0, otherAdded: {}, otherAlreadyPresent: {}, balanceChange: 0 };
}

/** Rewrites the owner of restored docs (a backup may come from another account). */
function own(data: Record<string, unknown>, vendorId: string): Record<string, unknown> {
    return 'vendorId' in data ? { ...data, vendorId } : data;
}

/** Index of live customers by phone, for backups whose ids differ from live (customer re-added by hand). */
function phoneIndex(live: LiveState): Map<string, string> {
    const m = new Map<string, string>();
    for (const [id, c] of live.customers) {
        const k = phoneKey(c.phoneNumber ?? c.phoneSearchKey);
        if (k && !m.has(k)) m.set(k, id);
    }
    return m;
}

/** Multiset of live entry signatures per customer, consumed as backup entries match. */
class Seen {
    private ids: Set<string>;
    private sigs = new Map<string, number>();
    constructor(live: Map<string, Record<string, any>> | undefined) {
        this.ids = new Set(live?.keys() ?? []);
        for (const tx of live?.values() ?? []) {
            const s = signature(tx);
            this.sigs.set(s, (this.sigs.get(s) ?? 0) + 1);
        }
    }
    /** true if this backup entry is already live (and records it as matched). */
    has(id: string, tx: Record<string, any>): boolean {
        if (this.ids.has(id)) {
            const s = signature(tx);
            const n = this.sigs.get(s) ?? 0;
            if (n > 0) this.sigs.set(s, n - 1);
            return true;
        }
        const s = signature(tx);
        const n = this.sigs.get(s) ?? 0;
        if (n > 0) { this.sigs.set(s, n - 1); return true; }
        return false;
    }
    add(id: string, tx: Record<string, any>) { this.ids.add(id); }
}

function subtree(base: string, doc: BackupDoc, vendorId: string, out: PlannedWrite[] = []): PlannedWrite[] {
    out.push({ path: `${base}/${doc.id}`, data: own(doc.data, vendorId) });
    for (const [sub, docs] of Object.entries(doc.collections ?? {})) {
        for (const d of docs) subtree(`${base}/${doc.id}/${sub}`, d, vendorId, out);
    }
    return out;
}

function finish(groups: WriteGroup[], summary: RestoreSummary): RestorePlan {
    let c = 0;
    for (const g of groups) {
        if (g.balance) c += cents(g.balance.delta);
        if (g.vendor) c += cents(g.vendor.totalPending);
    }
    summary.balanceChange = fromCents(c);
    return { groups, summary };
}

/** Entry write group: the customer's copy, the vendor-wide copy if missing, and the balance move. */
function entryGroup(customerId: string, id: string, data: Record<string, unknown>, vendorTxIds: Set<string>): WriteGroup {
    const writes: PlannedWrite[] = [{ path: `customers/${customerId}/transactions/${id}`, data }];
    if (!vendorTxIds.has(id)) {
        writes.push({ path: `transactions/${id}`, data });
        vendorTxIds.add(id);
    }
    const delta = fromCents(deltaCents(data as Record<string, any>));
    return delta ? { writes, balance: { customerId, delta } } : { writes };
}

export function planRestoreV2(backup: BackupV2, live: LiveState, vendorId: string): RestorePlan {
    const groups: WriteGroup[] = [];
    const summary = emptySummary();
    const byPhone = phoneIndex(live);
    const vendorTxIds = new Set(live.vendorTxIds);

    const backupCustomers = backup.collections.customers ?? [];
    const mirror = backup.collections.transactions ?? [];
    const mirrorByCustomer = new Map<string, BackupDoc[]>();
    for (const d of mirror) {
        const cid = String(d.data.customerId ?? '');
        if (!mirrorByCustomer.has(cid)) mirrorByCustomer.set(cid, []);
        mirrorByCustomer.get(cid)!.push(d);
    }
    const handledMirror = new Set<string>();
    const restored = new Map<string, Seen>(); // customers created by this restore

    for (const bc of backupCustomers) {
        // Entries for this customer: its own copies, plus mirror copies it lacks.
        const ownEntries = bc.collections?.transactions ?? [];
        const ids = new Set(ownEntries.map((d) => d.id));
        const entries = [...ownEntries, ...(mirrorByCustomer.get(bc.id) ?? []).filter((d) => !ids.has(d.id))];
        for (const d of mirrorByCustomer.get(bc.id) ?? []) handledMirror.add(d.id);

        const pk = phoneKey(bc.data.phoneNumber ?? bc.data.phoneSearchKey);
        let targetId = live.customers.has(bc.id) ? bc.id : (pk && byPhone.get(pk)) || null;
        let seen = targetId ? restored.get(targetId) ?? new Seen(live.customerTx.get(targetId)) : null;

        if (!targetId) {
            // Customer is gone: bring it back. Its document starts at the backup
            // balance minus its entries; each entry then adds its own amount, so
            // the final balance equals the backup's even if the restore is resumed.
            const { ledgerTracked: _lt, ...rest } = bc.data as Record<string, unknown>;
            const entriesCents = entries.reduce((s, e) => s + deltaCents(e.data), 0);
            const base = fromCents(cents(bc.data.balance) - entriesCents);
            const writes = [{ path: `customers/${bc.id}`, data: own({ ...rest, id: bc.id, balance: base }, vendorId) }];
            for (const [sub, docs] of Object.entries(bc.collections ?? {})) {
                if (sub === 'transactions') continue;
                for (const d of docs) subtree(`customers/${bc.id}/${sub}`, d, vendorId, writes);
            }
            groups.push({ writes, vendor: { totalPending: base, totalCustomers: 1 } });
            summary.customersAdded++;
            targetId = bc.id;
            seen = new Seen(undefined);
            restored.set(bc.id, seen);
            if (pk) byPhone.set(pk, bc.id);
        } else if (!restored.has(targetId)) {
            summary.customersMatched++;
            restored.set(targetId, seen!);
        }

        for (const e of entries) {
            if (seen!.has(e.id, e.data)) { summary.entriesAlreadyPresent++; continue; }
            seen!.add(e.id, e.data);
            const data = own(
                targetId === bc.id ? e.data : { ...e.data, customerId: targetId, customer: { ...((e.data.customer as object) ?? {}), id: targetId } },
                vendorId
            );
            groups.push(entryGroup(targetId, e.id, data, vendorTxIds));
            summary.entriesAdded++;
        }
    }

    // Vendor-wide copies whose customer is not in the backup (deleted before it was taken).
    for (const d of mirror) {
        if (handledMirror.has(d.id)) continue;
        if (vendorTxIds.has(d.id)) { summary.entriesAlreadyPresent++; continue; }
        groups.push({ writes: [{ path: `transactions/${d.id}`, data: own(d.data, vendorId) }] });
        vendorTxIds.add(d.id);
        summary.entriesAdded++;
    }

    // Everything else: add missing documents with their whole subtree.
    for (const [name, docs] of Object.entries(backup.collections)) {
        if (KHATA.has(name)) continue;
        const existing = live.topLevel.get(name) ?? new Set<string>();
        for (const d of docs) {
            if (existing.has(d.id)) {
                summary.otherAlreadyPresent[name] = (summary.otherAlreadyPresent[name] ?? 0) + 1;
                continue;
            }
            groups.push({ writes: subtree(name, d, vendorId) });
            summary.otherAdded[name] = (summary.otherAdded[name] ?? 0) + 1;
        }
    }

    return finish(groups, summary);
}

/** Old CSV backups (and the old JSON import body): rows of Khata entries with customer name/phone. */
export function planRestoreLegacy(input: LegacyImport, live: LiveState, vendorId: string, now: Date): RestorePlan {
    const groups: WriteGroup[] = [];
    const summary = emptySummary();
    const byPhone = phoneIndex(live);
    const vendorTxIds = new Set(live.vendorTxIds);

    // Live customers without a phone, by exact name — only used when the row has no phone either.
    const byNameNoPhone = new Map<string, string | null>();
    for (const [id, c] of live.customers) {
        if (phoneKey(c.phoneNumber)) continue;
        const n = String(c.name ?? '').trim().toLowerCase();
        if (!n) continue;
        byNameNoPhone.set(n, byNameNoPhone.has(n) ? null : id); // ambiguous names never match
    }

    interface Target { id: string; name: string; phone: string; seen: Seen }
    const targets = new Map<string, Target>();
    const keyOf = (name: string, phone: string) => (phoneKey(phone) ? `p:${phoneKey(phone)}` : `n:${name.trim().toLowerCase()}`);

    const resolve = (name: string, phone: string, hintId?: string): Target => {
        const key = keyOf(name, phone);
        const known = targets.get(key);
        if (known) return known;
        let id: string | null = null;
        if (hintId && live.customers.has(hintId)) id = hintId;
        else if (phoneKey(phone)) id = byPhone.get(phoneKey(phone)) ?? null;
        else id = byNameNoPhone.get(name.trim().toLowerCase()) ?? null;
        let t: Target;
        if (id) {
            t = { id, name, phone, seen: new Seen(live.customerTx.get(id)) };
            summary.customersMatched++;
        } else {
            const newId = hintId || stableId('imp_', key);
            t = { id: newId, name, phone, seen: new Seen(undefined) };
            groups.push({
                writes: [{
                    path: `customers/${newId}`,
                    data: {
                        id: newId, name: name || null, phoneNumber: phone || null, phoneSearchKey: phone || null,
                        balance: 0, vendorId, createdAt: now, updatedAt: now,
                    },
                }],
                vendor: { totalPending: 0, totalCustomers: 1 },
            });
            summary.customersAdded++;
        }
        targets.set(key, t);
        return t;
    };

    for (const c of input.customers) resolve(c.name, c.phone, c.id);

    const occurrences = new Map<string, number>();
    for (const r of input.rows) {
        const t = resolve(r.customerName, r.customerPhone, r.customerId);
        const tx = { type: r.type, amount: r.amount, date: r.date, description: r.description };
        const sig = `${t.id}|${signature(tx)}`;
        const n = (occurrences.get(sig) ?? 0) + 1;
        occurrences.set(sig, n);
        const id = r.transactionId || stableId('imp_', `${sig}#${n}`);
        if (t.seen.has(id, tx)) { summary.entriesAlreadyPresent++; continue; }
        t.seen.add(id, tx);
        const data = {
            id, vendorId, customerId: t.id, type: r.type, amount: r.amount, amountMinor: String(cents(r.amount)),
            description: r.description, date: r.date, createdAt: r.date, recordedAt: now,
            source: 'IMPORT',
            customer: { id: t.id, name: t.name || null, phoneNumber: t.phone || null },
        };
        groups.push(entryGroup(t.id, id, data, vendorTxIds));
        summary.entriesAdded++;
    }

    return finish(groups, summary);
}
