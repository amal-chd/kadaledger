/**
 * Seeds the LOCAL Firestore emulator with a demo shop for app development.
 * Refuses to run unless FIRESTORE_EMULATOR_HOST points at localhost.
 *
 * Demo login (emulator only — not a real account):
 *   phone:    9000000001
 *   password: demo-kada-2026
 */
import { getApps, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';
import bcrypt from 'bcryptjs';
import { gstinCheckChar } from '../../lib/gst/gst';

const DEMO_PHONE = '9000000001';
const DEMO_PASSWORD = 'demo-kada-2026';
const VENDOR_ID = 'demo_vendor';

function ymd(d: Date): string {
    return d.toISOString().slice(0, 10);
}

async function main() {
    const host = process.env.FIRESTORE_EMULATOR_HOST;
    if (!host || !/^(127\.0\.0\.1|localhost):\d+$/.test(host)) {
        throw new Error('Refusing to seed: FIRESTORE_EMULATOR_HOST must point at a local emulator');
    }
    if (!getApps().length) initializeApp({ projectId: 'demo-kadaledger' });
    const db = getFirestore();

    const vendorRef = db.collection('vendors').doc(VENDOR_ID);
    const now = new Date();
    const day = 86400_000;

    const customers: { id: string; name: string; phone: string | null; creditLimit: number | null; dueInDays?: number; entries: [number, 'CREDIT' | 'PAYMENT', string, string][] }[] = [
        { id: 'cust_asha', name: 'Asha Nair', phone: '9846012345', creditLimit: 5000, entries: [[28, 'CREDIT', '1250.00', 'Monthly groceries'], [20, 'PAYMENT', '1000.00', 'UPI payment'], [6, 'CREDIT', '842.50', 'Rice, oil, dal'], [0, 'CREDIT', '120.00', 'Milk and bread']] },
        { id: 'cust_ravi', name: 'Ravi Kumar', phone: '9447098765', creditLimit: 3000, dueInDays: -6, entries: [[25, 'CREDIT', '2300.00', 'Party order'], [15, 'CREDIT', '1480.00', 'Groceries'], [2, 'PAYMENT', '500.00', 'Cash']] },
        { id: 'cust_fatima', name: 'Fatima Beevi', phone: '9895011122', creditLimit: null, entries: [[18, 'CREDIT', '640.00', 'Vegetables'], [9, 'PAYMENT', '640.00', 'Settled in cash']] },
        { id: 'cust_joseph', name: 'Joseph Thomas', phone: '9562033344', creditLimit: 10000, dueInDays: 2, entries: [[30, 'CREDIT', '5200.00', 'Wedding supplies'], [21, 'PAYMENT', '2000.00', 'Bank transfer'], [11, 'CREDIT', '1875.25', 'Groceries'], [1, 'CREDIT', '310.00', 'Snacks']] },
        { id: 'cust_lakshmi', name: 'Lakshmi Menon', phone: '9746055566', creditLimit: 2000, entries: [[14, 'CREDIT', '980.00', 'Monthly groceries'], [0, 'PAYMENT', '300.00', 'UPI payment']] },
        { id: 'cust_arjun', name: 'Arjun Das', phone: null, creditLimit: null, entries: [[3, 'CREDIT', '450.00', 'Stationery']] },
        { id: 'cust_meera', name: 'Meera Pillai', phone: '9037077788', creditLimit: 4000, entries: [[27, 'CREDIT', '760.00', 'Groceries'], [27, 'PAYMENT', '100.00', 'Advance'], [12, 'PAYMENT', '660.00', 'Cash'], [4, 'PAYMENT', '200.00', 'Advance for next order']] },
        { id: 'cust_suresh', name: 'Suresh Babu', phone: '9605099900', creditLimit: 6000, dueInDays: -1, entries: [[22, 'CREDIT', '6400.00', 'Bulk order'], [8, 'CREDIT', '450.75', 'Groceries']] },
    ];

    // Wipe previous demo data for a repeatable seed.
    await db.recursiveDelete(vendorRef);

    let totalPending = 0;
    let txCount = 0;
    const batch = db.batch();
    for (const c of customers) {
        let balanceMinor = 0;
        const customerRef = vendorRef.collection('customers').doc(c.id);
        for (const [daysAgo, type, amount, description] of c.entries) {
            const minor = Math.round(Number(amount) * 100);
            balanceMinor += type === 'CREDIT' ? minor : -minor;
            const date = new Date(now.getTime() - daysAgo * day - (txCount % 7) * 3600_000);
            const id = `seed_${c.id}_${txCount++}`;
            const tx = {
                id, vendorId: VENDOR_ID, customerId: c.id, type, amount: Number(amount), amountMinor: String(minor),
                description, date, createdAt: date, customer: { id: c.id, name: c.name, phoneNumber: c.phone },
            };
            batch.set(customerRef.collection('transactions').doc(id), tx);
            batch.set(vendorRef.collection('transactions').doc(id), tx);
        }
        const balance = balanceMinor / 100;
        totalPending += balanceMinor;
        batch.set(customerRef, {
            id: c.id, vendorId: VENDOR_ID, name: c.name, phoneNumber: c.phone, phoneSearchKey: c.phone,
            balance, creditLimit: c.creditLimit, createdAt: new Date(now.getTime() - 40 * day), updatedAt: now,
            dueDate: c.dueInDays === undefined ? null : ymd(new Date(now.getTime() + c.dueInDays * day)),
        });
    }
    batch.set(vendorRef, {
        id: VENDOR_ID,
        businessName: 'Demo Kirana Store',
        phoneNumber: DEMO_PHONE,
        phoneSearchKey: DEMO_PHONE,
        password: await bcrypt.hash(DEMO_PASSWORD, 10),
        currency: 'INR',
        timezone: 'Asia/Kolkata',
        upiId: 'demokirana@okaxis',
        language: 'English',
        plan: 'LIFETIME',
        planStatus: 'ACTIVE',
        totalCustomers: customers.length,
        totalPending: totalPending / 100,
        createdAt: new Date(now.getTime() - 40 * day),
        updatedAt: now,
    });
    // Suppliers (money the shop owes).
    const suppliers: { id: string; name: string; phone: string; dueInDays: number; entries: [number, 'PURCHASE' | 'PAYMENT', string, string][] }[] = [
        { id: 'sup_wholesale', name: 'Malabar Wholesale Traders', phone: '9846100200', dueInDays: 5, entries: [[20, 'PURCHASE', '12500.00', 'Rice 10 bags, sugar'], [12, 'PAYMENT', '5000.00', 'Bank transfer'], [3, 'PURCHASE', '3240.50', 'Cooking oil 12 L']] },
        { id: 'sup_dairy', name: 'Milma Dairy Agent', phone: '9447300400', dueInDays: -2, entries: [[9, 'PURCHASE', '1800.00', 'Milk crates'], [1, 'PURCHASE', '950.00', 'Curd and ghee']] },
    ];
    let totalPayable = 0;
    for (const sp of suppliers) {
        const ref = vendorRef.collection('suppliers').doc(sp.id);
        let payable = 0;
        for (const [daysAgo, type, amount, description] of sp.entries) {
            const minor = Math.round(Number(amount) * 100);
            payable += type === 'PURCHASE' ? minor : -minor;
            const date = new Date(now.getTime() - daysAgo * day);
            const id = `seed_${sp.id}_${txCount++}`;
            batch.set(ref.collection('entries').doc(id), { id, vendorId: VENDOR_ID, supplierId: sp.id, type, amount: Number(amount), amountMinor: String(minor), description, date, createdAt: date });
        }
        totalPayable += payable;
        batch.set(ref, { id: sp.id, businessId: VENDOR_ID, name: sp.name, phoneNumber: sp.phone, currentPayable: payable / 100, currency: 'INR',
            dueDate: ymd(new Date(now.getTime() + sp.dueInDays * day)), createdAt: new Date(now.getTime() - 30 * day), updatedAt: now });
    }
    // Demo GST registration (a made-up GSTIN with a valid check digit) and stock items.
    batch.update(vendorRef, {
        totalPayable: totalPayable / 100,
        gstin: '32ABCDE1234F1Z' + gstinCheckChar('32ABCDE1234F1Z'), stateCode: '32',
        address: 'Market Road, Thalap, Kannur, Kerala 670002', invoicePrefix: 'DK',
    });
    const items: [string, string, string, string, number, string, string, number, number | null][] = [
        // id, name, hsn, unit, gst%, sale, purchase, stock, low-stock alert
        ['item_rice', 'Matta rice 5 kg', '1006', 'BAG', 5, '325.00', '290.00', 24, 10],
        ['item_oil', 'Coconut oil 1 L', '1513', 'BTL', 5, '210.00', '185.00', 6, 8],
        ['item_sugar', 'Sugar 1 kg', '1701', 'PAC', 5, '48.00', '42.50', 40, 15],
        ['item_tea', 'Tea powder 250 g', '0902', 'PAC', 5, '135.00', '118.00', 18, 5],
        ['item_soap', 'Bath soap', '3401', 'PCS', 18, '42.00', '34.00', 60, 20],
        ['item_delivery', 'Home delivery', '996812', 'OTH', 18, '30.00', '0', 0, null],
    ];
    for (const [id, name, hsn, unit, rate, sale, buy, stock, low] of items) {
        const service = id === 'item_delivery';
        batch.set(vendorRef.collection('items').doc(id), {
            id, name, nameLower: name.toLowerCase(), sku: null, hsn, unit, gstRateBp: rate * 100, taxInclusive: false, trackStock: !service,
            salePrice: Number(sale), salePriceMinor: String(Math.round(Number(sale) * 100)), purchasePrice: Number(buy), purchasePriceMinor: String(Math.round(Number(buy) * 100)),
            stockMilli: stock * 1000, lowStockMilli: low === null ? null : low * 1000, archived: false, createdAt: new Date(now.getTime() - 30 * day), updatedAt: now,
        });
        if (!service) {
            batch.set(vendorRef.collection('stock_movements').doc(`${id}_opening`), {
                id: `${id}_opening`, itemId: id, type: 'OPENING', qtyMilli: stock * 1000, balanceMilli: stock * 1000, note: 'Opening stock',
                date: new Date(now.getTime() - 30 * day), createdAt: new Date(now.getTime() - 30 * day),
            });
        }
    }

    await batch.commit();
    console.log(`Seeded ${customers.length} customers and ${txCount} entries for "Demo Kirana Store" on ${host}`);
}

main().then(() => process.exit(0)).catch((e) => { console.error(e); process.exit(1); });
