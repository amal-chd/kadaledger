import { NextResponse } from 'next/server';
import { getJwtSecret } from '@/lib/jwt-secret';
import { firebaseAdmin, isUsingFirestoreEmulator } from '@/lib/firebase-admin';
import jwt from 'jsonwebtoken';
import { serializeFirestoreData } from '@/lib/firestore-utils';


function getDefaults() {
    return {
        maintenanceMode: false,
        maintenanceMessage: 'System maintenance in progress. Please try again later.',
        supportEmail: 'admin@kadaledger.com',
        campaignsEnabled: true,
        updatedAt: new Date(),
    };
}

async function verifyAdmin(req: Request) {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader?.startsWith('Bearer ')) {
        return { ok: false, status: 401 as const, error: 'Unauthorized' };
    }

    const token = authHeader.split(' ')[1];
    try {
        const payload: any = jwt.verify(token, getJwtSecret());
        if (payload.role !== 'ADMIN') {
            return { ok: false, status: 403 as const, error: 'Forbidden' };
        }
        return { ok: true };
    } catch {
        return { ok: false, status: 401 as const, error: 'Invalid token' };
    }
}

export async function GET(req: Request) {
    const auth = await verifyAdmin(req);
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    try {
        const db = firebaseAdmin.firestore();
        const ref = db.collection('admin').doc('settings');
        const snap = await ref.get();

        if (!snap.exists) {
            const defaults = getDefaults();
            await ref.set(defaults);
            return NextResponse.json(serializeFirestoreData({ ...defaults, dataSource: isUsingFirestoreEmulator() ? 'emulator' : 'firestore' }));
        }

        return NextResponse.json(serializeFirestoreData({ ...getDefaults(), ...snap.data(), dataSource: isUsingFirestoreEmulator() ? 'emulator' : 'firestore' }));
    } catch (error) {
        console.error('Admin settings fetch error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function PATCH(req: Request) {
    const auth = await verifyAdmin(req);
    if (!auth.ok) {
        return NextResponse.json({ error: auth.error }, { status: auth.status });
    }

    try {
        const body = await req.json().catch(() => null);
        if (!body || typeof body !== 'object' || Array.isArray(body)) {
            return NextResponse.json({ error: 'Invalid settings' }, { status: 400 });
        }
        // Only known settings, with their types. Anything else is refused, not stored.
        const fields: Record<string, (v: unknown) => boolean> = {
            maintenanceMode: v => typeof v === 'boolean',
            campaignsEnabled: v => typeof v === 'boolean',
            maintenanceMessage: v => typeof v === 'string' && v.trim().length > 0 && v.length <= 300,
            adminName: v => typeof v === 'string' && v.trim().length > 0 && v.length <= 80,
            supportEmail: v => typeof v === 'string' && v.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v),
        };
        const updateData: Record<string, unknown> = {};
        for (const [key, value] of Object.entries(body)) {
            if (!fields[key]?.(value)) return NextResponse.json({ error: `Invalid setting: ${key}`, field: key }, { status: 400 });
            updateData[key] = typeof value === 'string' ? value.trim() : value;
        }
        if (!Object.keys(updateData).length) return NextResponse.json({ error: 'Nothing to update' }, { status: 400 });
        updateData.updatedAt = new Date();
        const db = firebaseAdmin.firestore();
        const ref = db.collection('admin').doc('settings');

        await ref.set(updateData, { merge: true });
        await db.collection('admin_audit').add({ action: 'UPDATE_SETTINGS', fields: Object.keys(updateData).filter(k => k !== 'updatedAt'),
            maintenanceMode: typeof updateData.maintenanceMode === 'boolean' ? updateData.maintenanceMode : null, createdAt: updateData.updatedAt });
        const updated = await ref.get();

        return NextResponse.json({ success: true, settings: serializeFirestoreData(updated.data() || {}) });
    } catch (error) {
        console.error('Admin settings update error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
