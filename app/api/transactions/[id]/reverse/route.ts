import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { reversePartyEntry } from '@/lib/ledger/party-entries';

export const dynamic = 'force-dynamic';

/**
 * Undo a customer entry by posting its reversal (the opposite entry, same
 * amount). The original stays in the history, marked as reversed — nothing is
 * deleted or edited. Body: { customerId, reason? }. Idempotent.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const { id } = await params;
        let body: any = {};
        try { body = await req.json(); } catch { /* empty body */ }
        const customerId = typeof body?.customerId === 'string' ? body.customerId.trim() : '';
        if (!customerId || customerId.includes('/') || !id || id.includes('/')) {
            return NextResponse.json({ error: 'customerId and entry id are required' }, { status: 400 });
        }
        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const vendor = await vendorRef.get();
        if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        const out = await reversePartyEntry({
            db, vendorRef, kind: 'customer', partyId: customerId, entryId: id,
            reason: body?.reason, timeZone: vendor.get('timezone') || vendor.get('timeZone'),
            currency: String(vendor.get('currency') || 'INR').toUpperCase(),
        });
        if ('error' in out) return NextResponse.json({ error: out.error }, { status: out.status });
        return NextResponse.json(serializeFirestoreData(out.entry), { status: out.status });
    } catch (error) {
        console.error('Reverse entry error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
