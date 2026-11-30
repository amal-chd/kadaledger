import { NextResponse } from 'next/server';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { presentItem, qtyNumber, validateItemInput } from '@/lib/inventory/items';
import { badJson, inputError, readJson, serverError, vendorContext } from '@/lib/inventory/http';

export const dynamic = 'force-dynamic';
type P = { params: Promise<{ id: string }> };

/** Item with its latest 200 stock movements (newest first). */
export async function GET(_req: Request, { params }: P) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const { id } = await params;
        const doc = await ctx.vendorRef.collection('items').doc(id).get();
        if (!doc.exists) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
        const moves = await ctx.vendorRef.collection('stock_movements').where('itemId', '==', id).get();
        const movements = moves.docs
            .map((d) => d.data())
            .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis())
            .slice(0, 200)
            .map((m) => ({ ...m, quantity: qtyNumber(BigInt(m.qtyMilli)), balance: qtyNumber(BigInt(m.balanceMilli ?? 0)) }));
        return NextResponse.json(serializeFirestoreData({ ...presentItem(doc.data()!), movements }));
    } catch (e) {
        return serverError('Get item', e);
    }
}

/**
 * Edit item details. Stock can't be set here — use POST /stock so every
 * change leaves a movement. Items are archived, never deleted, because past
 * invoices refer to them.
 */
export async function PATCH(req: Request, { params }: P) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const { id } = await params;
        const body = await readJson(req);
        if (!body) return badJson();
        if (body.stock !== undefined || body.stockMilli !== undefined) {
            return NextResponse.json({ error: 'Change stock with a stock adjustment, not by editing the item', field: 'stock' }, { status: 400 });
        }
        let fields: Record<string, unknown>;
        try {
            fields = validateItemInput(body, ctx.currency, true);
        } catch (e) {
            const r = inputError(e);
            if (r) return r;
            throw e;
        }
        const ref = ctx.vendorRef.collection('items').doc(id);
        const updated = await ctx.db.runTransaction(async (t) => {
            const doc = await t.get(ref);
            if (!doc.exists) return null;
            if (fields.trackStock === false && Number(doc.get('stockMilli') || 0) !== 0) {
                throw Object.assign(new Error('stock'), { http: 409 });
            }
            const next = { ...doc.data()!, ...fields, updatedAt: new Date() };
            t.set(ref, next);
            return next;
        }).catch((e) => {
            if (e?.http === 409) return 'stock' as const;
            throw e;
        });
        if (updated === 'stock') return NextResponse.json({ error: 'Bring stock to zero before marking this item as a service' }, { status: 409 });
        if (!updated) return NextResponse.json({ error: 'Item not found' }, { status: 404 });
        return NextResponse.json(serializeFirestoreData(presentItem(updated)));
    } catch (e) {
        return serverError('Update item', e);
    }
}
