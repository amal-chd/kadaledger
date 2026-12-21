import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { Money } from '@/lib/accounting/money';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { buildSupplierBillJournal } from '@/lib/accounting/supplier-engine';
import { validateJournalEntry } from '@/lib/accounting/journal-engine';
import { serializeFirestoreData, withoutUndefined } from '@/lib/firestore-utils';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const snap = await db
            .collection('vendors')
            .doc(user.sub)
            .collection('supplier_bills')
            .orderBy('billDate', 'desc')
            .limit(100)
            .get();

        const bills = snap.docs.map(doc => doc.data());
        return NextResponse.json(serializeFirestoreData(bills));
    } catch (error) {
        console.error('Fetch supplier bills error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { supplierId, billNumber, amount, billDate, dueDate, description } = body;

        if (!supplierId || !billNumber || !amount) {
            return NextResponse.json({ error: 'Supplier ID, bill number, and amount are required' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        const vendorId = user.sub;

        // Verify supplier exists
        const supplierDoc = await db.collection('vendors').doc(vendorId).collection('suppliers').doc(supplierId).get();
        if (!supplierDoc.exists) {
            return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
        }

        const vendorDoc = await db.collection('vendors').doc(vendorId).get();
        const currency = String(body.currency || vendorDoc.data()?.currency || 'INR').toUpperCase();
        let amountMoney: Money;
        try {
            amountMoney = Money.parse(amount, currency); // strict: rejects "1,000", NaN, excess decimals
        } catch (e: any) {
            return NextResponse.json({ error: e.message }, { status: 400 });
        }
        if (!amountMoney.isPositive()) {
            return NextResponse.json({ error: 'amount must be greater than zero' }, { status: 400 });
        }
        const amountMinor = amountMoney.amount;
        const rawAmount = Number(amountMoney.toDecimalString()); // legacy storage (major units)

        // 1. Build balanced double-entry journal entry
        const journalInput = buildSupplierBillJournal({
            businessId: vendorId,
            supplierId,
            billNumber,
            billDate: billDate || new Date().toISOString().split('T')[0],
            dueDate,
            amount: amountMinor,
            description,
            currency
        });

        const { totalDebit, validatedLines } = validateJournalEntry(journalInput, currency);

        // 2. Commit bill, journal entry, and subledger update atomically
        const batch = db.batch();
        const billRef = db.collection('vendors').doc(vendorId).collection('supplier_bills').doc();
        const jeRef = db.collection('vendors').doc(vendorId).collection('journal_entries').doc(journalInput.id || billRef.id);
        const supplierRef = db.collection('vendors').doc(vendorId).collection('suppliers').doc(supplierId);

        const newBill = {
            id: billRef.id,
            businessId: vendorId,
            supplierId,
            billNumber,
            billDate: journalInput.entryDate,
            dueDate: dueDate || null,
            totalAmount: rawAmount,
            paidAmount: 0,
            status: 'PENDING',
            journalEntryId: journalInput.id || billRef.id,
            createdAt: new Date()
        };

        batch.set(billRef, newBill);
        // withoutUndefined: validated lines carry e.g. `customerId: undefined`, which
        // Firestore rejects — this write failed for every bill before.
        batch.set(jeRef, withoutUndefined({
            ...journalInput,
            status: 'POSTED',
            totalAmount: totalDebit.toString(),
            lines: validatedLines.map(l => ({ ...l, debit: l.debit.toString(), credit: l.credit.toString() })),
            postedAt: new Date()
        }));
        // The supplier's khata shows the bill as a purchase, so its history always adds up to
        // what you owe them (and the bill can be undone like any other entry).
        const entryRef = supplierRef.collection('entries').doc(billRef.id);
        const now = new Date();
        const entryDate = new Date(`${journalInput.entryDate}T12:00:00Z`);
        batch.create(entryRef, {
            id: entryRef.id,
            vendorId,
            supplierId,
            type: 'PURCHASE',
            amount: rawAmount,
            amountMinor: amountMinor.toString(),
            description: String(description || `Bill ${billNumber}`).slice(0, 500),
            billId: billRef.id,
            date: entryDate,
            createdAt: entryDate,
            recordedAt: now,
        });
        batch.update(supplierRef, {
            currentPayable: FieldValue.increment(rawAmount),
            ...(dueDate ? { dueDate } : {}),
            updatedAt: now
        });
        batch.update(db.collection('vendors').doc(vendorId), {
            totalPayable: FieldValue.increment(rawAmount)
        });

        await batch.commit();

        return NextResponse.json(newBill, { status: 201 });

    } catch (error: any) {
        console.error('Record supplier bill error:', error);
        return NextResponse.json({ error: error.message || 'Internal server error' }, { status: 400 });
    }
}
