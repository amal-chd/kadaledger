import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/** Removes an expense from lists and totals. The record is kept, marked deleted. */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id } = await params;
        if (!id || id.includes('/') || id.length > 128) return NextResponse.json({ error: 'Not found' }, { status: 404 });
        const db = firebaseAdmin.firestore();
        const ref = db.collection('vendors').doc(user.sub).collection('expenses').doc(id);
        const found = await db.runTransaction(async (t) => {
            const d = await t.get(ref);
            if (!d.exists) return false;
            if (!d.get('deletedAt')) t.update(ref, { deletedAt: new Date() });
            return true;
        });
        if (!found) return NextResponse.json({ error: 'Expense not found' }, { status: 404 });
        return NextResponse.json({ ok: true });
    } catch (error) {
        console.error('Delete expense error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
