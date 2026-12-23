import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { businessTimeContext, getLocalDateKey } from '@/lib/time-context';
import { TransactionInputError } from '@/lib/ledger/legacy-transaction-input';
import { EXPENSE_CATEGORIES, EXPENSE_CATEGORY_LABELS, parseRange, summarizeExpenses, validateExpenseInput } from '@/lib/expenses/expenses';

export const dynamic = 'force-dynamic';

function serialize(d: FirebaseFirestore.DocumentData) {
    return {
        id: d.id,
        category: d.category,
        amount: d.amount,
        amountMinor: String(d.amountMinor),
        date: d.date,
        paymentMode: d.paymentMode,
        note: d.note ?? null,
        createdAt: d.createdAt instanceof Date ? d.createdAt.toISOString() : d.createdAt?.toDate?.().toISOString() ?? null,
    };
}

/** GET ?from=YYYY-MM-DD&to=YYYY-MM-DD → the period's expenses and totals. */
export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        const url = new URL(req.url);
        const today = getLocalDateKey(new Date(), businessTimeContext(req, user.timeZone));
        let range;
        try {
            range = parseRange(url.searchParams.get('from'), url.searchParams.get('to'), today);
        } catch (e) {
            if (e instanceof TransactionInputError) return NextResponse.json({ error: e.message }, { status: 400 });
            throw e;
        }
        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const [vendor, snap] = await Promise.all([
            vendorRef.get(),
            vendorRef.collection('expenses')
                .where('date', '>=', range.from)
                .where('date', '<=', range.to)
                .orderBy('date', 'desc')
                .get(),
        ]);
        const all = snap.docs.map((d) => d.data());
        // Newest day first (from the query); within a day, latest recorded first.
        const live = all.filter((d) => !d.deletedAt)
            .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        return NextResponse.json({
            from: range.from,
            to: range.to,
            currency: String(vendor.get('currency') || 'INR').toUpperCase(),
            categories: EXPENSE_CATEGORIES.map((c) => ({ code: c, label: EXPENSE_CATEGORY_LABELS[c] })),
            expenses: live.map(serialize),
            summary: summarizeExpenses(all.map((d) => ({
                id: String(d.id),
                category: String(d.category),
                amountMinor: String(d.amountMinor),
                date: String(d.date),
                deletedAt: d.deletedAt,
            }))),
        });
    } catch (error) {
        console.error('List expenses error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

/** POST { category, amount, date?, paymentMode?, note? } with an optional Idempotency-Key. */
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        let body: unknown;
        try { body = await req.json(); } catch { return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 }); }

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const vendor = await vendorRef.get();
        if (!vendor.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        let input;
        try {
            input = validateExpenseInput(body, {
                currency: String(vendor.get('currency') || 'INR').toUpperCase(),
                today: getLocalDateKey(new Date(), businessTimeContext(req, user.timeZone)),
                idempotencyHeader: req.headers.get('idempotency-key'),
            });
        } catch (e) {
            if (e instanceof TransactionInputError) return NextResponse.json({ error: e.message }, { status: 400 });
            throw e;
        }

        const col = vendorRef.collection('expenses');
        const ref = input.idempotencyKey ? col.doc(input.idempotencyKey) : col.doc();
        const result = await db.runTransaction(async (t) => {
            if (input.idempotencyKey) {
                const existing = await t.get(ref);
                if (existing.exists) {
                    const p = existing.data()!;
                    return String(p.amountMinor) === input.amountMinor.toString() && p.category === input.category &&
                        p.date === input.date && p.paymentMode === input.paymentMode && (p.note ?? null) === (input.note ?? null)
                        ? { status: 200 as const, doc: p }
                        : { status: 409 as const };
                }
            }
            const doc = {
                id: ref.id,
                vendorId: user.sub,
                category: input.category,
                amount: input.amount,
                amountMinor: input.amountMinor.toString(),
                date: input.date,
                paymentMode: input.paymentMode,
                note: input.note,
                createdAt: new Date(),
            };
            t.create(ref, doc);
            return { status: 201 as const, doc };
        });
        if (result.status === 409) {
            return NextResponse.json({ error: 'Idempotency key was already used for a different expense' }, { status: 409 });
        }
        return NextResponse.json(serialize(result.doc), { status: result.status });
    } catch (error) {
        console.error('Create expense error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
