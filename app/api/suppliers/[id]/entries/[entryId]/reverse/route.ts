import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { reversePartyEntry } from '@/lib/ledger/party-entries';

export const dynamic = 'force-dynamic';

/** Undo a supplier entry by posting its reversal. Body: { reason? }. Idempotent. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string; entryId: string }> }) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id, entryId } = await params;
        let body: any = {};
        try { body = await req.json(); } catch { /* empty body */ }
        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const vendor = await vendorRef.get();
        if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const out = await reversePartyEntry({
            db, vendorRef, kind: 'supplier', partyId: id, entryId,
            reason: body?.reason, timeZone: vendor.get('timezone') || vendor.get('timeZone'),
            currency: String(vendor.get('currency') || 'INR').toUpperCase(),
        });
        if ('error' in out) return NextResponse.json({ error: out.error }, { status: out.status });
        return NextResponse.json(serializeFirestoreData(out.entry), { status: out.status });
    } catch (error) {
        console.error('Reverse supplier entry error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
