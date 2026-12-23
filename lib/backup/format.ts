import { normalizePhone } from '../phone';
/**
 * Kada Ledger backup format (v2) — pure helpers shared by the export and
 * restore routes, the dashboard and the tests. No Firestore imports here.
 *
 * A v2 backup is the vendor's whole Firestore subtree with document ids kept,
 * so it can be restored without losing or duplicating anything:
 *
 *   { format: 'kada-ledger-backup', version: 2, exportedAt, vendor,
 *     collections: { customers: [{ id, data, collections: { transactions: [...] } }], ... } }
 *
 * Values Firestore stores natively but JSON cannot carry are tagged:
 * timestamps → { "$date": ISO }, document references → { "$ref": path },
 * bytes → { "$bytes": base64 }, geopoints → { "$geo": [lat, lng] }.
 */

export const BACKUP_FORMAT = 'kada-ledger-backup';
export const BACKUP_VERSION = 2;

/** Vendor subcollections never exported: internal queues, throttles, secrets. */
export const EXCLUDED_COLLECTIONS = new Set(['ledger_outbox', 'rate_limits', 'otps', 'devices', 'sessions', 'bill_requests']);

/** Vendor fields never exported (credentials and one-time secrets). */
const SECRET_FIELD = /password|sessionVersion|passcode|pin(hash)?$|otp|secret|token|apikey|privatekey|^signInProviders$/i;

export interface BackupDoc {
    id: string;
    data: Record<string, unknown>;
    collections?: Record<string, BackupDoc[]>;
}

export interface BackupV2 {
    format: typeof BACKUP_FORMAT;
    version: typeof BACKUP_VERSION;
    exportedAt: string;
    vendor: { id: string; data: Record<string, unknown> };
    collections: Record<string, BackupDoc[]>;
    counts: Record<string, number>;
}

// ---------------------------------------------------------------- value codec

type Encoders = {
    isTimestamp(v: any): boolean;
    isRef(v: any): boolean;
    isBytes(v: any): boolean;
    isGeo(v: any): boolean;
};

const defaultEncoders: Encoders = {
    isTimestamp: (v) => typeof v?.toDate === 'function' && typeof v?.seconds === 'number',
    isRef: (v) => typeof v?.path === 'string' && typeof v?.firestore === 'object' && typeof v?.collection === 'function',
    isBytes: (v) => typeof Buffer !== 'undefined' && Buffer.isBuffer(v),
    isGeo: (v) => typeof v?.latitude === 'number' && typeof v?.longitude === 'number' && typeof v?.isEqual === 'function',
};

/** Firestore value → JSON-safe value (tagged). */
export function encodeValue(v: unknown, enc: Encoders = defaultEncoders): unknown {
    if (v === null || v === undefined) return v ?? null;
    if (v instanceof Date) return { $date: v.toISOString() };
    if (typeof v !== 'object') return v;
    if (enc.isTimestamp(v)) return { $date: (v as any).toDate().toISOString() };
    if (enc.isRef(v)) return { $ref: (v as any).path };
    if (enc.isBytes(v)) return { $bytes: (v as Buffer).toString('base64') };
    if (enc.isGeo(v)) return { $geo: [(v as any).latitude, (v as any).longitude] };
    if (Array.isArray(v)) return v.map((x) => encodeValue(x, enc));
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
        if (x !== undefined) out[k] = encodeValue(x, enc);
    }
    return out;
}

/**
 * Tagged JSON → JS value. Dates become `Date` (Firestore stores them as
 * timestamps). References/geopoints are handed to the optional factories;
 * without them they stay tagged.
 */
export function decodeValue(
    v: unknown,
    f: { ref?: (path: string) => unknown; geo?: (lat: number, lng: number) => unknown } = {}
): unknown {
    if (v === null || typeof v !== 'object') return v;
    if (Array.isArray(v)) return v.map((x) => decodeValue(x, f));
    const o = v as Record<string, unknown>;
    const keys = Object.keys(o);
    if (keys.length === 1) {
        if (typeof o.$date === 'string') {
            const d = new Date(o.$date);
            return Number.isNaN(d.getTime()) ? o.$date : d;
        }
        if (typeof o.$ref === 'string') return f.ref ? f.ref(o.$ref) : o;
        if (typeof o.$bytes === 'string') return Buffer.from(o.$bytes, 'base64');
        if (Array.isArray(o.$geo) && f.geo) return f.geo(Number(o.$geo[0]), Number(o.$geo[1]));
    }
    const out: Record<string, unknown> = {};
    for (const k of keys) out[k] = decodeValue(o[k], f);
    return out;
}

/** Vendor profile without credentials. */
export function sanitizeVendor(data: Record<string, unknown>): Record<string, unknown> {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(data)) {
        if (SECRET_FIELD.test(k)) continue;
        out[k] = v;
    }
    return out;
}

