import { createHash } from 'node:crypto';
import { businessDate } from '@/lib/ledger/posting-rules';
import { validCollectionDate } from '@/lib/collections/overview';
import { moveBalance } from '@/lib/ledger/balances';
import { normalizeIdempotencyKey, TransactionInputError, MAX_TRANSACTION_MAJOR } from '@/lib/ledger/legacy-transaction-input';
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

        const body = await req.json().catch(() => null);
        const supplierId = typeof body?.supplierId === 'string' ? body.supplierId.trim() : '';
        const billNumber = typeof body?.billNumber === 'string' ? body.billNumber.trim() : '';
        if (!supplierId || supplierId.includes('/') || !billNumber || billNumber.length > 100) {
            return NextResponse.json({ error: 'A supplier and a bill number of up to 100 characters are required' }, { status: 400 });
        }
        const key = normalizeIdempotencyKey(req.headers.get('idempotency-key') ?? body.idempotencyKey);
        const db = firebaseAdmin.firestore();
        const vendorId = user.sub;
        const vendorRef = db.collection('vendors').doc(vendorId);
        const vendorDoc = await vendorRef.get();
        if (!vendorDoc.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const currency = String(vendorDoc.get('currency') || 'INR').toUpperCase();
        if (body.currency && String(body.currency).toUpperCase() !== currency) {
            return NextResponse.json({ error: 'Use the business currency for this bill' }, { status: 400 });
        }
        const billDate = body.billDate ?? businessDate(new Date(), vendorDoc.get('timezone') || 'Asia/Kolkata');
        const dueDate = body.dueDate || null;
        if (!validCollectionDate(billDate) || (dueDate && (!validCollectionDate(dueDate) || dueDate < billDate))) {
            return NextResponse.json({ error: 'Enter a valid bill date and a due date on or after it' }, { status: 400 });
        }
        const description = String(body.description ?? '').trim().slice(0, 500);
        const amount = body.amount;
        let amountMoney: Money;
        try {
            amountMoney = Money.parse(amount, currency); // strict: rejects "1,000", NaN, excess decimals
        } catch (e: any) {
            return NextResponse.json({ error: e.message }, { status: 400 });
        }
        if (!amountMoney.isPositive() || amountMoney.amount > MAX_TRANSACTION_MAJOR * 10n ** BigInt(amountMoney.decimals)) {
            return NextResponse.json({ error: 'Enter a positive amount up to one trillion' }, { status: 400 });
        }
        const amountMinor = amountMoney.amount;
        const rawAmount = Number(amountMoney.toDecimalString()); // legacy storage (major units)

        const supplierRef = vendorRef.collection('suppliers').doc(supplierId);
        const identity = JSON.stringify([supplierId, billNumber.toUpperCase(), billDate]);
        const naturalId = createHash('sha256').update(identity).digest('hex');
        const billRef = vendorRef.collection('supplier_bills').doc('bill_' + naturalId);
        const jeRef = vendorRef.collection('journal_entries').doc('je_' + billRef.id);
        const retry = key ? vendorRef.collection('bill_requests').doc(key) : null;

        const journalInput = buildSupplierBillJournal({
            id: jeRef.id,
            businessId: vendorId,
            supplierId,
            billNumber,
            billDate,
            dueDate,
            amount: amountMinor,
            description,
            currency
        });

        const { totalDebit, validatedLines } = validateJournalEntry(journalInput, currency);

        const newBill = {
            id: billRef.id,
            businessId: vendorId,
            supplierId,
            billNumber,
            billDate: journalInput.entryDate,
            dueDate: dueDate || null,
            currency,
            totalAmountMinor: amountMinor.toString(),
            description,
            totalAmount: rawAmount,
            paidAmount: 0,
            status: 'PENDING',
            journalEntryId: jeRef.id,
            createdAt: new Date()
        };

        const result = await db.runTransaction(async t => {
            const [supplier, bill, request] = await Promise.all([
                t.get(supplierRef), t.get(billRef), retry ? t.get(retry) : null,
            ]);
            if (!supplier.exists || supplier.get('archived')) return { status: 404, error: 'Supplier not found' };
            if (request?.exists && request.get('billId') !== billRef.id) {
                return { status: 409, error: 'This request was used for a different bill' };
            }
            if (bill.exists) {
                if (bill.get('totalAmountMinor') !== newBill.totalAmountMinor || bill.get('currency') !== currency ||
                    bill.get('dueDate') !== dueDate || bill.get('description') !== description) {
                    return { status: 409, error: 'This supplier already has a different bill with that number and date' };
                }
                if (retry && !request?.exists) t.create(retry, { billId: billRef.id });
                return { status: 200, bill: bill.data() };
            }
            const now = new Date();
            if (retry) t.create(retry, { billId: billRef.id });
            t.create(billRef, newBill);
            t.create(jeRef, withoutUndefined({
                ...journalInput, status: 'POSTED', totalAmount: totalDebit.toString(),
                lines: validatedLines.map(l => ({ ...l, debit: l.debit.toString(), credit: l.credit.toString() })),
                postedAt: now,
            }));
            const entryDate = new Date(`${billDate}T12:00:00Z`);
            t.create(supplierRef.collection('entries').doc(billRef.id), {
                id: billRef.id, vendorId, supplierId, type: 'PURCHASE', amount: rawAmount,
                amountMinor: amountMinor.toString(), description: description || `Bill ${billNumber}`,
                billId: billRef.id, date: entryDate, createdAt: entryDate, recordedAt: now,
            });
            t.update(supplierRef, {
                ...moveBalance(supplier.data()!, currency, amountMinor, true),
                ...(dueDate ? { dueDate } : {}), updatedAt: now,
            });
            t.update(vendorRef, { totalPayable: FieldValue.increment(rawAmount) });
            return { status: 201, bill: newBill };
        });
        if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json(serializeFirestoreData(result.bill), { status: result.status });
    } catch (error) {
        if (error instanceof TransactionInputError) return NextResponse.json({ error: error.message }, { status: 400 });
        return NextResponse.json({ error: 'Unable to record this bill. Check the supplier and try again.' }, { status: 500 });
    }
}
