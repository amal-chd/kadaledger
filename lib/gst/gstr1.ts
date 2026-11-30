import { minorToDecimalString, parseDecimalToMinor } from '../accounting/money';

/**
 * GSTR-1 working summary for one month, built from issued GST invoices.
 * Amounts are summed in paise (bigint) and returned as exact decimal strings.
 *
 * Sections follow the GSTR-1 tables a small business fills:
 *   B2B  (4A)  invoices to registered buyers, per invoice and rate
 *   B2CL (5)   inter-state invoices to unregistered buyers above ₹1,00,000
 *   B2CS (7)   all other B2C supplies, by place of supply and rate
 *   HSN  (12)  by HSN, unit and rate — split into B2B and B2C tabs
 *   DOCS (13)  invoice number range, count, cancelled
 *
 * This is a preparation aid: the figures must be reviewed and filed on the
 * GST portal (or by your accountant). Credit/debit notes are not covered yet.
 */

export const B2CL_THRESHOLD_PAISE = 100_000_00n; // ₹1,00,000 (from Aug 2024)

type Paise = bigint;
const p = (n: unknown): Paise => parseDecimalToMinor(Number(n ?? 0), 2, 'half-even');
const s = (m: Paise) => minorToDecimalString(m, 2);

interface Tax { taxable: Paise; igst: Paise; cgst: Paise; sgst: Paise }
const zero = (): Tax => ({ taxable: 0n, igst: 0n, cgst: 0n, sgst: 0n });
const add = (a: Tax, l: any) => {
    a.taxable += p(l.subtotal); a.igst += p(l.igst); a.cgst += p(l.cgst); a.sgst += p(l.sgst);
};
const out = (t: Tax) => ({ taxable: s(t.taxable), igst: s(t.igst), cgst: s(t.cgst), sgst: s(t.sgst) });

export function buildGstr1(invoices: any[], month: string) {
    const issued = invoices.filter((i) => i.taxMode === 'GST' && String(i.issueDate).startsWith(month));
    const active = issued.filter((i) => i.status !== 'CANCELLED');

    const b2b: any[] = [], b2cl: any[] = [];
    const b2cs = new Map<string, Tax & { pos: string; rate: number }>();
    const hsn = { B2B: new Map<string, any>(), B2C: new Map<string, any>() };
    const total = zero();
    let invoiceValue = 0n;

    for (const inv of active) {
        const g = inv.gst || {};
        const value = BigInt(inv.totalAmountMinor ?? 0);
        invoiceValue += value;
        const byRate = new Map<number, Tax>();
        for (const l of inv.lines || []) {
            const rate = Number(l.taxRatePercentage || 0);
            if (!byRate.has(rate)) byRate.set(rate, zero());
            add(byRate.get(rate)!, l);
            add(total, l);
            const tab = g.buyerGstin ? 'B2B' : 'B2C';
            const key = `${l.hsn || 'NA'}|${l.unit || 'OTH'}|${rate}`;
            const h = hsn[tab].get(key) ?? { hsn: l.hsn || '', description: l.description, unit: l.unit || 'OTH', rate, qtyMilli: 0n, value: 0n, ...zero() };
            h.qtyMilli += BigInt(l.qtyMilli ?? Math.round(Number(l.quantity || 0) * 1000));
            h.value += p(l.lineTotal);
            add(h, l);
            hsn[tab].set(key, h);
        }
        const rates = [...byRate].map(([rate, t]) => ({ rate, ...out(t) }));
        const base = { invoiceNumber: inv.invoiceNumber, invoiceDate: inv.issueDate, invoiceValue: s(value), placeOfSupply: g.placeOfSupply, rates };
        if (g.buyerGstin) {
            b2b.push({ buyerGstin: g.buyerGstin, buyerName: inv.buyer?.name ?? inv.customerName ?? '', reverseCharge: 'N', ...base });
        } else if (g.interState && value > B2CL_THRESHOLD_PAISE) {
            b2cl.push(base);
        } else {
            for (const [rate, t] of byRate) {
                const key = `${g.placeOfSupply}|${rate}`;
                const row = b2cs.get(key) ?? { pos: g.placeOfSupply, rate, ...zero() };
                row.taxable += t.taxable; row.igst += t.igst; row.cgst += t.cgst; row.sgst += t.sgst;
                b2cs.set(key, row);
            }
        }
    }

    const numbers = issued.map((i) => String(i.invoiceNumber)).sort();
    const hsnRows = (m: Map<string, any>) => [...m.values()].map((h) => ({
        hsn: h.hsn, description: h.description, unit: h.unit, rate: h.rate,
        quantity: minorToDecimalString(h.qtyMilli, 3), totalValue: s(h.value), ...out(h),
    }));
    return {
        month,
        counts: { issued: issued.length, cancelled: issued.length - active.length, b2b: b2b.length, b2cl: b2cl.length },
        totals: { invoiceValue: s(invoiceValue), ...out(total) },
        b2b,
        b2cl,
        b2cs: [...b2cs.values()].map((r) => ({ placeOfSupply: r.pos, rate: r.rate, type: 'OE', ...out(r) })),
        hsnB2B: hsnRows(hsn.B2B),
        hsnB2C: hsnRows(hsn.B2C),
        documents: numbers.length
            ? [{ nature: 'Invoices for outward supply', from: numbers[0], to: numbers[numbers.length - 1], total: issued.length, cancelled: issued.length - active.length }]
            : [],
        notes: [
            'Preparation aid only — review before filing on the GST portal.',
            'Credit and debit notes (CDNR/CDNUR), exports, nil-rated and advances are not included.',
        ],
    };
}