export function countDocs(collections: Record<string, BackupDoc[]>): Record<string, number> {
    const counts: Record<string, number> = {};
    const walk = (name: string, docs: BackupDoc[]) => {
        counts[name] = (counts[name] ?? 0) + docs.length;
        for (const d of docs) for (const [sub, sd] of Object.entries(d.collections ?? {})) walk(`${name}/${sub}`, sd);
    };
    for (const [name, docs] of Object.entries(collections)) walk(name, docs);
    return counts;
}

export function isBackupV2(x: unknown): x is BackupV2 {
    const b = x as BackupV2;
    return !!b && b.format === BACKUP_FORMAT && b.version === BACKUP_VERSION && !!b.collections && typeof b.collections === 'object';
}

// ---------------------------------------------------------------- CSV

export function csvCell(v: unknown): string {
    if (v === null || v === undefined) return '';
    let s = v instanceof Date ? v.toISOString() : String(v);
    // Neutralise spreadsheet formulas (CSV injection) without changing numbers like -250.
    if (/^(?:[\t\n\r]|\s*[=+@])/.test(s) || (/^\s*-/.test(s) && !/^-?\d+(\.\d+)?$/.test(s))) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(header: string[], rows: unknown[][]): string {
    // BOM so Excel opens UTF-8 (₹, Malayalam, Hindi names) correctly.
    return '﻿' + [header, ...rows].map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** RFC 4180 parser: quoted fields, escaped quotes, commas and newlines inside quotes, CRLF. */
export function parseCsv(text: string): string[][] {
    const s = text.replace(/^﻿/, '');
    const rows: string[][] = [];
    let row: string[] = [];
    let cell = '';
    let quoted = false;
    for (let i = 0; i < s.length; i++) {
        const ch = s[i];
        if (quoted) {
            if (ch === '"') {
                if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
            } else cell += ch;
        } else if (ch === '"') quoted = true;
        else if (ch === ',') { row.push(cell); cell = ''; }
        else if (ch === '\n' || ch === '\r') {
            if (ch === '\r' && s[i + 1] === '\n') i++;
            row.push(cell); cell = '';
            if (row.some((c) => c !== '')) rows.push(row);
            row = [];
        } else cell += ch;
    }
    row.push(cell);
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
}

const unFormula = (s: string) => (/^'[=+\-@\t\r]/.test(s) ? s.slice(1) : s);

export const TRANSACTION_CSV_HEADER = [
    'Date', 'CustomerName', 'CustomerPhone', 'Type', 'Amount', 'Description',
    'TransactionId', 'CustomerId', 'Source', 'InvoiceId', 'ReversalOf', 'ReversedBy', 'RecordedAt',
];

export const CUSTOMER_CSV_HEADER = [
    'CustomerId', 'Name', 'Phone', 'Balance', 'Status', 'CreditLimit', 'GSTIN', 'StateCode', 'CreatedAt', 'UpdatedAt',
];

const iso = (v: unknown) => {
    if (v instanceof Date) return v.toISOString();
    if (v && typeof v === 'object' && typeof (v as any).$date === 'string') return (v as any).$date;
    return v == null ? '' : String(v);
};

export function customersCsv(customers: { id: string; data: Record<string, any> }[]): string {
    const rows = customers
        .slice()
        .sort((a, b) => String(a.data.name ?? '').localeCompare(String(b.data.name ?? '')))
        .map(({ id, data: c }) => {
            const bal = Number(c.balance || 0);
            return [
                id, c.name ?? '', c.phoneNumber ?? '', bal,
                bal > 0 ? 'You will get' : bal < 0 ? 'You will give' : 'Settled',
                c.creditLimit ?? '', c.gstin ?? '', c.stateCode ?? '', iso(c.createdAt), iso(c.updatedAt),
            ];
        });
    return toCsv(CUSTOMER_CSV_HEADER, rows);
}

/**
 * Every Khata entry, newest first. The first six columns are the legacy
 * backup layout, so this file can also be restored.
 */
export function transactionsCsv(
    transactions: { id: string; data: Record<string, any> }[],
    customersById: Map<string, Record<string, any>>
): string {
    const time = (v: unknown) => new Date(iso(v) || 0).getTime() || 0;
    const rows = transactions
        .slice()
        .sort((a, b) => time(b.data.date) - time(a.data.date))
        .map(({ id, data: tx }) => {
            const c = tx.customerRemoved ? {} : customersById.get(tx.customerId) ?? tx.customer ?? {};
            return [
                iso(tx.date), tx.customerRemoved ? 'Removed customer' : c.name ?? tx.customer?.name ?? '', tx.customerRemoved ? '' : c.phoneNumber ?? tx.customer?.phoneNumber ?? '',
                tx.type ?? '', tx.amount ?? '', tx.description ?? '',
                id, tx.customerId ?? '', tx.source ?? 'KHATA', tx.invoiceId ?? '', tx.reversalOf ?? '', tx.reversedBy ?? '', iso(tx.recordedAt),
            ];
        });
    return toCsv(TRANSACTION_CSV_HEADER, rows);
}

// ---------------------------------------------------------------- legacy input

/** One Khata row from an old CSV backup, the new transactions CSV, or the old JSON import body. */
export interface LegacyRow {
    date: Date;
    customerName: string;
    customerPhone: string;
    type: 'CREDIT' | 'PAYMENT';
    amount: number;
    description: string;
    reversalOf?: string;
    reversedBy?: string;
    transactionId?: string;
    customerId?: string;
}

export class BackupInputError extends Error {}

function normType(t: string): 'CREDIT' | 'PAYMENT' | null {
    const u = t.trim().toUpperCase();
    if (u === 'CREDIT') return 'CREDIT';
    if (u === 'PAYMENT' || u === 'DEBIT') return 'PAYMENT';
    return null;
}

export function parseLegacyCsv(text: string): LegacyRow[] {
    const rows = parseCsv(text);
    if (!rows.length) throw new BackupInputError('The file is empty.');
    const header = rows[0].map((h) => h.trim().toLowerCase());
    const col = (name: string) => header.indexOf(name.toLowerCase());
    const need = ['Date', 'CustomerName', 'CustomerPhone', 'Type', 'Amount'];
    for (const n of need) if (col(n) < 0) throw new BackupInputError(`This is not a Kada Ledger CSV backup (missing the "${n}" column).`);
    const get = (r: string[], n: string) => (col(n) >= 0 ? unFormula((r[col(n)] ?? '').trim()) : '');

    const out: LegacyRow[] = [];
    for (let i = 1; i < rows.length; i++) {
        const r = rows[i];
        const line = i + 1;
        const type = normType(get(r, 'Type'));
        if (!type) throw new BackupInputError(`Line ${line}: unknown type "${get(r, 'Type')}".`);
        const rawAmount = get(r, 'Amount');
        if (!/^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(rawAmount)) throw new BackupInputError(`Line ${line}: invalid amount`);
        const amount = Number(rawAmount.replace(/,/g, ''));
        if (!Number.isFinite(amount) || amount <= 0) throw new BackupInputError(`Line ${line}: invalid amount "${get(r, 'Amount')}".`);
        const date = new Date(get(r, 'Date'));
        if (Number.isNaN(date.getTime())) throw new BackupInputError(`Line ${line}: invalid date "${get(r, 'Date')}".`);
        const name = get(r, 'CustomerName');
        const phone = get(r, 'CustomerPhone');
        if (!name && !phone) throw new BackupInputError(`Line ${line}: the customer has no name or phone.`);
        out.push({
            date, type, amount, customerName: name, customerPhone: phone,
            description: get(r, 'Description'),
            reversalOf: get(r, 'ReversalOf') || undefined,
            reversedBy: get(r, 'ReversedBy') || undefined,
            transactionId: get(r, 'TransactionId') || undefined,
            customerId: get(r, 'CustomerId') || undefined,
        });
    }
    return out;
}

/** The body older dashboards posted: `{ customers: [{id,name,phoneNumber}], transactions: [{customerId,...}] }`. */
export function legacyBodyToImport(body: { customers?: any[]; transactions?: any[] }): LegacyImport {
    const byId = new Map<string, any>();
    for (const c of body.customers ?? []) if (c?.id) byId.set(String(c.id), c);
    const rows: LegacyRow[] = [];
    for (const [i, tx] of (body.transactions ?? []).entries()) {
        const c = byId.get(String(tx?.customerId)) ?? {};
        const type = normType(String(tx?.type ?? ''));
        const amount = Number(tx?.amount);
        const date = new Date(tx?.date);
        if (!type || !Number.isFinite(amount) || amount <= 0 || Number.isNaN(date.getTime())) {
            throw new BackupInputError(`Transaction ${i + 1} is invalid.`);
        }
        rows.push({
            date, type, amount,
            customerName: String(c.name ?? ''), customerPhone: String(c.phoneNumber ?? ''),
            description: String(tx?.description ?? ''),
        });
    }
    const customers = [...(body.customers ?? [])]
        .map((c) => ({ name: String(c?.name ?? ''), phone: String(c?.phoneNumber ?? '') }))
        .filter((c) => c.name || c.phone);
    return { customers, rows };
}

/** Customers + entries from a legacy source; customers without entries are kept too. */
export interface LegacyImport {
    customers: { name: string; phone: string; id?: string }[];
    rows: LegacyRow[];
}

export function legacyCsvToImport(text: string): LegacyImport {
    const rows = parseLegacyCsv(text);
    return { customers: rows.map((r) => ({ name: r.customerName, phone: r.customerPhone, id: r.customerId })), rows };
}

export function phoneKey(p: unknown): string {
    return normalizePhone(p);
}
