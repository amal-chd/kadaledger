import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const suppliersSnap = await db
            .collection('vendors')
            .doc(user.sub)
            .collection('suppliers')
            .orderBy('updatedAt', 'desc')
            .get();

        const suppliers = suppliersSnap.docs.filter(doc => !doc.get('archived')).map(doc => doc.data());
        return NextResponse.json(serializeFirestoreData(suppliers));
    } catch (error) {
        console.error('Fetch suppliers error:', error);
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
        const name = typeof body?.name === 'string' ? body.name.trim() : '';
        const phoneNumber = typeof body?.phoneNumber === 'string' ? (body.phoneNumber.replace(/[^\d+]/g, '').slice(0, 20) || null) : null;
        const email = typeof body?.email === 'string' ? body.email.trim() : null;
        const taxId = typeof body?.taxId === 'string' ? body.taxId.trim() : null;

        if (!name) {
            return NextResponse.json({ error: 'Supplier company name is required' }, { status: 400 });
        }

        if (name.length > 120) {
            return NextResponse.json({ error: 'Name must be at most 120 characters' }, { status: 400 });
        }
        const db = firebaseAdmin.firestore();
        const vendorDoc = await db.collection('vendors').doc(user.sub).get();
        const supplierRef = db.collection('vendors').doc(user.sub).collection('suppliers').doc();
        const now = new Date();

        const newSupplier = {
            id: supplierRef.id,
            businessId: user.sub,
            name,
            phoneNumber,
            email,
            taxId,
            currentPayable: 0, currentPayableMinor: '0',
            // The business's currency (was hardcoded 'USD').
            currency: String(vendorDoc.get('currency') || 'INR').toUpperCase(),
            createdAt: now,
            updatedAt: now
        };

        await supplierRef.set(newSupplier);
        return NextResponse.json(newSupplier, { status: 201 });

    } catch (error) {
        console.error('Create supplier error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
