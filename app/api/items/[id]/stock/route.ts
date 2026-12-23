import { NextResponse } from 'next/server';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { isOutward, MANUAL_MOVEMENT_TYPES, type MovementType, parseQtyMilli, presentItem, qtyNumber } from '@/lib/inventory/items';
import { badJson, inputError, readJson, serverError, vendorContext } from '@/lib/inventory/http';
import { normalizeIdempotencyKey } from '@/lib/ledger/legacy-transaction-input';

export const dynamic = 'force-dynamic';

/**
 * Record stock in or out: PURCHASE (stock received), ADJUST_IN, ADJUST_OUT
 * (damage, theft, count correction — a note is required). Stock can't go
 * below zero. Idempotent with Idempotency-Key.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const { id } = await params;
        const body = await readJson(req);
        if (!body) return badJson();
        const type = String(body.type ?? '').toUpperCase() as MovementType;
        if (!MANUAL_MOVEMENT_TYPES.includes(type)) {
            return NextResponse.json({ error: 'type must be PURCHASE, ADJUST_IN or ADJUST_OUT', field: 'type' }, { status: 400 });
        }
        let qty: bigint, key: string | null;
        try {
            qty = parseQtyMilli(body.quantity);
            key = normalizeIdempotencyKey(req.headers.get('idempotency-key'));
        } catch (e) {
            const r = inputError(e);
            if (r) return r;
            return NextResponse.json({ error: (e as Error).message }, { status: 400 });
        }
        const note = String(body.note ?? '').trim().slice(0, 200);
        if (type !== 'PURCHASE' && !note) {
            return NextResponse.json({ error: 'Add a reason for the adjustment (e.g. damaged, count correction)', field: 'note' }, { status: 400 });
        }

        const itemRef = ctx.vendorRef.collection('items').doc(id);
        const moves = ctx.vendorRef.collection('stock_movements');
        const moveRef = key ? moves.doc(`mv_${key}`) : moves.doc();
        const result = await ctx.db.runTransaction(async (t) => {
            const [item, existing] = await Promise.all([t.get(itemRef), t.get(moveRef)]);
            if (!item.exists) return { status: 404 as const, error: 'Item not found' };
            if (existing.exists) {
                const m = existing.data()!;
                return m.itemId === id && m.type === type && Math.abs(m.qtyMilli) === Number(qty) && (!note || m.note === note)
                    ? { status: 200 as const, item: item.data()!, movement: m }
                    : { status: 409 as const, error: 'Idempotency key was already used for a different stock change' };
            }
            if (item.get('trackStock') === false) return { status: 409 as const, error: 'This item is a service and has no stock' };
            const current = BigInt(item.get('stockMilli') ?? 0);
            const delta = isOutward(type) ? -qty : qty;
            const next = current + delta;
            if (next > BigInt(Number.MAX_SAFE_INTEGER)) return { status: 400 as const, error: 'Stock exceeds the supported range' };
            if (next < 0n) return { status: 409 as const, error: `Only ${qtyNumber(current)} ${item.get('unit') || ''} in stock`.trim() };
            const now = new Date();
            const movement = { id: moveRef.id, itemId: id, type, qtyMilli: Number(delta), balanceMilli: Number(next), note: note || null, date: now, createdAt: now };
            t.create(moveRef, movement);
            t.update(itemRef, { stockMilli: Number(next), updatedAt: now });
            return { status: 201 as const, item: { ...item.data()!, stockMilli: Number(next) }, movement };
        });
        if ('error' in result) return NextResponse.json({ error: result.error }, { status: result.status });
        return NextResponse.json(serializeFirestoreData({ item: presentItem(result.item), movement: result.movement }), { status: result.status });
    } catch (e) {
        return serverError('Stock movement', e);
    }
}
