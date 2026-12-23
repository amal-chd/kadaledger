import { partyMoney } from '@/lib/ledger/balances';
import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { parseDueDate, TransactionInputError } from '@/lib/ledger/party-entries';

export const dynamic = 'force-dynamic';

const MAX_ENTRIES = 2000;

/** Supplier with its entries (newest first). `?limit=` up to 2000 (default 50). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id } = await params;
        if (!id || id.includes('/')) return NextResponse.json({ error: 'Invalid supplier' }, { status: 400 });
        const limit = Math.min(Math.max(Number(new URL(req.url).searchParams.get('limit')) || 50, 1), MAX_ENTRIES);
        const ref = firebaseAdmin.firestore().collection('vendors').doc(user.sub).collection('suppliers').doc(id);
        const [doc, entries] = await Promise.all([ref.get(), ref.collection('entries').orderBy('date', 'desc').limit(limit).get()]);
        if (!doc.exists || doc.get('archived')) return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
        return NextResponse.json(serializeFirestoreData({ ...doc.data(), entries: entries.docs.map(d => d.data()), hasMore: entries.size === limit }));
    } catch (error) {
        console.error('Fetch supplier error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

/** Edit name / phone / due date. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id } = await params;
        if (!id || id.includes('/')) return NextResponse.json({ error: 'Invalid supplier' }, { status: 400 });
        let body: any;
        try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }
        const update: Record<string, unknown> = { updatedAt: new Date() };
        if (body?.name !== undefined) {
            const name = String(body.name ?? '').trim();
            if (!name || name.length > 120) return NextResponse.json({ error: 'Name must be 1-120 characters' }, { status: 400 });
            update.name = name;
        }
        if (body?.phoneNumber !== undefined) update.phoneNumber = String(body.phoneNumber ?? '').replace(/[^\d+]/g, '').slice(0, 20) || null;
        try {
            if (body?.dueDate !== undefined) update.dueDate = parseDueDate(body.dueDate);
        } catch (e) {
            if (e instanceof TransactionInputError) return NextResponse.json({ error: e.message }, { status: 400 });
            throw e;
        }
        const ref = firebaseAdmin.firestore().collection('vendors').doc(user.sub).collection('suppliers').doc(id);
        const result = await ref.firestore.runTransaction(async tx => {
            const current = await tx.get(ref);
            if (!current.exists || current.get('archived')) return null;
            tx.update(ref, update);
            return { ...current.data(), ...update };
        });
        if (!result) return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
        return NextResponse.json(serializeFirestoreData(result));
    } catch (error) {
        console.error('Update supplier error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

/** Delete only when nothing is owed; history is kept with the entries. */
export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id } = await params;
        if (!id || id.includes('/')) return NextResponse.json({ error: 'Invalid supplier' }, { status: 400 });
        const db = firebaseAdmin.firestore();
        const ref = db.collection('vendors').doc(user.sub).collection('suppliers').doc(id);
        const outcome = await db.runTransaction(async (t) => {
            const s = await t.get(ref);
            if (!s.exists || s.get('archived')) return 404;
            if (!partyMoney(s.data()!, s.get('currency') || (await t.get(ref.parent.parent!)).get('currency') || 'INR', true).isZero()) return 409;
            const entries = await t.get(ref.collection('entries').limit(1));
            if (entries.empty) t.delete(ref);
            else {
                // A missing parent leaves its entries out of subtree backups.
                const now = new Date();
                t.set(ref, {
                    id, businessId: user.sub, name: 'Removed supplier', archived: true, archivedAt: now,
                    currentPayable: 0, currentPayableMinor: '0', updatedAt: now,
                });
            }
            return 204;
        });
        if (outcome === 404) return NextResponse.json({ error: 'Supplier not found' }, { status: 404 });
        if (outcome === 409) return NextResponse.json({ error: 'Settle the supplier balance or advance before deleting.' }, { status: 409 });
        return new NextResponse(null, { status: 204 });
    } catch (error) {
        console.error('Delete supplier error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
