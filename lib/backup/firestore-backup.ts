import {
    FieldValue, GeoPoint, type CollectionReference as CollRef, type DocumentReference as DocRef, type Firestore, type QueryDocumentSnapshot,
} from 'firebase-admin/firestore';
import {
    BACKUP_FORMAT, BACKUP_VERSION, BackupDoc, BackupInputError, BackupV2, EXCLUDED_COLLECTIONS,
    countDocs, decodeValue, encodeValue, sanitizeVendor,
} from './format';
import { Money } from '../accounting/money';
import { moveBalance } from '../ledger/balances';
import { vendorLedgerLocked } from '../ledger/outbox';
import type { LiveState, RestorePlan } from './restore-plan';


/** Runs `fn` over `items` with at most `limit` in flight. */
async function pool<T, R>(items: T[], limit: number, fn: (x: T) => Promise<R>): Promise<R[]> {
    const out = new Array<R>(items.length);
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (next < items.length) {
            const i = next++;
            out[i] = await fn(items[i]);
        }
    }));
    return out;
}

const PAGE = 1000;

/** All documents of a collection, paged by document id so large ledgers don't time out one query. */
async function allDocs(col: CollRef): Promise<QueryDocumentSnapshot[]> {
    const out: QueryDocumentSnapshot[] = [];
    let last: QueryDocumentSnapshot | undefined;
    for (;;) {
        let q = col.orderBy('__name__').limit(PAGE);
        if (last) q = q.startAfter(last);
        const snap = await q.get();
        out.push(...snap.docs);
        if (snap.size < PAGE) return out;
        last = snap.docs[snap.docs.length - 1];
    }
}

async function dumpCollection(col: CollRef): Promise<BackupDoc[]> {
    const docs = await allDocs(col);
    return pool(docs, 16, async (d) => {
        const doc: BackupDoc = { id: d.id, data: encodeValue(d.data()) as Record<string, unknown> };
        const subs = await d.ref.listCollections();
        if (subs.length) {
            doc.collections = {};
            for (const s of subs) doc.collections[s.id] = await dumpCollection(s);
        }
        return doc;
    });
}

/** The vendor's whole Firestore subtree (minus internal queues and secrets), ids kept. */
export async function exportVendorBackup(db: Firestore, vendorId: string): Promise<BackupV2 | null> {
    const vendorRef = db.collection('vendors').doc(vendorId);
    const snap = await vendorRef.get();
    if (!snap.exists) return null;
    const cols = (await vendorRef.listCollections()).filter((c) => !EXCLUDED_COLLECTIONS.has(c.id));
    const collections: Record<string, BackupDoc[]> = {};
    for (const c of cols) collections[c.id] = await dumpCollection(c);
    return {
        format: BACKUP_FORMAT,
        version: BACKUP_VERSION,
        exportedAt: new Date().toISOString(),
        vendor: { id: vendorId, data: encodeValue(sanitizeVendor(snap.data() ?? {})) as Record<string, unknown> },
        collections,
        counts: countDocs(collections),
    };
}

function safeId(id: unknown): string {
    const s = String(id ?? '');
    if (!s || s.length > 700 || s.includes('/') || s === '.' || s === '..' || /^__.*__$/.test(s)) {
        throw new BackupInputError(`The backup contains an invalid record id "${s.slice(0, 40)}".`);
    }
    return s;
}

/** Decodes a backup's tagged values into what Firestore stores (Dates, references, geopoints). */
export function decodeBackupDocs(db: Firestore, docs: BackupDoc[]): BackupDoc[] {
    const f = { ref: (p: string) => db.doc(p), geo: (lat: number, lng: number) => new GeoPoint(lat, lng) };
    const walk = (d: BackupDoc): BackupDoc => {
        if (!d || typeof d !== 'object' || !d.data || typeof d.data !== 'object' || Array.isArray(d.data)) {
            throw new BackupInputError('The backup file is damaged.');
        }
        const nested = Object.entries(d.collections ?? {}).map(([name, children]) => {
            if (!Array.isArray(children)) throw new BackupInputError('Invalid nested collection.');
            return [safeId(name), children.map(walk)];
        });
        return {
            id: safeId(d.id),
            data: decodeValue(d.data, f) as Record<string, unknown>,
            ...(nested.length ? { collections: Object.fromEntries(nested) } : {}),
        };
    };
    if (!Array.isArray(docs)) throw new BackupInputError('The backup file is damaged.');
    return docs.map(walk);
}

