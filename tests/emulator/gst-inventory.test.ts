/**
 * Inventory, GST invoicing (numbering, CGST/SGST vs IGST, stock), invoice
 * cancellation, GSTR-1 summary and attachments — real route handlers on the
 * Firestore + Storage emulators.
 */
jest.mock('@/lib/auth', () => ({ getJwtPayload: jest.fn() }));

import { getFirestore } from 'firebase-admin/firestore';
import { getJwtPayload } from '@/lib/auth';
import { gstinCheckChar } from '@/lib/gst/gst';
import { PATCH as patchProfile } from '@/app/api/vendor/profile/route';
import { POST as createItem, GET as listItems } from '@/app/api/items/route';
import { GET as getItem, PATCH as patchItem } from '@/app/api/items/[id]/route';
import { POST as moveStock } from '@/app/api/items/[id]/stock/route';
import { POST as postInvoice } from '@/app/api/invoices/route';
import { GET as getInvoice } from '@/app/api/invoices/[id]/route';
import { POST as cancelInvoice } from '@/app/api/invoices/[id]/cancel/route';
import { GET as gstSummary } from '@/app/api/gst/summary/route';
import { POST as postTransaction } from '@/app/api/transactions/route';
import { POST as upload } from '@/app/api/attachments/route';
import { GET as download, DELETE as removeAttachment } from '@/app/api/attachments/[id]/route';

