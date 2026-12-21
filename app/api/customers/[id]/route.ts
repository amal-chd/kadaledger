import { FieldValue } from 'firebase-admin/firestore';
import { GstInputError, parseTaxIdentity } from '@/lib/gst/gst';
import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { vendorLedgerLocked } from '@/lib/ledger/outbox';
import { parseCreditLimit, parseDueDate, TransactionInputError } from '@/lib/ledger/party-entries';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { normalizePhone } from '@/lib/phone';

export const dynamic = 'force-dynamic';

export async function GET(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const customerDoc = await db
            .collection('vendors')
            .doc(user.sub)
            .collection('customers')
            .doc(id)
            .get();

        if (!customerDoc.exists) {
            return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
        }

        const customer = customerDoc.data();

        // Fetch recent transactions
        const transactionsSnapshot = await db
            .collection('vendors')
            .doc(user.sub)
            .collection('customers')
            .doc(id)
            .collection('transactions')
            .orderBy('date', 'desc')
            .limit(Math.min(Math.max(Number(new URL(req.url).searchParams.get('limit')) || 20, 1), 2000))
            .get();

        const transactions = transactionsSnapshot.docs.map(doc => doc.data());

        return NextResponse.json(serializeFirestoreData({
            ...customer,
            transactions
        }));
    } catch (error) {
        console.error('Fetch customer details error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function PATCH(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const name = typeof body?.name === 'string' ? body.name.trim() : undefined;
        const rawPhoneNumber = typeof body?.phoneNumber === 'string' ? body.phoneNumber.trim() : undefined;
        const phoneNumber = rawPhoneNumber !== undefined ? normalizePhone(rawPhoneNumber) : undefined;
        const creditLimit = body?.creditLimit;

        const db = firebaseAdmin.firestore();
        const customerRef = db
            .collection('vendors')
            .doc(user.sub)
            .collection('customers')
            .doc(id);

        const updateData: any = {
            updatedAt: new Date()
        };

        if (name !== undefined) updateData.name = name || null;
        if (phoneNumber !== undefined) {
            if (phoneNumber) {
                const duplicateSnapshot = await db
                    .collection('vendors')
                    .doc(user.sub)
                    .collection('customers')
                    .where('phoneSearchKey', '==', phoneNumber)
                    .limit(2)
                    .get();

                const duplicateFound = duplicateSnapshot.docs.some((doc) => doc.id !== id);
                if (duplicateFound) {
                    return NextResponse.json({ error: 'Customer with this phone number already exists' }, { status: 400 });
                }
            }

            updateData.phoneNumber = phoneNumber || null;
            updateData.phoneSearchKey = phoneNumber || null;
        }
        try {
            if (creditLimit !== undefined) {
                const vendorDoc = await db.collection('vendors').doc(user.sub).get();
                updateData.creditLimit = parseCreditLimit(creditLimit, String(vendorDoc.get('currency') || 'INR'));
            }
            if (body?.dueDate !== undefined) updateData.dueDate = parseDueDate(body.dueDate);
            Object.assign(updateData, parseTaxIdentity(body ?? {}));
        } catch (e) {
            if (e instanceof TransactionInputError) return NextResponse.json({ error: e.message }, { status: 400 });
            if (e instanceof GstInputError) return NextResponse.json({ error: e.message, field: e.field }, { status: 400 });
            throw e;
        }

        await customerRef.update(updateData);

        const updatedDoc = await customerRef.get();
        return NextResponse.json(updatedDoc.data());
    } catch (error) {
        console.error('Update customer error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function DELETE(
    req: Request,
    { params }: { params: Promise<{ id: string }> }
) {
    try {
        const { id } = await params;
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const customerRef = vendorRef.collection('customers').doc(id);

        // Ledger vendors: the ledger keeps the customer's history forever, so a
        // customer may only be removed once they owe nothing. Check and delete
        // the customer doc in one transaction so a credit can't land in between.
        const vendorSnap = await vendorRef.get();
        if (vendorLedgerLocked(vendorSnap.data())) {
            const outcome = await db.runTransaction(async (t) => {
                const [v, c] = await Promise.all([t.get(vendorRef), t.get(customerRef)]);
                if (!c.exists) return 'NOT_FOUND' as const;
                if (vendorLedgerLocked(v.data()) && Number(c.get('balance') || 0) !== 0) return 'HAS_BALANCE' as const;
                t.delete(customerRef);
                t.update(vendorRef, { totalCustomers: FieldValue.increment(-1) });
                return 'DELETED' as const;
            });
            if (outcome === 'NOT_FOUND') {
                return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
            }
            if (outcome === 'HAS_BALANCE') {
                return NextResponse.json(
                    { error: 'This customer still has a balance. Record a payment or settle it before deleting.' },
                    { status: 409 }
                );
            }
            // Transaction docs are display copies; the ledger holds the record.
            const txs = await customerRef.collection('transactions').listDocuments();
            for (let i = 0; i < txs.length; i += 400) {
                const b = db.batch();
                txs.slice(i, i + 400).forEach(r => b.delete(r));
                await b.commit();
            }
            return new NextResponse(null, { status: 204 });
        }

        // Same rule as ledger vendors: never silently drop money someone owes (or has paid in advance).
        const customerSnap = await customerRef.get();
        if (!customerSnap.exists) {
            return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
        }
        if (Math.round(Number(customerSnap.get('balance') || 0) * 100) !== 0) {
            return NextResponse.json(
                { error: 'This customer still has a balance. Record a payment or settle it before deleting.' },
                { status: 409 }
            );
        }

        // Their entries live in two places: under the customer and the vendor-wide copy.
        const [own, mirror] = await Promise.all([
            customerRef.collection('transactions').listDocuments(),
            vendorRef.collection('transactions').where('customerId', '==', id).get(),
        ]);
        const refs = [...own, ...mirror.docs.map((d) => d.ref)];
        for (let i = 0; i < refs.length; i += 400) {
            const b = db.batch();
            refs.slice(i, i + 400).forEach((r) => b.delete(r));
            await b.commit();
        }
        await db.runTransaction(async (t) => {
            const c = await t.get(customerRef);
            if (!c.exists) return;
            t.delete(customerRef);
            t.update(vendorRef, { totalCustomers: FieldValue.increment(-1) });
        });

        return new NextResponse(null, { status: 204 });
    } catch (error) {
        console.error('Delete customer error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

