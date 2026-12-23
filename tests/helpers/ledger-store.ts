/**
 * Narrow in-memory double for route contracts. Buffers writes and rejects
 * reads after writes. No contention, indexes, server transforms or IAM.
 */
export class LedgerStore {
    readonly rows = new Map<string, Record<string, any>>();
    private next = 0;
    doc = (path: string) => ({
        path, id: path.split('/').pop()!,
        collection: (name: string): Query => this.collection(path + '/' + name),
        get: async (): Promise<Snap> => this.snapshot(path),
    });
    private snapshot(path: string) {
        const data = this.rows.get(path);
        return { id: path.split('/').pop()!, ref: this.doc(path), exists: !!data,
            data: () => data && { ...data }, get: (field: string) => data?.[field] };
    }
    collection(path: string): Query {
        return new Query(this, path, () => 'auto' + ++this.next);
    }
    getAll = async (...refs: { path: string }[]) => refs.filter(r => r.path).map(r => this.snapshot(r.path));
    async runTransaction<T>(fn: (tx: any) => Promise<T>) {
        const pending = new Map(this.rows);
        let writing = false;
        const put = (ref: Ref, data: Record<string, unknown>) => {
            writing = true;
            pending.set(ref.path, data);
        };
        const result = await fn({
            get: (ref: Ref | Query) => {
                if (writing) throw new Error('Read after write');
                return ref.get();
            },
            getAll: this.getAll,
            create: (ref: Ref, data: object) => {
                if (pending.has(ref.path)) throw new Error('Duplicate ' + ref.path);
                put(ref, { ...data });
            },
            update: (ref: Ref, data: object) => {
                if (!pending.has(ref.path)) throw new Error('Missing ' + ref.path);
                const next = { ...pending.get(ref.path) };
                for (const [field, value] of Object.entries(data)) {
                    const [key, child] = field.split('.');
                    if (child) next[key] = { ...next[key], [child]: value };
                    else next[key] = value;
                }
                put(ref, next);
            },
            set: put,
            delete: (ref: Ref) => { writing = true; pending.delete(ref.path); },
        });
        this.rows.clear();
        pending.forEach((v, k) => this.rows.set(k, v));
        return result;
    }
}
type Ref = ReturnType<LedgerStore['doc']>;
type Snap = ReturnType<LedgerStore['snapshot']>;
class Query {
    constructor(private db: LedgerStore, private path: string, private newId: () => string,
        private match: (value: Record<string, any>) => boolean = () => true, private max = Infinity) {}
    doc(id = this.newId()) { return this.db.doc(this.path + '/' + id); }
    select(..._fields: string[]) { return this; }
    limit(n: number) { return new Query(this.db, this.path, this.newId, this.match, n); }
    where(field: string, op: string, bound: any) {
        return new Query(this.db, this.path, this.newId, row => {
            const value = row[field];
            if (!this.match(row) || typeof value !== typeof bound) return false;
            if (op === '==') return value === bound;
            if (op === '>=') return value >= bound;
            if (op === '<') return value < bound;
            throw new Error('Unsupported operator');
        }, this.max);
    }
    async get() {
        const refs = [...this.db.rows].filter(([key, row]) =>
            key.slice(0, key.lastIndexOf('/')) === this.path && this.match(row)
        ).slice(0, this.max).map(([path]) => this.db.doc(path));
        const docs = await this.db.getAll(...refs);
        return { docs, size: docs.length, empty: !docs.length };
    }
}
