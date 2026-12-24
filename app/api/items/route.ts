import { NextResponse } from 'next/server';
import { planLimits, proRequired } from '@/lib/payments/limits';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { presentItem, parseQtyMilli, validateItemInput } from '@/lib/inventory/items';
import { badJson, inputError, readJson, serverError, vendorContext } from '@/lib/inventory/http';
import { normalizeIdempotencyKey } from '@/lib/ledger/legacy-transaction-input';

export const dynamic = 'force-dynamic';

/** Items (products and services). `?all=1` includes archived items. */
export async function GET(req: Request) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const all = new URL(req.url).searchParams.get('all') === '1';
        const snap = await ctx.vendorRef.collection('items').orderBy('nameLower').limit(2000).get();
        const items = snap.docs.map((d) => presentItem(d.data())).filter((i) => all || !i.archived);
        return NextResponse.json(serializeFirestoreData(items));
    } catch (e) {
        return serverError('List items', e);
    }
}

/**
 * Create an item. `openingStock` (optional) is recorded as an OPENING
 * movement in the same write. Send Idempotency-Key to make retries safe.
 */
export async function POST(req: Request) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const body = await readJson(req);
        if (!body) return badJson();
        let fields: Record<string, unknown>, opening: bigint, key: string | null;
        try {
            fields = validateItemInput(body, ctx.currency);
            opening = body.openingStock === undefined || body.openingStock === '' ? 0n : parseQtyMilli(body.openingStock, 'openingStock', true);
            key = normalizeIdempotencyKey(req.headers.get('idempotency-key'));
        } catch (e) {
            const r = inputError(e);
            if (r) return r;
            if (e instanceof Error && /Idempotency/i.test(e.message)) return NextResponse.json({ error: e.message }, { status: 400 });
            throw e;
        }
        if (opening > 0n && fields.trackStock === false) {
            return NextResponse.json({ error: 'Services do not carry stock', field: 'openingStock' }, { status: 400 });
        }
        const items = ctx.vendorRef.collection('items');
        const ref = key ? items.doc(`item_${key}`) : items.doc();
        const limits = planLimits(ctx.vendor.data()!);
        if (limits.limited && !(key && (await ref.get()).exists)) {
            const active = (await items.where('archived', '==', false).count().get()).data().count;
            if (active >= limits.items) return proRequired('items');
        }
        const now = new Date();
        const item = { id: ref.id, ...fields, stockMilli: Number(opening), archived: false, createdAt: now, updatedAt: now };

        const result = await ctx.db.runTransaction(async (t) => {
            const existing = await t.get(ref);
            if (existing.exists) return { status: 200 as const, item: existing.data()! };
            t.create(ref, item);
            if (opening > 0n) {
                t.create(ctx.vendorRef.collection('stock_movements').doc(`${ref.id}_opening`), {
                    id: `${ref.id}_opening`, itemId: ref.id, type: 'OPENING', qtyMilli: Number(opening),
                    balanceMilli: Number(opening), note: 'Opening stock', date: now, createdAt: now,
                });
            }
            return { status: 201 as const, item };
        });
        return NextResponse.json(serializeFirestoreData(presentItem(result.item)), { status: result.status });
    } catch (e) {
        return serverError('Create item', e);
    }
}
