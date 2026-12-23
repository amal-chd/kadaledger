import { moveBalance, sameEntry } from '@/lib/ledger/balances';
import { FieldValue } from 'firebase-admin/firestore';
import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';
import { validateLegacyTransactionInput, TransactionInputError } from '@/lib/ledger/legacy-transaction-input';
import { buildKhataOutboxEvent, customerRequiresOutbox } from '@/lib/ledger/outbox';

export const dynamic = 'force-dynamic';

// GET: Fetch recent transactions
export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(req.url);
        const customerId = searchParams.get('customerId');
        const limit = Number(searchParams.get('limit') ?? (customerId ? 50 : 100));
        if (customerId?.includes('/') || !Number.isInteger(limit) || limit < 1 || limit > 100) {
            return NextResponse.json({ error: 'Use a valid customer and a limit of 1 to 100' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();

        if (customerId) {
            // Fetch transactions for a specific customer
            const transactionsSnapshot = await db
                .collection('vendors')
                .doc(user.sub)
                .collection('customers')
                .doc(customerId)
                .collection('transactions')
                .orderBy('date', 'desc')
                .limit(limit)
                .get();

            const customerDoc = await db
                .collection('vendors')
                .doc(user.sub)
                .collection('customers')
                .doc(customerId)
                .get();

            const customerData = customerDoc.exists ? customerDoc.data() : null;
            const customer = customerData ? {
                id: customerId,
                name: customerData.name ?? null,
                phoneNumber: customerData.phoneNumber
            } : null;

            const transactions = transactionsSnapshot.docs.map(doc => {
                const data = doc.data();
                if (!data.customer) {
                    data.customer = customer;
                }
                return data;
            });
            return NextResponse.json(serializeFirestoreData(transactions));
        } else {
            // Fetch all recent transactions from vendor's transactions collection
            const transactionsSnapshot = await db
                .collection('vendors')
                .doc(user.sub)
                .collection('transactions')
                .orderBy('date', 'desc')
                .limit(limit)
                .get();

            // Most entries already carry a snapshot. Batch only the missing identities.
            const rows = transactionsSnapshot.docs.map(doc => doc.data());
            const ids = [...new Set(rows.filter(row => !row.customer && !row.customerRemoved)
                .map(row => row.customerId).filter(id => typeof id === 'string' && id && !id.includes('/')))];
            const customers = db.collection('vendors').doc(user.sub).collection('customers');
            const docs = ids.length ? await db.getAll(...ids.map(id => customers.doc(id)), { fieldMask: ['name', 'phoneNumber'] }) : [];
            const byId = new Map(docs.filter(d => d.exists).map(d => [d.id, {
                id: d.id, name: d.get('name') ?? null, phoneNumber: d.get('phoneNumber') ?? null,
            }]));
            const transactions = rows.map(row => row.customerRemoved ? { ...row, customer: null } : row.customer || !byId.has(row.customerId)
                ? row : { ...row, customer: byId.get(row.customerId) });
            return NextResponse.json(serializeFirestoreData(transactions));
        }
    } catch (error) {
        console.error('Fetch transactions error:', error);

        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

// POST: Add a new transaction (Credit or Payment)
//
// Send an `Idempotency-Key` header (or body.idempotencyKey) generated once per
// user action on the client; retries with the same key return the original
// transaction instead of posting it twice.
export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        let body: unknown;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(user.sub);
        const vendorSnap = await vendorRef.get();
        if (!vendorSnap.exists) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vendorData = vendorSnap.data() || {};
        const currency = String(vendorData.currency || 'INR').toUpperCase();
        let input;
        try {
            input = validateLegacyTransactionInput(body, {
                currency,
                idempotencyHeader: req.headers.get('idempotency-key'),
            });
        } catch (e) {
            if (e instanceof TransactionInputError) {
                return NextResponse.json({ error: e.message }, { status: 400 });
            }
            throw e;
        }

        const customerRef = vendorRef.collection('customers').doc(input.customerId);
        const transactionRef = input.idempotencyKey
            ? customerRef.collection('transactions').doc(input.idempotencyKey)
            : customerRef.collection('transactions').doc();
        const vendorTransactionRef = vendorRef.collection('transactions').doc(transactionRef.id);

        const result = await db.runTransaction(async (t) => {
            const [customerDoc, existing, mirror] = await Promise.all([
                t.get(customerRef),
                input.idempotencyKey ? t.get(transactionRef) : Promise.resolve(null),
                input.idempotencyKey ? t.get(vendorTransactionRef) : Promise.resolve(null),
            ]);

            if (!customerDoc.exists) {
                return { status: 404 as const };
            }
            if (mirror?.exists && (mirror.get('customerId') !== input.customerId || !existing?.exists)) {
                return { status: 409 as const };
            }
            if (existing?.exists && (!mirror?.exists || ['type', 'amount', 'amountMinor', 'reversedBy', 'reversalOf']
                .some(field => mirror.get(field) !== existing.get(field)))) {
                return { status: 409 as const };
            }
            if (existing?.exists) {
                const prior = existing.data()!;
                // Same key re-used for a different payload is a client bug, not a retry.
                if (!sameEntry(prior, input, currency, (body as { date?: unknown }).date)) {
                    return { status: 409 as const };
                }
                return { status: 200 as const, transaction: prior };
            }

            const customerData = customerDoc.data()!;
            const transaction = {
                id: transactionRef.id,
                vendorId: user.sub,
                customerId: input.customerId,
                type: input.type,
                amount: input.amountNumber,
                amountMinor: input.amountMinor.toString(),
                description: input.description,
                date: input.date,
                // Legacy semantics: createdAt mirrors the entry date (existing
                // screens sort on it). recordedAt is the server write time.
                createdAt: input.date,
                recordedAt: new Date(),
                customer: {
                    id: input.customerId,
                    name: customerData.name ?? null,
                    phoneNumber: customerData.phoneNumber ?? null, // Firestore rejects undefined
                },
            };

            t.create(transactionRef, transaction);
            t.create(vendorTransactionRef, transaction);
            t.update(customerRef, {
                ...moveBalance(customerData, currency, input.type === 'CREDIT' ? input.amountMinor : -input.amountMinor),
                updatedAt: new Date(),
            });
            t.update(vendorRef, {
                totalPending: FieldValue.increment(input.balanceChange),
            });
            // customer.ledgerTracked is read in THIS transaction, so a cutover snapshot
            // (which sets it) is either entirely before or entirely after this write.
            if (customerRequiresOutbox(customerData)) {
                // Same transaction as the Khata write: the ledger event exists iff the transaction does.
                t.create(
                    vendorRef.collection('ledger_outbox').doc(transactionRef.id),
                    buildKhataOutboxEvent({
                        businessId: user.sub,
                        transactionId: transactionRef.id,
                        customerId: input.customerId,
                        type: input.type,
                        amountMinor: input.amountMinor,
                        currency,
                        date: input.date,
                        timeZone: vendorData.timezone || vendorData.timeZone || 'Asia/Kolkata',
                    })
                );
            }
            return { status: 201 as const, transaction };
        });

        if (result.status === 404) {
            return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
        }
        if (result.status === 409) {
            return NextResponse.json(
                { error: 'Idempotency key was already used for a different transaction' },
                { status: 409 }
            );
        }
        return NextResponse.json(serializeFirestoreData(result.transaction), { status: result.status });
    } catch (error) {
        console.error('Add transaction error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