const db = () => getFirestore();
let seq = 0;
const uid = (p: string) => `${p}_${Date.now().toString(36)}_${++seq}`;
const json = (url: string, body: unknown, headers: Record<string, string> = {}, method = 'POST') =>
    new Request(url, { method, headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
const p = <T extends object>(v: T) => ({ params: Promise.resolve(v) });
const withCheck = (body14: string) => body14 + gstinCheckChar(body14);
const SELLER = withCheck('32ABCDE1234F1Z'); // Kerala
const BUYER = withCheck('29AAACB1234C1Z');  // Karnataka

async function vendor(extra: Record<string, unknown> = {}) {
    const v = uid('v');
    // Pro (lifetime), so GSTR-1, attachments and unlimited billing stay available whatever the date.
    await db().doc(`vendors/${v}`).set({ businessName: 'Demo Kirana', currency: 'INR', totalPending: 0, plan: 'LIFETIME', planStatus: 'ACTIVE', ...extra });
    await db().doc(`vendors/${v}/customers/c1`).set({ id: 'c1', name: 'Asha', balance: 0 });
    (getJwtPayload as jest.Mock).mockResolvedValue({ sub: v, phone: '0' });
    return v;
}
const doc = async (path: string) => (await db().doc(path).get()).data();
async function item(body: object, key = uid('k')) {
    const res = await createItem(json('http://t/api/items', body, { 'idempotency-key': key }));
    return { res, body: await res.json() };
}
const invoice = (body: object, key = uid('inv')) => postInvoice(json('http://t/api/invoices', body, { 'idempotency-key': key }));

describe('business GST identity', () => {
    test('GSTIN is validated and sets the state; prefix is limited', async () => {
        const v = await vendor();
        const bad = await patchProfile(json('http://t', { gstin: SELLER.slice(0, 14) + 'X' }, {}, 'PATCH'));
        expect(bad.status).toBe(400);
        expect((await bad.json()).field).toBe('gstin');
        const ok = await patchProfile(json('http://t', { gstin: SELLER.toLowerCase(), address: 'Thalap, Kannur', invoicePrefix: 'kd' }, {}, 'PATCH'));
        expect(ok.status).toBe(200);
        expect(await ok.json()).toMatchObject({ gstin: SELLER, stateCode: '32', invoicePrefix: 'KD' });
        expect((await patchProfile(json('http://t', { invoicePrefix: 'TOOLONG' }, {}, 'PATCH'))).status).toBe(400);
        expect((await doc(`vendors/${v}`))!.stateCode).toBe('32');
    });
});

describe('inventory', () => {
    test('opening stock, stock-in, adjustments, no negative stock, retry-safe', async () => {
        const v = await vendor();
        const key = uid('k');
        const { res, body: rice } = await item({ name: 'Rice 5kg', hsn: '1006', unit: 'bag', gstRate: '5', salePrice: '325.50', purchasePrice: '290', openingStock: '10', lowStockAlert: '12' }, key);
        expect(res.status).toBe(201);
        expect(rice).toMatchObject({ name: 'Rice 5kg', unit: 'BAG', gstRate: 5, salePrice: 325.5, salePriceMinor: '32550', stock: 10, lowStock: true });
        expect((await item({ name: 'Rice 5kg', openingStock: '10' }, key)).res.status).toBe(200); // retry
        expect((await listItems(new Request('http://t/api/items'))).status).toBe(200);

        const move = (body: object, k = uid('m')) => moveStock(json('http://t', body, { 'idempotency-key': k }), p({ id: rice.id }));
        const mk = uid('m');
        expect((await move({ type: 'PURCHASE', quantity: '5.5', note: 'From Malabar' }, mk)).status).toBe(201);
        expect((await move({ type: 'PURCHASE', quantity: '5.5' }, mk)).status).toBe(200); // retry → no double stock
        expect((await move({ type: 'ADJUST_OUT', quantity: '1' })).status).toBe(400);     // reason required
        const tooMany = await move({ type: 'ADJUST_OUT', quantity: '20', note: 'count' });
        expect(tooMany.status).toBe(409);
        expect((await tooMany.json()).error).toMatch(/Only 15\.5 BAG in stock/);
        expect((await move({ type: 'ADJUST_OUT', quantity: '0.5', note: 'Torn bag' })).status).toBe(201);

        const detail = await (await getItem(new Request('http://t'), p({ id: rice.id }))).json();
        expect(detail.stock).toBe(15);
        expect(detail.movements.map((m: any) => m.type)).toEqual(['ADJUST_OUT', 'PURCHASE', 'OPENING']);
        expect((await patchItem(json('http://t', { stock: 99 }, {}, 'PATCH'), p({ id: rice.id }))).status).toBe(400);
        expect((await patchItem(json('http://t', { trackStock: false }, {}, 'PATCH'), p({ id: rice.id }))).status).toBe(409);
        expect((await item({ name: 'Bad', gstRate: '17' })).res.status).toBe(400);
        expect((await item({ name: 'Bad', hsn: '12' })).res.status).toBe(400);
        void v;
    });
});

describe('GST invoices', () => {
    test('numbering, CGST+SGST vs IGST, stock, round-off, journal; short stock refused; cancel restores everything', async () => {
        const v = await vendor({ gstin: SELLER, stateCode: '32', invoicePrefix: 'KD' });
        const rice = (await item({ name: 'Rice 5kg', hsn: '1006', unit: 'BAG', gstRate: '5', salePrice: '325.50', openingStock: '10' })).body;
        const service = (await item({ name: 'Delivery', hsn: '996812', gstRate: '18', salePrice: '49.99', trackStock: false })).body;

        // 1. Intra-state B2C: CGST + SGST, numbered KD/26-27/0001, stock down.
        const r1 = await invoice({ customerId: 'c1', issueDate: '2026-11-20', lines: [{ itemId: rice.id, quantity: '2' }, { itemId: service.id, quantity: '1' }] });
        expect(r1.status).toBe(201);
        const i1 = await r1.json();
        // 651.00 @5% → 16.28 + 16.28 (32.55 each half rounded: 651 × 2.5% = 16.275 → 16.28); 49.99 @18% → 4.50 + 4.50
        expect(i1).toMatchObject({
            invoiceNumber: 'KD/26-27/0001', documentType: 'TAX_INVOICE', taxMode: 'GST',
            taxableAmount: 700.99, cgstAmount: 20.78, sgstAmount: 20.78, igstAmount: 0,
            gst: { interState: false, placeOfSupply: '32', supplyType: 'B2C' },
        });
        expect(i1.roundOff).toBe(0.45);        // 742.55 → 743.00 (half rounds up)
        expect(i1.totalAmount).toBe(743);
        expect(i1.amountInWords).toBe('Rupees Seven Hundred and Forty Three Only');
        expect(i1.lines[0]).toMatchObject({ hsn: '1006', unit: 'BAG', unitPrice: 325.5, cgst: 16.28, sgst: 16.28 });
        expect((await doc(`vendors/${v}/items/${rice.id}`))!.stockMilli).toBe(8000);
        expect((await doc(`vendors/${v}/stock_movements/${i1.id}_L0`))).toMatchObject({ type: 'SALE', qtyMilli: -2000, balanceMilli: 8000 });
        expect((await doc(`vendors/${v}/stock_movements/${i1.id}_L1`))).toBeUndefined(); // service: no stock
        const je1 = (await doc(`vendors/${v}/journal_entries/je_${i1.id}`))!;
        const acct = (je: any) => Object.fromEntries(je.lines.map((l: any) => [l.accountId, l]));
        expect(acct(je1)['1200'].debit).toBe('74300');
        expect(acct(je1)['2120'].credit).toBe('2078');
        expect(acct(je1)['2122'].credit).toBe('2078');
        expect(acct(je1)['6900']).toBeUndefined();
        expect(acct(je1)['4010'].credit).toBe('70144'); // taxable 700.99 + round-off up 0.45
        expect((await doc(`vendors/${v}/customers/c1`))!.balance).toBe(743);

        // 2. Inter-state B2B (buyer GSTIN in Karnataka): IGST, next number, no round-off requested.
        const r2 = await invoice({ customerId: 'c1', issueDate: '2026-11-21', buyerGstin: BUYER, roundOff: false, lines: [{ itemId: rice.id, quantity: '1.5', unitPrice: '300' }] });
        const i2 = await r2.json();
        expect(r2.status).toBe(201);
        expect(i2).toMatchObject({ invoiceNumber: 'KD/26-27/0002', igstAmount: 22.5, cgstAmount: 0, totalAmount: 472.5, gst: { interState: true, placeOfSupply: '29', supplyType: 'B2B', buyerGstin: BUYER } });
        expect(acct((await doc(`vendors/${v}/journal_entries/je_${i2.id}`))!)['2124'].credit).toBe('2250');

        // 3. Not enough stock (6.5 left): refused, nothing written, number not consumed.
        const short = await invoice({ customerId: 'c1', issueDate: '2026-11-22', lines: [{ itemId: rice.id, quantity: '7' }] });
        expect(short.status).toBe(409);
        expect((await short.json()).error).toMatch(/Not enough stock for "Rice 5kg": 6\.5 BAG available/);
        expect((await doc(`vendors/${v}/counters/invoice-26-27`))!.next).toBe(3);
        // 4. Bad GST input.
        expect((await invoice({ customerId: 'c1', lines: [{ description: 'x', unitPrice: '10', gstRate: '17' }] })).status).toBe(400);
        const badBuyer = await invoice({ customerId: 'c1', buyerGstin: '29AAACB1234C1ZZ', lines: [{ unitPrice: '10' }] });
        expect((await badBuyer.json()).field).toBe('buyerGstin');

        // 5. Cancel invoice 1: reason required; balance, stock and journal reversed; repeat is a no-op.
        const cancel = (body: object) => cancelInvoice(json('http://t', body), p({ id: i1.id }));
        expect((await cancel({})).status).toBe(400);
        const c = await cancel({ reason: 'Customer returned goods' });
        expect(c.status).toBe(201);
        expect(await c.json()).toMatchObject({ status: 'CANCELLED', balanceDue: 0, invoiceNumber: 'KD/26-27/0001' });
        expect((await cancel({ reason: 'again' })).status).toBe(200);
        expect((await doc(`vendors/${v}/customers/c1`))!.balance).toBe(472.5);
        expect((await doc(`vendors/${v}/items/${rice.id}`))!.stockMilli).toBe(8500);
        expect((await doc(`vendors/${v}/customers/c1/transactions/${i1.id}`))!.reversedBy).toBe(`rev_${i1.id}`);
        const jc = (await doc(`vendors/${v}/journal_entries/je_${i1.id}_cancel`))!;
        expect(acct(jc)['1200']).toMatchObject({ credit: '74300', debit: '0' });
        expect((await (await getInvoice(new Request('http://t'), p({ id: i1.id }))).json()).cancelReason).toBe('Customer returned goods');

        // 6. GSTR-1 working summary for November.
        const sum = await (await gstSummary(new Request('http://t/api/gst/summary?month=2026-11'))).json();
        expect(sum.counts).toEqual({ issued: 2, cancelled: 1, b2b: 1, b2cl: 0 });
        expect(sum.b2b[0]).toMatchObject({ buyerGstin: BUYER, invoiceNumber: 'KD/26-27/0002', placeOfSupply: '29', rates: [{ rate: 5, taxable: '450.00', igst: '22.50' }] });
        expect(sum.documents[0]).toMatchObject({ from: 'KD/26-27/0001', to: 'KD/26-27/0002', total: 2, cancelled: 1 });
        expect(sum.hsnB2B[0]).toMatchObject({ hsn: '1006', unit: 'BAG', quantity: '1.500', taxable: '450.00' });
        const csv = await gstSummary(new Request('http://t/api/gst/summary?month=2026-11&format=csv&section=b2b'));
        expect(csv.headers.get('content-type')).toMatch(/text\/csv/);
        expect(await csv.text()).toContain(`"${BUYER}"`);
        expect((await gstSummary(new Request('http://t/api/gst/summary?month=11-2026'))).status).toBe(400);
    });

    test('concurrent invoices get unique consecutive numbers', async () => {
        await vendor({ gstin: SELLER, stateCode: '32' });
        const results = await Promise.all(Array.from({ length: 5 }, () => invoice({ customerId: 'c1', issueDate: '2026-11-20', lines: [{ unitPrice: '10', gstRate: '0' }] })));
        const numbers = await Promise.all(results.map(async (r) => (await r.json()).invoiceNumber));
        expect(new Set(numbers).size).toBe(5);
        expect([...numbers].sort()).toEqual(['INV/26-27/0001', 'INV/26-27/0002', 'INV/26-27/0003', 'INV/26-27/0004', 'INV/26-27/0005']);
    });

    test('a business without a GSTIN gets the generic invoice (no GST split)', async () => {
        await vendor();
        const res = await invoice({ customerId: 'c1', issueDate: '2026-11-20', lines: [{ unitPrice: '100', taxRatePercentage: '7' }] });
        expect(await res.json()).toMatchObject({ documentType: 'INVOICE', taxMode: 'GENERIC', taxAmount: 7, cgstAmount: 0, totalAmount: 107, invoiceNumber: 'INV/26-27/0001' });
    });
});

describe('attachments', () => {
    const jpeg = (size = 2048) => {
        const b = new Uint8Array(size);
        b.set([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
        return b;
    };
    const form = (bytes: Uint8Array, entryId: string, name = 'bill.jpg', type = 'image/jpeg') => {
        const f = new FormData();
        f.set('file', new File([bytes as BlobPart], name, { type }));
        f.set('kind', 'customer'); f.set('partyId', 'c1'); f.set('entryId', entryId);
        return new Request('http://t/api/attachments', { method: 'POST', body: f });
    };

    test('upload, view, type sniffing, per-entry cap, removal keeps an audit record', async () => {
        const v = await vendor();
        const tx = await (await postTransaction(json('http://t/api/transactions', { customerId: 'c1', type: 'CREDIT', amount: '120' }, { 'idempotency-key': uid('k') }))).json();

        const up = await upload(form(jpeg(), tx.id, '../../etc/bill photo.JPG'));
        expect(up.status).toBe(201);
        const a = await up.json();
        expect(a).toMatchObject({ name: 'bill photo.jpg', contentType: 'image/jpeg', size: 2048 });
        const entry = (await doc(`vendors/${v}/customers/c1/transactions/${tx.id}`))!;
        expect(entry.attachments).toHaveLength(1);
        expect((await doc(`vendors/${v}/transactions/${tx.id}`))!.attachments).toHaveLength(1);

        const file = await download(new Request('http://t'), p({ id: a.id }));
        expect(file.status).toBe(200);
        expect(file.headers.get('content-type')).toBe('image/jpeg');
        expect(file.headers.get('x-content-type-options')).toBe('nosniff');
        expect(new Uint8Array(await file.arrayBuffer()).slice(0, 3)).toEqual(new Uint8Array([0xff, 0xd8, 0xff]));

        // A script named .jpg is refused by content, not name.
        const html = new TextEncoder().encode('<html><script>alert(1)</script></html>');
        expect((await upload(form(html, tx.id, 'x.jpg'))).status).toBe(415);
        expect((await upload(form(jpeg(), 'missing'))).status).toBe(404);
        for (let i = 0; i < 4; i++) expect((await upload(form(jpeg(), tx.id))).status).toBe(201);
        expect((await upload(form(jpeg(), tx.id))).status).toBe(409); // 6th

        expect((await removeAttachment(new Request('http://t'), p({ id: a.id }))).status).toBe(204);
        expect((await download(new Request('http://t'), p({ id: a.id }))).status).toBe(404);
        expect((await doc(`vendors/${v}/customers/c1/transactions/${tx.id}`))!.attachments).toHaveLength(4);
        expect((await doc(`vendors/${v}/attachments/${a.id}`))!.removedAt).toBeTruthy();

        // Another business can't read it.
        (getJwtPayload as jest.Mock).mockResolvedValue({ sub: uid('other'), phone: '1' });
        await db().doc(`vendors/${(await (getJwtPayload as jest.Mock)()).sub}`).set({ businessName: 'Other', currency: 'INR' });
        const other = entry.attachments[0].id;
        expect((await download(new Request('http://t'), p({ id: other }))).status).toBe(404);
    });
});
