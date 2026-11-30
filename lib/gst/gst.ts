/**
 * Indian GST rules used by invoicing — pure functions, integer money only.
 *
 * - GSTIN: 15 characters, format + mod-36 check digit (as published by GSTN).
 * - Place of supply decides the split: same state as the seller → CGST + SGST
 *   (half the rate each); different state → IGST (full rate).
 * - Every tax amount is rounded half-up to the paisa per line and per
 *   component, so CGST and SGST are always equal on each line and the printed
 *   lines add up to the printed totals.
 */

export class GstInputError extends Error {
    constructor(message: string, public field?: string) {
        super(message);
    }
}

/** GST state / UT codes (first two digits of a GSTIN and the place-of-supply code). */
export const GST_STATES: Record<string, string> = {
    '01': 'Jammu and Kashmir', '02': 'Himachal Pradesh', '03': 'Punjab', '04': 'Chandigarh',
    '05': 'Uttarakhand', '06': 'Haryana', '07': 'Delhi', '08': 'Rajasthan', '09': 'Uttar Pradesh',
    '10': 'Bihar', '11': 'Sikkim', '12': 'Arunachal Pradesh', '13': 'Nagaland', '14': 'Manipur',
    '15': 'Mizoram', '16': 'Tripura', '17': 'Meghalaya', '18': 'Assam', '19': 'West Bengal',
    '20': 'Jharkhand', '21': 'Odisha', '22': 'Chhattisgarh', '23': 'Madhya Pradesh', '24': 'Gujarat',
    '26': 'Dadra and Nagar Haveli and Daman and Diu', '27': 'Maharashtra', '29': 'Karnataka',
    '30': 'Goa', '31': 'Lakshadweep', '32': 'Kerala', '33': 'Tamil Nadu', '34': 'Puducherry',
    '35': 'Andaman and Nicobar Islands', '36': 'Telangana', '37': 'Andhra Pradesh', '38': 'Ladakh',
    '97': 'Other Territory',
};

/**
 * GST rates accepted on a line, in percent. Includes the 2025 slabs (5, 18, 40)
 * and the older/special rates (0.1, 0.25, 1, 1.5, 3, 6, 7.5, 12, 28) so that
 * goods still taxed at them, and corrections of older invoices, can be issued.
 */
export const GST_RATES = [0, 0.1, 0.25, 1, 1.5, 3, 5, 6, 7.5, 12, 18, 28, 40] as const;

/** Unit quantity codes (UQC) used in GST returns. */
export const GST_UNITS: Record<string, string> = {
    NOS: 'Numbers', PCS: 'Pieces', KGS: 'Kilograms', GMS: 'Grams', LTR: 'Litres', MLT: 'Millilitres',
    MTR: 'Metres', SQM: 'Square metres', BOX: 'Box', PAC: 'Packs', DOZ: 'Dozens', BAG: 'Bags',
    BTL: 'Bottles', CTN: 'Cartons', SET: 'Sets', PRS: 'Pairs', TON: 'Tonnes', UNT: 'Units', OTH: 'Others',
};

const GSTIN_RE = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const CODE_POINTS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';

/** The GSTN check character for the first 14 characters. */
export function gstinCheckChar(first14: string): string {
    let sum = 0;
    for (let i = 0; i < 14; i++) {
        const v = CODE_POINTS.indexOf(first14[i]);
        if (v < 0) throw new GstInputError('GSTIN contains an invalid character', 'gstin');
        const product = v * (i % 2 === 0 ? 1 : 2);
        sum += Math.floor(product / 36) + (product % 36);
    }
    return CODE_POINTS[(36 - (sum % 36)) % 36];
}

/** Validates a GSTIN; returns it upper-cased with its state code, or null for empty input. */
export function parseGstin(raw: unknown): { gstin: string; stateCode: string } | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const g = String(raw).replace(/\s+/g, '').toUpperCase();
    if (!GSTIN_RE.test(g)) throw new GstInputError('GSTIN must be 15 characters like 32ABCDE1234F1Z5', 'gstin');
    const stateCode = g.slice(0, 2);
    if (!GST_STATES[stateCode]) throw new GstInputError(`GSTIN state code ${stateCode} is not a valid state`, 'gstin');
    if (gstinCheckChar(g.slice(0, 14)) !== g[14]) {
        throw new GstInputError('GSTIN check digit does not match — please re-check the number', 'gstin');
    }
    return { gstin: g, stateCode };
}

export function parseStateCode(raw: unknown, field = 'placeOfSupply'): string {
    const s = String(raw ?? '').trim().padStart(2, '0');
    if (!GST_STATES[s]) throw new GstInputError('Choose a valid state', field);
    return s;
}