/** CSV for one section; values are quoted and formula-injection safe. */
export function gstr1Csv(summary: ReturnType<typeof buildGstr1>, section: 'b2b' | 'b2cl' | 'b2cs' | 'hsn'): string {
    const cell = (v: unknown) => {
        let t = String(v ?? '');
        if (/^[=+\-@\t\r]/.test(t)) t = `'${t}`;
        return `"${t.replace(/"/g, '""')}"`;
    };
    const rows: unknown[][] = [];
    if (section === 'b2b') {
        rows.push(['GSTIN of recipient', 'Receiver name', 'Invoice number', 'Invoice date', 'Invoice value', 'Place of supply', 'Reverse charge', 'Rate', 'Taxable value', 'IGST', 'CGST', 'SGST']);
        for (const i of summary.b2b) for (const r of i.rates) rows.push([i.buyerGstin, i.buyerName, i.invoiceNumber, i.invoiceDate, i.invoiceValue, i.placeOfSupply, i.reverseCharge, r.rate, r.taxable, r.igst, r.cgst, r.sgst]);
    } else if (section === 'b2cl') {
        rows.push(['Invoice number', 'Invoice date', 'Invoice value', 'Place of supply', 'Rate', 'Taxable value', 'IGST']);
        for (const i of summary.b2cl) for (const r of i.rates) rows.push([i.invoiceNumber, i.invoiceDate, i.invoiceValue, i.placeOfSupply, r.rate, r.taxable, r.igst]);
    } else if (section === 'b2cs') {
        rows.push(['Type', 'Place of supply', 'Rate', 'Taxable value', 'IGST', 'CGST', 'SGST']);
        for (const r of summary.b2cs) rows.push([r.type, r.placeOfSupply, r.rate, r.taxable, r.igst, r.cgst, r.sgst]);
    } else {
        rows.push(['Tab', 'HSN', 'Description', 'UQC', 'Total quantity', 'Rate', 'Total value', 'Taxable value', 'IGST', 'CGST', 'SGST']);
        for (const [tab, list] of [['B2B', summary.hsnB2B], ['B2C', summary.hsnB2C]] as const) {
            for (const h of list) rows.push([tab, h.hsn, h.description, h.unit, h.quantity, h.rate, h.totalValue, h.taxable, h.igst, h.cgst, h.sgst]);
        }
    }
    return rows.map((r) => r.map(cell).join(',')).join('\r\n') + '\r\n';
}
