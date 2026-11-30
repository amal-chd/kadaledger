import type { firestore as AdminFirestore } from 'firebase-admin';
import { FieldValue, GeoPoint } from 'firebase-admin/firestore';
import {
    BACKUP_FORMAT, BACKUP_VERSION, BackupDoc, BackupInputError, BackupV2, EXCLUDED_COLLECTIONS,
    countDocs, decodeValue, encodeValue, sanitizeVendor,
} from './format';
import type { LiveState, RestorePlan } from './restore-plan';

type Firestore = AdminFirestore.Firestore;
type DocRef = AdminFirestore.DocumentReference;
type CollRef = AdminFirestore.CollectionReference;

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
async function allDocs(col: CollRef): Promise<AdminFirestore.QueryDocumentSnapshot[]> {
    const out: AdminFirestore.QueryDocumentSnapshot[] = [];
    let last: AdminFirestore.QueryDocumentSnapshot | undefined;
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
        if (!d || typeof d !== 'object' || (d.data != null && typeof d.data !== 'object')) throw new BackupInputError('The backup file is damaged.');
        return {
        id: safeId(d?.id),
        data: decodeValue(d.data ?? {}, f) as Record<string, unknown>,
        ...(d.collections ? { collections: Object.fromEntries(Object.entries(d.collections).map(([k, v]) => [safeId(k), Array.isArray(v) ? v.map(walk) : []])) } : {}),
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
export async function applyRestorePlan(db: Firestore, vendorId: string, plan: RestorePlan): Promise<{ batches: number }> {
    const vendorRef = db.collection('vendors').doc(vendorId);
    let batches = 0;
    let i = 0;
    while (i < plan.groups.length) {
        const batch = db.batch();
        const customerDelta = new Map<string, number>();
        let pendingCents = 0;
        let customersDelta = 0;
        let ops = 0;
        while (i < plan.groups.length) {
            const g = plan.groups[i];
            const need = g.writes.length + (g.balance ? 1 : 0);
            if (ops > 0 && ops + need + customerDelta.size + 1 > MAX_OPS) break;
            for (const w of g.writes) batch.create(db.doc(`vendors/${vendorId}/${w.path}`) as DocRef, w.data);
            ops += g.writes.length;
            if (g.balance) {
                const c = Math.round(g.balance.delta * 100);
                customerDelta.set(g.balance.customerId, (customerDelta.get(g.balance.customerId) ?? 0) + c);
                pendingCents += c;
            }
            if (g.vendor) {
                pendingCents += Math.round(g.vendor.totalPending * 100);
                customersDelta += g.vendor.totalCustomers;
            }
            i++;
        }
        const now = new Date();
        for (const [cid, c] of customerDelta) {
            if (c) batch.update(vendorRef.collection('customers').doc(cid), { balance: FieldValue.increment(c / 100), updatedAt: now });
        }
        if (pendingCents || customersDelta) {
            batch.update(vendorRef, {
                ...(pendingCents ? { totalPending: FieldValue.increment(pendingCents / 100) } : {}),
                ...(customersDelta ? { totalCustomers: FieldValue.increment(customersDelta) } : {}),
            });
        }
        await batch.commit();
        batches++;
    }
    return { batches };
}
