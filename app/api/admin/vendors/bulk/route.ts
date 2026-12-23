import { suspended } from '@/lib/vendor-session';
import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/jwt-secret';
import { firebaseAdmin } from '@/lib/firebase-admin';
import jwt from 'jsonwebtoken';
import { normalizePlanType, adminGrant, ADMIN_PLAN_TYPES } from '@/lib/admin-plans';


async function verifyAdmin(req: Request) {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) return false;

    try {
        const token = authHeader.split(' ')[1];
        const decoded: any = jwt.verify(token, getJwtSecret());
        return decoded.role === 'ADMIN';
    } catch {
        return false;
    }
}

export async function PATCH(req: Request) {
    try {
        if (!await verifyAdmin(req)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json().catch(() => null);
        const vendorIds: string[] = Array.isArray(body?.vendorIds) ? body.vendorIds : [];
        const action = String(body?.action || '').toUpperCase();
        const value = body?.value;
        if (!vendorIds.length || vendorIds.length > 400 || new Set(vendorIds).size !== vendorIds.length ||
            vendorIds.some(id => typeof id !== 'string' || !id.trim() || id.includes('/') || id === 'admin')) {
            return NextResponse.json({ error: 'Select 1 to 400 distinct vendors' }, { status: 400 });
        }
        if (!(action === 'SET_PLAN' && ADMIN_PLAN_TYPES.includes(value)) &&
            !(action === 'SET_STATUS' && ['ACTIVE', 'SUSPENDED'].includes(value))) {
            return NextResponse.json({ error: 'Unknown action, plan or status' }, { status: 400 });
        }
        const db = firebaseAdmin.firestore();
        const now = new Date();
        const saved = await db.runTransaction(async tx => {
            const vendors = await tx.getAll(...vendorIds.map(id => db.collection('vendors').doc(id)));
            if (vendors.some(v => !v.exists)) return false;
            for (const v of vendors) {
                if (action === 'SET_PLAN') {
                    const grant = adminGrant(normalizePlanType(value), now);
                    const status = suspended(v.data()!) ? 'SUSPENDED' : 'ACTIVE';
                    tx.update(v.ref, { ...grant, planStatus: status, subscription: { ...grant.subscription, status }, updatedAt: now });
                } else {
                    tx.update(v.ref, { planStatus: value, 'subscription.status': value, accessSuspended: value === 'SUSPENDED',
                        ...(value === 'SUSPENDED' ? { sessionVersion: (v.get('sessionVersion') ?? 0) + 1 } : {}), updatedAt: now });
                }
            }
            tx.create(db.collection('admin_audit').doc(), { vendorIds, action, value, createdAt: now });
            return true;
        });
        if (!saved) return NextResponse.json({ error: 'Vendor list changed. Reload before updating.' }, { status: 409 });
        return NextResponse.json({
            success: true,
            updated: vendorIds.length,
            action
        });
    } catch (error) {
        console.error('Bulk vendor update error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
