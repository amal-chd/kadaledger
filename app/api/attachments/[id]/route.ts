import { sniffType, safeFileName } from '@/lib/attachments';
import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serverError, vendorContext } from '@/lib/inventory/http';

export const dynamic = 'force-dynamic';
type P = { params: Promise<{ id: string }> };

/** The file itself, for the signed-in business only. */
export async function GET(_req: Request, { params }: P) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const { id } = await params;
        if (!/^[a-f0-9]{32}$/.test(id)) return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
        const meta = await ctx.vendorRef.collection('attachments').doc(id).get();
        if (!meta.exists || meta.get('removedAt')) return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
        const path = `vendors/${ctx.vendorId}/attachments/${id}`;
        if (meta.get('path') !== path) return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
        const [buf] = await firebaseAdmin.storage().bucket().file(path).download();
        const type = sniffType(buf);
        if (!type) return NextResponse.json({ error: 'File type unavailable' }, { status: 415 });
        const name = encodeURIComponent(safeFileName(meta.get('name'), type)).replace(/'/g, '%27');
        return new NextResponse(new Uint8Array(buf), {
            headers: {
                'Content-Type': type,
                'Content-Length': String(buf.length),
                'Content-Disposition': `inline; filename*=UTF-8''${name}`,
                'Cache-Control': 'private, no-store',
                'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox",
            },
        });
    } catch (e) {
        return serverError('Download attachment', e);
    }
}

/**
 * Remove an attachment from its entry. The record and file are kept (marked
 * removed) so the audit trail shows what was attached and when it was removed.
 */
export async function DELETE(_req: Request, { params }: P) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const { id } = await params;
        if (!/^[a-f0-9]{32}$/.test(id)) return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
        const metaRef = ctx.vendorRef.collection('attachments').doc(id);
        const status = await ctx.db.runTransaction(async (t) => {
            const meta = await t.get(metaRef);
            if (!meta.exists) return 404;
            if (meta.get('removedAt')) return 204;
            const m = meta.data()!;
            if (![m.partyId, m.entryId].every(part => typeof part === 'string' && part && !part.includes('/'))) return 404;
            const partyRef = ctx.vendorRef.collection(m.kind === 'customer' ? 'customers' : 'suppliers').doc(m.partyId);
            const entryRef = partyRef.collection(m.kind === 'customer' ? 'transactions' : 'entries').doc(m.entryId);
            const vendorCopy = m.kind === 'customer' ? ctx.vendorRef.collection('transactions').doc(m.entryId) : null;
            const [e, vc] = await Promise.all([t.get(entryRef), vendorCopy ? t.get(vendorCopy) : Promise.resolve(null)]);
            const strip = (doc: FirebaseFirestore.DocumentSnapshot) => ((doc.get('attachments') as any[]) ?? []).filter((a) => a.id !== id);
            if (e.exists) t.update(entryRef, { attachments: strip(e) });
            if (vc?.exists) t.update(vendorCopy!, { attachments: strip(vc) });
            t.update(metaRef, { removedAt: new Date() });
            return 204;
        });
        if (status === 404) return NextResponse.json({ error: 'Attachment not found' }, { status: 404 });
        return new NextResponse(null, { status: 204 });
    } catch (e) {
        return serverError('Remove attachment', e);
    }
}
