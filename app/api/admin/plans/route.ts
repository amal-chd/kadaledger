import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/jwt-secret';
import { firebaseAdmin } from '@/lib/firebase-admin';
import jwt from 'jsonwebtoken';
import { SyncService } from '@/lib/sync-service';
import { ADMIN_PLAN_TYPES, normalizePlanType } from '@/lib/admin-plans';
import { serializeFirestoreData } from '@/lib/firestore-utils';


const defaults = [
    { id: 'FREE', name: 'FREE', price: 0, interval: 'free', isActive: true, description: 'Free starter plan', features: ['Basic ledger', 'Supports 1,000+ customers'] },
    { id: 'MONTHLY', name: 'MONTHLY', price: 149, interval: 'month', isActive: true, description: 'Monthly subscription', features: ['Unlimited customers', 'Collection follow-ups'] },
    { id: 'YEARLY', name: 'YEARLY', price: 1499, interval: 'year', isActive: true, description: 'Yearly subscription', features: ['Everything in monthly', 'Balance ageing'] },
    { id: 'LIFETIME', name: 'LIFETIME', price: 7999, interval: 'lifetime', isActive: true, description: 'One-time lifetime access', features: ['All features forever'] },
];

// Helper to verify Admin
async function verifyAdmin(req: Request) {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) return false;

    try {
        const token = authHeader.split(' ')[1];
        const decoded: any = jwt.verify(token, getJwtSecret());
        return decoded.role === 'ADMIN';
    } catch (error) {
        return false;
    }
}

export async function GET(req: Request) {
    if (!await verifyAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const db = firebaseAdmin.firestore();
        const saved = await db.collection('plans').get();
        const plans = defaults.map(plan => ({
            ...plan, ...saved.docs.find(doc => doc.id === plan.id)?.data(), id: plan.id, name: plan.name,
        }));
        return NextResponse.json(serializeFirestoreData(plans));
    } catch (error) {
        return NextResponse.json({ error: 'Failed to fetch plans' }, { status: 500 });
    }
}

export async function PUT(req: Request) {
    if (!await verifyAdmin(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    try {
        const body = await req.json();
        const { id, price, isActive, features, description } = body;

        if (!id) {
            return NextResponse.json({ error: 'Plan ID required' }, { status: 400 });
        }

        const normalizedId = normalizePlanType(id);
        if (!ADMIN_PLAN_TYPES.includes(id)) {
            return NextResponse.json({ error: 'Unsupported plan id' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        const planRef = db.collection('plans').doc(normalizedId);
        const planDoc = await planRef.get();

        const base = planDoc.exists ? planDoc.data() : { id: normalizedId, name: normalizedId };

        if (price !== undefined && (!Number.isFinite(Number(price)) || Number(price) < 0 ||
            (id === 'FREE' ? Number(price) !== 0 : Number(price) === 0))) {
            return NextResponse.json({ error: 'Invalid plan price' }, { status: 400 });
        }
        const updateData: any = planDoc.exists ? {} : { ...defaults.find(p => p.id === id), createdAt: new Date() };
        if (price !== undefined) updateData.price = Number(price);
        if (isActive !== undefined) updateData.isActive = isActive;
        if (features !== undefined) updateData.features = features;
        if (description !== undefined) updateData.description = description;
        updateData.id = normalizedId;
        updateData.name = normalizedId;
        updateData.updatedAt = new Date();

        await planRef.set(updateData, { merge: true });
        const updatedPlan = { ...base, ...updateData };

        // [SYNC] Create Snapshot of Active Plans for Clients
        const activePlansSnapshot = await db.collection('plans').where('isActive', '==', true).get();
        const allActivePlans = activePlansSnapshot.docs.map(doc => {
            const data = doc.data();
            return { name: data.name, price: data.price, interval: data.interval, id: data.id, features: data.features };
        });
        await SyncService.syncPricingPlans(allActivePlans);

        return NextResponse.json(updatedPlan);
    } catch (error) {
        return NextResponse.json({ error: 'Failed to update plan' }, { status: 500 });
    }
}
