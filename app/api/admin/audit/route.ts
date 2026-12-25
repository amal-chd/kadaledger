import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { adminGuard } from '@/lib/admin-auth';

export const dynamic = 'force-dynamic';

/** What admins changed, newest first. */
export async function GET(req: Request) {
    const denied = adminGuard(req);
    if (denied) return denied;
    try {
        const { searchParams } = new URL(req.url);
        const limit = Math.min(200, Math.max(1, Number(searchParams.get('limit')) || 100));
        const db = firebaseAdmin.firestore();
        const snapshot = await db.collection('admin_audit').orderBy('createdAt', 'desc').limit(limit).get();
        const ids = new Set<string>();
        for (const doc of snapshot.docs) {
            const a = doc.data();
            if (typeof a.vendorId === 'string') ids.add(a.vendorId);
            for (const id of Array.isArray(a.vendorIds) ? a.vendorIds.slice(0, 3) : []) if (typeof id === 'string') ids.add(id);
        }
        const refs = [...ids].filter(id => id && !id.includes('/')).map(id => db.collection('vendors').doc(id));
        const docs = refs.length ? await db.getAll(...refs) : [];
        const names = new Map(docs.map(doc => [doc.id, doc.exists ? String(doc.get('businessName') || 'Unnamed shop') : 'Deleted shop']));
        return NextResponse.json(serializeFirestoreData(snapshot.docs.map(doc => {
            const a = doc.data();
            return {
                id: doc.id, ...a,
                vendorName: a.vendorId ? names.get(a.vendorId) ?? null : null,
                vendorNames: Array.isArray(a.vendorIds) ? a.vendorIds.slice(0, 3).map((id: string) => names.get(id) ?? id) : null,
            };
        })));
    } catch (error) {
        console.error('Admin audit error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
