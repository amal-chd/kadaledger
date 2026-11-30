import { Money, currencyDecimals, minorToDecimalString, parseDecimalToMinor } from '../accounting/money';
import { SYSTEM_ACCOUNT_CODES } from '../accounting/chart-of-accounts';
import { calculateInvoice } from '../accounting/invoicing-engine';
import { GST_STATES, GstInputError, amountInWordsINR, computeGst, parseGstRate, parseGstin, parseHsn, parseStateCode, parseUnit } from '../gst/gst';

/**
 * Turns an invoice request into the document to store and its journal lines.
 * Pure: no Firestore. Two modes:
 *
 * - GST (currency INR and the business has a GSTIN): a "Tax Invoice" with
 *   HSN, CGST+SGST or IGST by place of supply, optional tax-inclusive prices
 *   and round-off. Journal credits the CGST/SGST/IGST payable accounts.
 * - Generic (everyone else, incl. non-Indian businesses): one tax rate per
 *   line ("Tax"), unchanged from before. Journal credits Sales Tax Payable.
 */

export class InvoiceInputError extends GstInputError {}

export interface ItemRef {
    id: string;
    name: string;
    hsn?: string | null;
    unit?: string | null;
    gstRateBp?: number;
    salePriceMinor?: string | null;
    taxInclusive?: boolean;
    trackStock?: boolean;
    archived?: boolean;
}

export interface BuildArgs {
    body: Record<string, any>;
    vendor: Record<string, any>;
    customer: Record<string, any>;
    items: Map<string, ItemRef>;
    currency: string;
}

export interface StoredLine {
    id: string;
    itemId: string | null;
    description: string;
    hsn: string | null;
    unit: string | null;
    quantity: number;
    qtyMilli: number;
    unitPrice: number;
    discount: number;
    taxRatePercentage: number;
    subtotal: number;  // taxable value
    taxAmount: number;
    cgst: number;
    sgst: number;
    igst: number;
    lineTotal: number;
}

export interface BuiltInvoice {
    mode: 'GST' | 'GENERIC';
    documentType: 'TAX_INVOICE' | 'INVOICE';
    lines: StoredLine[];
    totals: {
        subtotalMinor: bigint; discountMinor: bigint; taxableMinor: bigint; taxMinor: bigint;
        cgstMinor: bigint; sgstMinor: bigint; igstMinor: bigint; roundOffMinor: bigint; totalMinor: bigint;
    };
    gst: Record<string, unknown> | null;
    seller: Record<string, unknown>;
    buyer: Record<string, unknown>;
    amountInWords: string | null;
    /** Journal lines besides AR: [account, credit-or-debit minor]. */
    journal: { accountCode: string; debit: bigint; credit: bigint }[];
    /** Lines that move stock (itemId with trackStock). */
    stockLines: { itemId: string; qtyMilli: bigint; lineIndex: number }[];
}

function money(raw: unknown, currency: string, where: string): bigint {
    try {
        return Money.parse(raw as any ?? 0, currency).amount;
    } catch (e: any) {
        throw new InvoiceInputError(`${where}: ${e.message}`);
    }
}