/** HSN (goods) or SAC (services): 4, 6 or 8 digits, or empty. */
export function parseHsn(raw: unknown): string | null {
    if (raw === null || raw === undefined || raw === '') return null;
    const s = String(raw).replace(/\s+/g, '');
    if (!/^(\d{4}|\d{6}|\d{8})$/.test(s)) throw new GstInputError('HSN/SAC code must be 4, 6 or 8 digits', 'hsn');
    return s;
}

/** GST rate in percent → basis points (18 → 1800). Only published rates are accepted. */
export function parseGstRate(raw: unknown): number {
    const n = typeof raw === 'number' ? raw : Number(String(raw ?? '0').trim());
    if (!Number.isFinite(n) || !(GST_RATES as readonly number[]).includes(n)) {
        throw new GstInputError(`GST rate must be one of ${GST_RATES.join(', ')}%`, 'gstRate');
    }
    return Math.round(n * 100);
}

export function parseUnit(raw: unknown): string {
    const u = String(raw ?? 'NOS').trim().toUpperCase() || 'NOS';
    if (!GST_UNITS[u]) throw new GstInputError(`Unit must be one of ${Object.keys(GST_UNITS).join(', ')}`, 'unit');
    return u;
}

/** Half-up division for non-negative bigint. */
function divHalfUp(n: bigint, d: bigint): bigint {
    return (n * 2n + d) / (2n * d);
}

export interface GstLineInput {
    /** Quantity in thousandths (1.5 → 1500). */
    qtyMilli: bigint;
    /** Price per unit in minor units; tax-inclusive when `taxInclusive`. */
    unitPriceMinor: bigint;
    /** Discount for the whole line in minor units (same basis as the price). */
    discountMinor: bigint;
    /** GST rate in basis points (1800 = 18%). */
    rateBp: number;
}

export interface GstLineResult {
    grossMinor: bigint;    // qty × price (rounded to the paisa)
    discountMinor: bigint; // clamped to gross
    taxableMinor: bigint;  // value the tax is charged on
    cgstMinor: bigint;
    sgstMinor: bigint;
    igstMinor: bigint;
    taxMinor: bigint;
    totalMinor: bigint;
}

export interface GstTotals {
    lines: GstLineResult[];
    interState: boolean;
    taxableMinor: bigint;
    discountMinor: bigint;
    cgstMinor: bigint;
    sgstMinor: bigint;
    igstMinor: bigint;
    taxMinor: bigint;
    /** Adjustment to reach a whole rupee when `roundOff` (between −0.50 and +0.50). */
    roundOffMinor: bigint;
    totalMinor: bigint;
}

/**
 * Computes a GST invoice. `decimals` is the currency's minor-unit exponent
 * (2 for INR). With `taxInclusive`, prices already contain GST and the
 * taxable value is backed out of them (MRP-style retail billing).
 */
export function computeGst(args: {
    lines: GstLineInput[];
    sellerState: string;
    placeOfSupply: string;
    taxInclusive?: boolean;
    roundOff?: boolean;
    decimals?: number;
}): GstTotals {
    const interState = args.sellerState !== args.placeOfSupply;
    const decimals = args.decimals ?? 2;
    const t = { taxable: 0n, discount: 0n, cgst: 0n, sgst: 0n, igst: 0n };

    const lines = args.lines.map((l): GstLineResult => {
        if (l.qtyMilli <= 0n) throw new GstInputError('Quantity must be greater than zero', 'quantity');
        if (l.unitPriceMinor < 0n || l.discountMinor < 0n) throw new GstInputError('Amounts cannot be negative');
        const rate = BigInt(l.rateBp);
        const gross = divHalfUp(l.unitPriceMinor * l.qtyMilli, 1000n);
        const discount = l.discountMinor < gross ? l.discountMinor : gross;
        const afterDiscount = gross - discount;
        // Inclusive prices: taxable = amount × 100 / (100 + rate).
        const taxable = args.taxInclusive ? divHalfUp(afterDiscount * 10000n, 10000n + rate) : afterDiscount;
        let cgst = 0n, sgst = 0n, igst = 0n;
        if (interState) {
            igst = divHalfUp(taxable * rate, 10000n);
        } else {
            cgst = divHalfUp(taxable * rate, 20000n);
            sgst = cgst;
        }
        const tax = cgst + sgst + igst;
        let taxableFinal = taxable;
        // For inclusive prices the customer pays exactly the printed amount:
        // absorb any rounding paisa into the taxable value.
        if (args.taxInclusive) taxableFinal = afterDiscount - tax;
        t.taxable += taxableFinal; t.discount += discount; t.cgst += cgst; t.sgst += sgst; t.igst += igst;
        return { grossMinor: gross, discountMinor: discount, taxableMinor: taxableFinal, cgstMinor: cgst, sgstMinor: sgst, igstMinor: igst, taxMinor: tax, totalMinor: taxableFinal + tax };
    });

    const tax = t.cgst + t.sgst + t.igst;
    const exact = t.taxable + tax;
    let roundOff = 0n;
    if (args.roundOff && decimals > 0) {
        const unit = 10n ** BigInt(decimals);
        roundOff = divHalfUp(exact, unit) * unit - exact;
    }
    return {
        lines, interState,
        taxableMinor: t.taxable, discountMinor: t.discount,
        cgstMinor: t.cgst, sgstMinor: t.sgst, igstMinor: t.igst, taxMinor: tax,
        roundOffMinor: roundOff, totalMinor: exact + roundOff,
    };
}