/** What exists now, for the planner. `otherCollections` are read as ids only. */
export async function loadLiveState(db: Firestore, vendorId: string, otherCollections: string[]): Promise<LiveState> {
    const vendorRef = db.collection('vendors').doc(vendorId);
    const [customerDocs, vendorTxRefs] = await Promise.all([
        allDocs(vendorRef.collection('customers')),
        vendorRef.collection('transactions').listDocuments(),
    ]);
    const customers = new Map(customerDocs.map((d) => [d.id, d.data()]));
    const customerTx = new Map<string, Map<string, Record<string, any>>>();
    await pool(customerDocs, 16, async (c) => {
        const txs = await allDocs(c.ref.collection('transactions'));
        customerTx.set(c.id, new Map(txs.map((t) => [t.id, t.data()])));
    });
    const topLevel = new Map<string, Set<string>>();
    await Promise.all(otherCollections.map(async (name) => {
        const refs = await vendorRef.collection(name).listDocuments();
        topLevel.set(name, new Set(refs.map((r) => r.id)));
    }));
    return { customers, customerTx, vendorTxIds: new Set(vendorTxRefs.map((r) => r.id)), topLevel };
}

const MAX_OPS = 450; // Firestore allows 500 writes per batch; leave room for counter updates.

/**
 * Applies a plan. Every write is a `create` (fails rather than overwrite), and
 * each group lands atomically with its balance updates.
 */
export async function applyRestorePlan(db: Firestore, vendorId: string, plan: RestorePlan, currency = 'INR'): Promise<{ batches: number }> {
    if (plan.groups.some(group => group.writes.length + (group.balance ? 1 : 0) + 1 > MAX_OPS)) {
        throw new BackupInputError('A record has too many linked records for an atomic restore. Contact support.');
    }
    const vendorRef = db.collection('vendors').doc(vendorId);
    let batches = 0;
    let i = 0;
    while (i < plan.groups.length) {
        const writes: RestorePlan['groups'][number]['writes'] = [];
        const customerDelta = new Map<string, bigint>();
        let pending = 0n;
        let customersDelta = 0;
        while (i < plan.groups.length) {
            const g = plan.groups[i];
            const need = g.writes.length + (g.balance ? 1 : 0);
            if (writes.length && writes.length + need + customerDelta.size + 1 > MAX_OPS) break;
            writes.push(...g.writes);
            if (g.balance) {
                const delta = Money.parse(g.balance.delta, currency).amount;
                const id = g.balance.customerId;
                customerDelta.set(id, (customerDelta.get(id) ?? 0n) + delta);
                pending += delta;
            }
            if (g.vendor) {
                pending += Money.parse(g.vendor.totalPending, currency).amount;
                customersDelta += g.vendor.totalCustomers;
            }
            i++;
        }
        const newCustomers = new Map(writes.filter(w => /^customers\/[^/]+$/.test(w.path)).map(w => [w.path.slice(10), w]));
        await db.runTransaction(async tx => {
            const vendor = await tx.get(vendorRef);
            if (!vendor.exists || vendorLedgerLocked(vendor.data()) || (vendor.get('currency') || 'INR').toUpperCase() !== currency) {
                throw new BackupInputError('Business settings changed. Stop and review the restore.');
            }
            const existing = [...customerDelta.keys()].filter(id => !newCustomers.has(id));
            const snapshots = await Promise.all(existing.map(id => tx.get(vendorRef.collection('customers').doc(id))));
            const now = new Date();
            for (const doc of snapshots) {
                if (!doc.exists || doc.get('ledgerTracked')) throw new BackupInputError('Customer changed during restore. Refresh and retry.');
                tx.update(doc.ref, { ...moveBalance(doc.data()!, currency, customerDelta.get(doc.id)!), updatedAt: now });
            }
            for (const w of writes) {
                const id = w.path.slice(10);
                const data = newCustomers.get(id) === w
                    ? { ...w.data, ...moveBalance(w.data, currency, customerDelta.get(id) ?? 0n) }
                    : w.data;
                tx.create(db.doc(`vendors/${vendorId}/${w.path}`), data);
            }
            if (pending || customersDelta) tx.update(vendorRef, {
                ...(pending ? { totalPending: FieldValue.increment(new Money(pending, currency).toMajor()) } : {}),
                ...(customersDelta ? { totalCustomers: FieldValue.increment(customersDelta) } : {}),
            });
        });
        batches++;
    }
    return { batches };
}