export function buildInvoice({ body, vendor, customer, items, currency }: BuildArgs): BuiltInvoice {
    const decimals = currencyDecimals(currency);
    const major = (m: bigint) => Number(minorToDecimalString(m, decimals));
    const gstMode = currency === 'INR' && !!vendor.gstin;
    const rawLines: any[] = body.lines;

    // Normalise lines, filling gaps from the linked item.
    const parsed = rawLines.map((l, i) => {
        const where = `Line ${i + 1}`;
        if (!l || typeof l !== 'object') throw new InvoiceInputError(`${where} is invalid`);
        const item = l.itemId ? items.get(String(l.itemId)) : undefined;
        if (l.itemId && !item) throw new InvoiceInputError(`${where}: item not found`, 'itemId');
        if (item?.archived) throw new InvoiceInputError(`${where}: "${item.name}" is archived`, 'itemId');
        let qtyMilli: bigint;
        try {
            qtyMilli = parseDecimalToMinor(l.quantity ?? 1, 3, 'reject');
        } catch {
            throw new InvoiceInputError(`${where}: quantity must be a number with at most 3 decimals`, 'quantity');
        }
        if (qtyMilli <= 0n || qtyMilli > 1_000_000_000n) throw new InvoiceInputError(`${where}: quantity must be greater than zero`, 'quantity');
        const unitPrice = l.unitPrice !== undefined && l.unitPrice !== ''
            ? money(l.unitPrice, currency, where)
            : item?.salePriceMinor ? BigInt(item.salePriceMinor) : money(0, currency, where);
        const discount = money(l.discount ?? 0, currency, where);
        if (unitPrice < 0n || discount < 0n) throw new InvoiceInputError(`${where}: amounts cannot be negative`);
        const rateRaw = l.gstRate ?? l.taxRatePercentage ?? (item ? (item.gstRateBp ?? 0) / 100 : 0);
        let rateBp: number;
        if (gstMode) {
            try { rateBp = parseGstRate(rateRaw); } catch (e: any) { throw new InvoiceInputError(`${where}: ${e.message}`, 'gstRate'); }
        } else {
            let bp: bigint;
            try { bp = parseDecimalToMinor(rateRaw, 2, 'reject'); } catch { throw new InvoiceInputError(`${where}: tax rate must be a percentage with at most 2 decimals`); }
            if (bp < 0n || bp > 10000n) throw new InvoiceInputError(`${where}: tax rate must be between 0 and 100`);
            rateBp = Number(bp);
        }
        let hsn: string | null, unit: string | null;
        try {
            hsn = parseHsn(l.hsn ?? item?.hsn ?? null);
            unit = l.unit || item?.unit ? parseUnit(l.unit ?? item?.unit) : null;
        } catch (e: any) {
            throw new InvoiceInputError(`${where}: ${e.message}`, e.field);
        }
        return {
            itemId: item?.id ?? null,
            trackStock: item ? item.trackStock !== false : false,
            description: String(l.description || item?.name || 'Item').slice(0, 300),
            hsn, unit, qtyMilli, unitPrice, discount, rateBp,
        };
    });

    const stockLines = parsed.flatMap((p, i) => (p.itemId && p.trackStock ? [{ itemId: p.itemId, qtyMilli: p.qtyMilli, lineIndex: i }] : []));
    const seller = {
        name: vendor.businessName ?? null,
        phone: vendor.phoneNumber ?? null,
        address: vendor.address ?? null,
        gstin: gstMode ? vendor.gstin : null,
        stateCode: vendor.stateCode ?? (vendor.gstin ? String(vendor.gstin).slice(0, 2) : null),
    };

    if (!gstMode) {
        const calc = calculateInvoice({
            businessId: 'x', customerId: 'x', invoiceNumber: 'x', issueDate: '', dueDate: '', currency,
            lines: parsed.map((p) => ({
                description: p.description, quantity: Number(p.qtyMilli) / 1000, unitPrice: p.unitPrice,
                discount: p.discount, taxRatePercentage: p.rateBp / 100,
            })),
        });
        const taxable = calc.subtotalAmount - calc.discountAmount;
        return {
            mode: 'GENERIC', documentType: 'INVOICE',
            lines: calc.lines.map((l, i) => ({
                id: `line_${i}`, itemId: parsed[i].itemId, description: l.description, hsn: parsed[i].hsn, unit: parsed[i].unit,
                quantity: l.quantity, qtyMilli: Number(parsed[i].qtyMilli), unitPrice: major(l.unitPrice), discount: major(l.discount),
                taxRatePercentage: l.taxRatePercentage, subtotal: major(l.subtotal), taxAmount: major(l.taxAmount),
                cgst: 0, sgst: 0, igst: 0, lineTotal: major(l.lineTotal),
            })),
            totals: {
                subtotalMinor: calc.subtotalAmount, discountMinor: calc.discountAmount, taxableMinor: taxable, taxMinor: calc.taxAmount,
                cgstMinor: 0n, sgstMinor: 0n, igstMinor: 0n, roundOffMinor: 0n, totalMinor: calc.totalAmount,
            },
            gst: null,
            seller,
            buyer: { name: customer.name ?? null, phone: customer.phoneNumber ?? null, address: customer.address ?? null, gstin: null },
            amountInWords: currency === 'INR' ? amountInWordsINR(calc.totalAmount) : null,
            journal: [
                { accountCode: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0n, credit: taxable },
                ...(calc.taxAmount > 0n ? [{ accountCode: SYSTEM_ACCOUNT_CODES.SALES_TAX_PAYABLE, debit: 0n, credit: calc.taxAmount }] : []),
            ],
            stockLines,
        };
    }

    // ---------------------------------------------------------------- GST mode
    const sellerState = String(vendor.stateCode || String(vendor.gstin).slice(0, 2));
    let buyerGstin: string | null = null, placeOfSupply: string;
    try {
        const g = parseGstin(body.buyerGstin ?? customer.gstin ?? null);
        buyerGstin = g?.gstin ?? null;
        placeOfSupply = body.placeOfSupply
            ? parseStateCode(body.placeOfSupply)
            : g?.stateCode ?? (customer.stateCode ? parseStateCode(customer.stateCode) : sellerState);
    } catch (e: any) {
        throw new InvoiceInputError(e.message, e.field === 'gstin' ? 'buyerGstin' : e.field);
    }
    const taxInclusive = body.taxInclusive === true;
    const roundOff = body.roundOff ?? vendor.invoiceRoundOff ?? true;
    const r = computeGst({
        lines: parsed.map((p) => ({ qtyMilli: p.qtyMilli, unitPriceMinor: p.unitPrice, discountMinor: p.discount, rateBp: p.rateBp })),
        sellerState, placeOfSupply, taxInclusive, roundOff: roundOff === true, decimals,
    });
    const subtotal = r.lines.reduce((s, l) => s + l.grossMinor, 0n);
    const journal: BuiltInvoice['journal'] = [
        { accountCode: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0n, credit: r.taxableMinor + (r.roundOffMinor > 0n ? r.roundOffMinor : 0n) },
    ];
    if (r.cgstMinor > 0n) journal.push({ accountCode: SYSTEM_ACCOUNT_CODES.GST_CGST_PAYABLE, debit: 0n, credit: r.cgstMinor });
    if (r.sgstMinor > 0n) journal.push({ accountCode: SYSTEM_ACCOUNT_CODES.GST_SGST_PAYABLE, debit: 0n, credit: r.sgstMinor });
    if (r.igstMinor > 0n) journal.push({ accountCode: SYSTEM_ACCOUNT_CODES.GST_IGST_PAYABLE, debit: 0n, credit: r.igstMinor });
    if (r.roundOffMinor < 0n) journal.push({ accountCode: SYSTEM_ACCOUNT_CODES.MISC_EXPENSE, debit: -r.roundOffMinor, credit: 0n });

    return {
        mode: 'GST',
        documentType: 'TAX_INVOICE',
        lines: r.lines.map((l, i) => ({
            id: `line_${i}`, itemId: parsed[i].itemId, description: parsed[i].description, hsn: parsed[i].hsn, unit: parsed[i].unit,
            quantity: Number(parsed[i].qtyMilli) / 1000, qtyMilli: Number(parsed[i].qtyMilli),
            unitPrice: major(parsed[i].unitPrice), discount: major(l.discountMinor), taxRatePercentage: parsed[i].rateBp / 100,
            subtotal: major(l.taxableMinor), taxAmount: major(l.taxMinor),
            cgst: major(l.cgstMinor), sgst: major(l.sgstMinor), igst: major(l.igstMinor), lineTotal: major(l.totalMinor),
        })),
        totals: {
            subtotalMinor: subtotal, discountMinor: r.discountMinor, taxableMinor: r.taxableMinor, taxMinor: r.taxMinor,
            cgstMinor: r.cgstMinor, sgstMinor: r.sgstMinor, igstMinor: r.igstMinor, roundOffMinor: r.roundOffMinor, totalMinor: r.totalMinor,
        },
        gst: {
            sellerGstin: vendor.gstin, sellerState, buyerGstin, placeOfSupply, placeOfSupplyName: GST_STATES[placeOfSupply],
            interState: r.interState, taxInclusive, reverseCharge: false,
            supplyType: buyerGstin ? 'B2B' : 'B2C',
        },
        seller,
        buyer: { name: customer.name ?? null, phone: customer.phoneNumber ?? null, address: customer.address ?? null, gstin: buyerGstin, stateCode: placeOfSupply },
        amountInWords: amountInWordsINR(r.totalMinor),
        journal,
        stockLines,
    };
}