/** Indian financial year label for a YYYY-MM-DD date: 2026-11-22 → "26-27"; 2027-03-31 → "26-27". */
export function financialYear(ymd: string): string {
    const [y, m] = ymd.split('-').map(Number);
    const start = m >= 4 ? y : y - 1;
    return `${String(start % 100).padStart(2, '0')}-${String((start + 1) % 100).padStart(2, '0')}`;
}

/**
 * Invoice number: consecutive within a financial year, ≤ 16 characters,
 * letters/digits plus "/" and "-" only (CGST Rule 46(b)).
 */
export function formatInvoiceNumber(prefix: string, fy: string, seq: number): string {
    const p = (prefix || 'INV').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) || 'INV';
    const n = `${p}/${fy}/${String(seq).padStart(4, '0')}`;
    if (n.length > 16) throw new GstInputError('Invoice number would exceed 16 characters; use a shorter prefix');
    return n;
}

/** Amount in words for Indian invoices (lakh/crore grouping), e.g. "Rupees One Thousand Two Hundred and Fifty Paise Fifty Only". */
export function amountInWordsINR(minor: bigint): string {
    const ones = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve',
        'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
    const tens = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
    const two = (n: number) => (n < 20 ? ones[n] : `${tens[Math.floor(n / 10)]}${n % 10 ? ' ' + ones[n % 10] : ''}`);
    const three = (n: number) => {
        const h = Math.floor(n / 100), r = n % 100;
        return [h ? `${ones[h]} Hundred` : '', r ? (h ? 'and ' : '') + two(r) : ''].filter(Boolean).join(' ');
    };
    const words = (n: bigint): string => {
        if (n === 0n) return 'Zero';
        const parts: string[] = [];
        const crore = n / 10000000n; n %= 10000000n;
        const lakh = Number(n / 100000n); n %= 100000n;
        const thousand = Number(n / 1000n); const rest = Number(n % 1000n);
        if (crore) parts.push(`${words(crore)} Crore`);
        if (lakh) parts.push(`${two(lakh)} Lakh`);
        if (thousand) parts.push(`${two(thousand)} Thousand`);
        if (rest) parts.push(three(rest));
        return parts.join(' ');
    };
    const neg = minor < 0n;
    const abs = neg ? -minor : minor;
    const rupees = abs / 100n, paise = Number(abs % 100n);
    return `${neg ? 'Minus ' : ''}Rupees ${words(rupees)}${paise ? ` and Paise ${two(paise)}` : ''} Only`;
}

/**
 * Optional tax identity on a business, customer or supplier:
 * GSTIN (validated), state (derived from the GSTIN when given) and address.
 * Only fields present in `body` are returned, so it works for PATCH.
 */
export function parseTaxIdentity(body: Record<string, unknown>): Record<string, string | null> {
    const out: Record<string, string | null> = {};
    if (body.gstin !== undefined) {
        const g = parseGstin(body.gstin);
        out.gstin = g?.gstin ?? null;
        if (g) out.stateCode = g.stateCode;
    }
    if (body.stateCode !== undefined && out.gstin === undefined) {
        out.stateCode = body.stateCode === null || body.stateCode === '' ? null : parseStateCode(body.stateCode, 'stateCode');
    } else if (body.stateCode !== undefined && out.gstin && body.stateCode && parseStateCode(body.stateCode, 'stateCode') !== out.stateCode) {
        throw new GstInputError('State does not match the GSTIN', 'stateCode');
    }
    if (body.address !== undefined) {
        const a = String(body.address ?? '').replace(/[ \t]+/g, ' ').trim();
        if (a.length > 300) throw new GstInputError('Address must be at most 300 characters', 'address');
        out.address = a || null;
    }
    return out;
}
