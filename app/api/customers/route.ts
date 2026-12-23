import { FieldValue } from 'firebase-admin/firestore';
import { parseCreditLimit, TransactionInputError } from '@/lib/ledger/party-entries';
import { GstInputError, parseTaxIdentity } from '@/lib/gst/gst';
import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { vendorLedgerLocked } from '@/lib/ledger/outbox';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { normalizePhone } from '@/lib/phone';
import { Timestamp } from 'firebase-admin/firestore';

export const dynamic = 'force-dynamic';

// GET: Fetch all customers for the logged-in vendor
export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const customersSnapshot = await db
            .collection('vendors')
            .doc(user.sub)
            .collection('customers')
            .get();

        const dateValue = (value: unknown) => value instanceof Timestamp ? value.toMillis()
            : typeof value === 'string' ? Date.parse(value) || 0
                : typeof value === 'number' ? value : 0;
        const customers = customersSnapshot.docs.map((doc) => {
            const data = doc.data();
            return { ...data, id: data.id || doc.id, updatedAt: data.updatedAt, createdAt: data.createdAt };
        }).sort((a, b) => (dateValue(b.updatedAt) || dateValue(b.createdAt)) - (dateValue(a.updatedAt) || dateValue(a.createdAt)));
        return NextResponse.json(serializeFirestoreData(customers));
    } catch (error) {
        console.error('Fetch customers error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

// POST: Add a new customer
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => null);
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const rawPhone = typeof body?.phoneNumber === 'string' ? body.phoneNumber.trim() : '';
        const phoneNumber = normalizePhone(rawPhone);
        const creditLimit = body?.creditLimit;

        // Validation
        if (name.length > 120 || (rawPhone && !phoneNumber)) {
            return NextResponse.json({ error: 'Use a name up to 120 characters and a valid phone number' }, { status: 400 });
        }
        if (!name && !phoneNumber) {
            return NextResponse.json({ error: 'Either Name or Phone Number is required' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        let limit: number | null = null;
        let taxIdentity: Record<string, string | null> = {};
        try {
            if (creditLimit !== undefined && creditLimit !== null && creditLimit !== '') {
                const vendorDoc = await db.collection('vendors').doc(user.sub).get();
                limit = parseCreditLimit(creditLimit, String(vendorDoc.get('currency') || 'INR'));
            }
            taxIdentity = parseTaxIdentity(body ?? {});
        } catch (e: any) {
            if (e instanceof TransactionInputError || e instanceof GstInputError) {
                return NextResponse.json({ error: e.message, field: (e as GstInputError).field }, { status: 400 });
            }
            throw e;
        }

        // Create new customer
        const customerRef = db.collection('vendors').doc(user.sub).collection('customers').doc();
        const now = new Date();
        const newCustomer = {
            id: customerRef.id,
            name: name || null,
            phoneNumber: phoneNumber || null,
            phoneSearchKey: phoneNumber || null,
            balance: 0, balanceMinor: '0',
            creditLimit: limit,
            ...taxIdentity,
            vendorId: user.sub,
            createdAt: now,
            updatedAt: now
        };

        // Transaction (not a batch) so the vendor's ledger state is read atomically
        // with the create: a customer created once a cutover has started is
        // ledger-tracked from birth, so none of its entries can bypass the ledger.
        const vendorRef = db.collection('vendors').doc(user.sub);
        const created = await db.runTransaction(async (t) => {
            const vendorSnap = await t.get(vendorRef);
            if (!vendorSnap.exists) return null;
            if (phoneNumber) {
                const duplicate = await t.get(customerRef.parent.where('phoneSearchKey', '==', phoneNumber).limit(1));
                if (!duplicate.empty) return null;
            }
            const doc = vendorLedgerLocked(vendorSnap.data()) ? { ...newCustomer, ledgerTracked: true } : newCustomer;
            t.create(customerRef, doc);
            t.update(vendorRef, { totalCustomers: FieldValue.increment(1) });
            return doc;
        });

        if (!created) return NextResponse.json({ error: 'Customer with this phone number already exists' }, { status: 400 });
        return NextResponse.json(created);
    } catch (error) {
        console.error('Add customer error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

