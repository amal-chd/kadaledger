import {
    amountInWordsINR, computeGst, financialYear, formatInvoiceNumber, gstinCheckChar, parseGstRate, parseGstin, parseHsn,
} from '@/lib/gst/gst';

describe('GSTIN', () => {
    test('accepts a valid GSTIN and returns its state', () => {
        expect(parseGstin(' 27aapfu0939f1zv ')).toEqual({ gstin: '27AAPFU0939F1ZV', stateCode: '27' });
        const body = '32ABCDE1234F1Z';
        expect(parseGstin(body + gstinCheckChar(body))?.stateCode).toBe('32');
        expect(parseGstin('')).toBeNull();
    });
    test('rejects bad format, unknown state and wrong check digit', () => {
        expect(() => parseGstin('27AAPFU0939F1Z')).toThrow(/15 characters/);
        expect(() => parseGstin('99AAPFU0939F1ZV')).toThrow(/state code/);
        expect(() => parseGstin('27AAPFU0939F1ZW')).toThrow(/check digit/);
    });
});

test('rates, HSN', () => {
    expect(parseGstRate('18')).toBe(1800);
    expect(parseGstRate(0.25)).toBe(25);
    expect(parseGstRate('40')).toBe(4000);
    expect(() => parseGstRate('17')).toThrow(/GST rate/);
    expect(parseHsn('1006 30')).toBe('100630');
    expect(() => parseHsn('123')).toThrow(/HSN/);
});

describe('computeGst', () => {
    const lines = [
        { qtyMilli: 2000n, unitPriceMinor: 125000n, discountMinor: 0n, rateBp: 500 },      // 2 × 1250.00 @5%
        { qtyMilli: 1500n, unitPriceMinor: 19999n, discountMinor: 1000n, rateBp: 1800 },  // 1.5 × 199.99 − 10 @18%
    ];
    test('intra-state: CGST = SGST = half, per line, paisa-exact', () => {
        const r = computeGst({ lines, sellerState: '32', placeOfSupply: '32' });
        expect(r.interState).toBe(false);
        // line 1: taxable 2500.00, cgst 62.50, sgst 62.50
        expect(r.lines[0]).toMatchObject({ taxableMinor: 250000n, cgstMinor: 6250n, sgstMinor: 6250n, igstMinor: 0n });
        // line 2: 299.985 → 299.99 − 10 = 289.99; 9% = 26.0991 → 26.10 each
        expect(r.lines[1]).toMatchObject({ taxableMinor: 28999n, cgstMinor: 2610n, sgstMinor: 2610n });
        expect(r.taxMinor).toBe(6250n * 2n + 2610n * 2n);
        expect(r.totalMinor).toBe(250000n + 28999n + r.taxMinor);
    });
    test('inter-state: IGST at the full rate', () => {
        const r = computeGst({ lines, sellerState: '32', placeOfSupply: '29' });
        expect(r.interState).toBe(true);
        expect(r.lines[1]).toMatchObject({ igstMinor: 5220n, cgstMinor: 0n }); // 18% of 289.99 = 52.1982
        expect(r.cgstMinor + r.sgstMinor).toBe(0n);
    });
    test('tax-inclusive price: customer pays exactly the printed price', () => {
        const r = computeGst({ lines: [{ qtyMilli: 1000n, unitPriceMinor: 11800n, discountMinor: 0n, rateBp: 1800 }], sellerState: '32', placeOfSupply: '32', taxInclusive: true });
        expect(r.lines[0]).toMatchObject({ taxableMinor: 10000n, cgstMinor: 900n, sgstMinor: 900n, totalMinor: 11800n });
        const odd = computeGst({ lines: [{ qtyMilli: 3000n, unitPriceMinor: 9999n, discountMinor: 0n, rateBp: 500 }], sellerState: '32', placeOfSupply: '32', taxInclusive: true });
        expect(odd.totalMinor).toBe(29997n);
        expect(odd.lines[0].taxableMinor + odd.lines[0].taxMinor).toBe(29997n);
    });
    test('round-off to the rupee, never more than 50 paise', () => {
        const r = computeGst({ lines, sellerState: '32', placeOfSupply: '32', roundOff: true });
        const exact = 250000n + 28999n + 6250n * 2n + 2610n * 2n; // 296719
        expect(r.roundOffMinor).toBe(296700n - exact); // −0.19
        expect(r.totalMinor % 100n).toBe(0n);
    });
    test('discount larger than the line is clamped; zero quantity refused', () => {
        const r = computeGst({ lines: [{ qtyMilli: 1000n, unitPriceMinor: 500n, discountMinor: 900n, rateBp: 1800 }], sellerState: '32', placeOfSupply: '32' });
        expect(r.totalMinor).toBe(0n);
        expect(() => computeGst({ lines: [{ qtyMilli: 0n, unitPriceMinor: 1n, discountMinor: 0n, rateBp: 0 }], sellerState: '32', placeOfSupply: '32' })).toThrow(/Quantity/);
    });
});

test('financial year and invoice numbers', () => {
    expect(financialYear('2026-11-22')).toBe('26-27');
    expect(financialYear('2027-03-31')).toBe('26-27');
    expect(financialYear('2027-04-01')).toBe('27-28');
    expect(formatInvoiceNumber('inv', '26-27', 7)).toBe('INV/26-27/0007');
    expect(formatInvoiceNumber('KADA-SHOP', '26-27', 12345).length).toBeLessThanOrEqual(16);
});

test('amount in words (Indian grouping)', () => {
    expect(amountInWordsINR(125050n)).toBe('Rupees One Thousand Two Hundred and Fifty and Paise Fifty Only');
    expect(amountInWordsINR(1234567800n)).toBe('Rupees One Crore Twenty Three Lakh Forty Five Thousand Six Hundred and Seventy Eight Only');
    expect(amountInWordsINR(0n)).toBe('Rupees Zero Only');
});
