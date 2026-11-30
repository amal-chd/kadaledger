import { currencyDecimals, minorToDecimalString, parseDecimalToMinor } from '../accounting/money';
import { GstInputError, parseGstRate, parseHsn, parseUnit } from '../gst/gst';

/**
 * Inventory items and stock movements.
 *
 * Stock is kept as an integer count of thousandths (`stockMilli`): 1.5 kg is
 * 1500. It only changes through movements, which are append-only and written
 * in the same Firestore transaction as the new stock level, so the movement
 * history always adds up to the stock on hand.
 */

export class ItemInputError extends GstInputError {}

export const MOVEMENT_TYPES = ['OPENING', 'PURCHASE', 'SALE', 'SALE_RETURN', 'ADJUST_IN', 'ADJUST_OUT'] as const;
export type MovementType = (typeof MOVEMENT_TYPES)[number];
/** Types a user can post directly; SALE / SALE_RETURN come from invoices. */
export const MANUAL_MOVEMENT_TYPES: MovementType[] = ['PURCHASE', 'ADJUST_IN', 'ADJUST_OUT'];
export const isOutward = (t: MovementType) => t === 'SALE' || t === 'ADJUST_OUT';

export const MAX_QTY_MILLI = 1_000_000_000_000n; // one billion units

export function parseQtyMilli(raw: unknown, field = 'quantity', allowZero = false): bigint {
    let q: bigint;
    try {
        q = parseDecimalToMinor(typeof raw === 'number' ? raw : String(raw ?? ''), 3, 'reject');
    } catch {
        throw new ItemInputError('Quantity must be a number with at most 3 decimals', field);
    }
    if (q < 0n || (!allowZero && q === 0n) || q > MAX_QTY_MILLI) {
        throw new ItemInputError(allowZero ? 'Quantity cannot be negative' : 'Quantity must be greater than zero', field);
    }
    return q;
}

function parsePrice(raw: unknown, currency: string, field: string): bigint | null {
    if (raw === null || raw === undefined || raw === '') return null;
    let m: bigint;
    try {
        m = parseDecimalToMinor(typeof raw === 'number' ? raw : String(raw), currencyDecimals(currency), 'reject');
    } catch {
        throw new ItemInputError('Enter a price like 120 or 120.50 (no commas)', field);
    }
    if (m < 0n) throw new ItemInputError('Price cannot be negative', field);
    return m;
}

export const qtyNumber = (milli: bigint) => Number(minorToDecimalString(milli, 3));

/** Validates item fields. `partial` for PATCH: only provided fields are returned. */
export function validateItemInput(body: unknown, currency: string, partial = false) {
    const b = (body ?? {}) as Record<string, unknown>;
    const out: Record<string, unknown> = {};
    const decimals = currencyDecimals(currency);
    const has = (k: string) => b[k] !== undefined;

    if (!partial || has('name')) {
        const name = String(b.name ?? '').replace(/\s+/g, ' ').trim();
        if (!name || name.length > 120) throw new ItemInputError('Item name is required (up to 120 characters)', 'name');
        out.name = name;
        out.nameLower = name.toLowerCase();
    }
    if (!partial || has('sku')) {
        const sku = String(b.sku ?? '').trim();
        if (sku.length > 40) throw new ItemInputError('SKU / barcode must be at most 40 characters', 'sku');
        out.sku = sku || null;
    }
    if (!partial || has('hsn')) out.hsn = parseHsn(b.hsn);
    if (!partial || has('unit')) out.unit = parseUnit(b.unit);
    if (!partial || has('gstRate')) out.gstRateBp = parseGstRate(b.gstRate ?? 0);
    if (!partial || has('taxInclusive')) out.taxInclusive = b.taxInclusive === true;
    if (!partial || has('trackStock')) out.trackStock = b.trackStock !== false; // services: false
    for (const [key, field] of [['salePrice', 'salePrice'], ['purchasePrice', 'purchasePrice']] as const) {
        if (!partial || has(key)) {
            const m = parsePrice(b[key], currency, field);
            out[`${key}Minor`] = m === null ? null : m.toString();
            out[key] = m === null ? null : Number(minorToDecimalString(m, decimals));
        }
    }
    if (!partial || has('lowStockAlert')) {
        const v = b.lowStockAlert;
        out.lowStockMilli = v === null || v === undefined || v === '' ? null : Number(parseQtyMilli(v, 'lowStockAlert', true));
    }
    if (partial && has('archived')) out.archived = b.archived === true;
    return out;
}

/** Public shape of an item (adds `stock` in units and a low-stock flag). */
export function presentItem(d: Record<string, any>): Record<string, any> {
    const stockMilli = BigInt(d.stockMilli ?? 0);
    return {
        ...d,
        gstRate: (d.gstRateBp ?? 0) / 100,
        stock: qtyNumber(stockMilli),
        lowStockAlert: d.lowStockMilli == null ? null : qtyNumber(BigInt(d.lowStockMilli)),
        lowStock: d.trackStock !== false && d.lowStockMilli != null && stockMilli <= BigInt(d.lowStockMilli),
    };
}
