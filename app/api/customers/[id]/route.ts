import { FieldValue } from 'firebase-admin/firestore';
import { GstInputError, parseTaxIdentity } from '@/lib/gst/gst';
import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { partyMoney } from '@/lib/ledger/balances';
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
        if (!id || id.includes('/')) return NextResponse.json({ error: 'Invalid customer' }, { status: 400 });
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
        if (!id || id.includes('/')) return NextResponse.json({ error: 'Invalid customer' }, { status: 400 });
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => null);
        if (!body || typeof body !== 'object') return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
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
            if (rawPhoneNumber && !phoneNumber) return NextResponse.json({ error: 'Enter a valid phone number' }, { status: 400 });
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

        if (name && name.length > 120) return NextResponse.json({ error: 'Name must be at most 120 characters' }, { status: 400 });
        const result = await db.runTransaction(async t => {
            const current = await t.get(customerRef);
            if (!current.exists) return { error: 'Customer not found', status: 404 };
            if ((name !== undefined || phoneNumber !== undefined) &&
                !(name ?? current.get('name')) && !(phoneNumber === undefined ? current.get('phoneNumber') : phoneNumber)) {
                return { error: 'Keep a name or a phone number', status: 400 };
            }
            if (phoneNumber) {
                const matches = await t.get(customerRef.parent.where('phoneSearchKey', '==', phoneNumber).limit(2));
                if (matches.docs.some(doc => doc.id !== id)) return { error: 'Customer with this phone number already exists', status: 409 };
            }
            t.update(customerRef, updateData);
            return { data: { ...current.data(), ...updateData } };
        });
        if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json(serializeFirestoreData(result.data));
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
        if (!id || id.includes('/')) return NextResponse.json({ error: 'Invalid customer' }, { status: 400 });
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const customerRef = vendorRef.collection('customers').doc(id);

        // Keep the business history used by reports and the outbox. Remove only the
        // party and redundant display copies, under the same lock as the zero check.
        const vendor = await vendorRef.get();
        if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const currency = vendor.get('currency') || 'INR';
        const outcome = await db.runTransaction(async t => {
            const customer = await t.get(customerRef);
            if (!customer.exists) return { status: 404, error: 'Customer not found' };
            if (!partyMoney(customer.data()!, currency).isZero()) {
                return { status: 409, error: 'Settle the outstanding balance or advance before removing this customer.' };
            }
            const [own, copies] = await Promise.all([
                t.get(customerRef.collection('transactions').limit(221)),
                t.get(vendorRef.collection('transactions').where('customerId', '==', id).limit(221)),
            ]);
            if (own.size > 220 || copies.size > 220) {
                return { status: 409, error: 'This customer has a long history. Contact support for a safe archive.' };
            }
            const mirror = new Map(copies.docs.map(doc => [doc.id, doc]));
            if (own.size !== copies.size || own.docs.some(doc => {
                const copy = mirror.get(doc.id);
                return !copy || copy.get('type') !== doc.get('type') || copy.get('amount') !== doc.get('amount') ||
                    copy.get('amountMinor') !== doc.get('amountMinor') || copy.get('reversedBy') !== doc.get('reversedBy') ||
                    copy.get('reversalOf') !== doc.get('reversalOf');
            })) return { status: 409, error: 'Reconcile this customer’s history before removing them.' };

            const removedAt = new Date();
            for (const copy of copies.docs) t.update(copy.ref, { customer: null, customerRemoved: true, customerRemovedAt: removedAt });
            for (const entry of own.docs) t.delete(entry.ref);
            t.delete(customerRef);
            t.update(vendorRef, { totalCustomers: FieldValue.increment(-1) });
            return null;
        });
        if (outcome) return NextResponse.json({ error: outcome.error }, { status: outcome.status });
        return new NextResponse(null, { status: 204 });
    } catch (error) {
        console.error('Delete customer error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

