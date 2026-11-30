import { NextResponse } from 'next/server';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { serverError, vendorContext } from '@/lib/inventory/http';

export const dynamic = 'force-dynamic';

/** One invoice, as issued (seller/buyer details are a snapshot from issue time). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const { id } = await params;
        const doc = await ctx.vendorRef.collection('invoices').doc(id).get();
        if (!doc.exists) return NextResponse.json({ error: 'Invoice not found' }, { status: 404 });
        return NextResponse.json(serializeFirestoreData(doc.data()));
    } catch (e) {
        return serverError('Get invoice', e);
    }
}
