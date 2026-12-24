import { FieldValue } from 'firebase-admin/firestore';
import { moveBalance } from '@/lib/ledger/balances';
import { validCollectionDate } from '@/lib/collections/overview';
import { NextResponse } from 'next/server';
import { currencyDecimals, minorToDecimalString } from '@/lib/accounting/money';
import { SYSTEM_ACCOUNT_CODES } from '@/lib/accounting/chart-of-accounts';
import { buildJournalOutboxEvent, customerRequiresOutbox } from '@/lib/ledger/outbox';
import { businessDate, type PostingRequest } from '@/lib/ledger/posting-rules';
import { normalizeIdempotencyKey } from '@/lib/ledger/legacy-transaction-input';
import { databaseUnavailableBody, firebaseAdmin, isDatabaseConfigured } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { invoiceUsageDoc, planLimits, proRequiredBody } from '@/lib/payments/limits';
import { buildInvoice, type ItemRef } from '@/lib/invoicing/build-invoice';
import { GstInputError, financialYear, formatInvoiceNumber } from '@/lib/gst/gst';
import { validateJournalEntry } from '@/lib/accounting/journal-engine';
import { serializeFirestoreData, stableJson, withoutUndefined } from '@/lib/firestore-utils';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const snap = await db
            .collection('vendors')
            .doc(user.sub)
            .collection('invoices')
            .orderBy('issueDate', 'desc')
            .limit(100)
            .get();

        const invoices: any[] = serializeFirestoreData(snap.docs.map(doc => doc.data()));
        // Newest first within a day too; invoice dates carry no time.
        invoices.sort((a, b) => String(b.issueDate).localeCompare(String(a.issueDate)) || String(b.createdAt ?? '').localeCompare(String(a.createdAt ?? '')));
        return NextResponse.json(invoices);
    } catch (error) {
        console.error('Fetch invoices error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

/**
 * Issue an invoice. One Firestore transaction writes:
 *   - the invoice, numbered consecutively per financial year (INV/26-27/0001);
 *   - a CREDIT entry in the customer's history and the balance increments;
 *   - a SALE stock movement and the new stock level for each stocked item
 *     (refused with 409 if stock would go below zero);
 *   - for a ledger-tracked customer, a JOURNAL outbox event (AR / Sales /
 *     CGST+SGST or IGST / round-off); otherwise the legacy Firestore journal.
 * GST tax invoices are issued when the business has a GSTIN and bills in INR
 * (see lib/invoicing/build-invoice.ts). Send Idempotency-Key for safe retries.
 */
export async function POST(req: Request) {
    try {
        if (!isDatabaseConfigured()) return NextResponse.json(databaseUnavailableBody(), { status: 503 });
        const user = await getJwtPayload();
        if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

        let body: any;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
        }
        const customerId = typeof body?.customerId === 'string' ? body.customerId.trim() : '';
        const lines = body?.lines;
        if (!customerId || customerId.includes('/') || !Array.isArray(lines) || lines.length === 0 || lines.length > 200) {
            return NextResponse.json({ error: 'Customer ID and 1-200 line items are required' }, { status: 400 });
        }

        let idempotencyKey: string | null;
        try {
            idempotencyKey = normalizeIdempotencyKey(req.headers.get('idempotency-key') ?? body.idempotencyKey);
        } catch (e: any) {
            return NextResponse.json({ error: e.message }, { status: 400 });
        }

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();
        const vendorRef = db.collection('vendors').doc(vendorId);
        const customerRef = vendorRef.collection('customers').doc(customerId);

        const [vendorDoc, customerSnap] = await Promise.all([vendorRef.get(), customerRef.get()]);
        if (!vendorDoc.exists) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        if (!customerSnap.exists) return NextResponse.json({ error: 'Customer not found' }, { status: 404 });
        const vendor = vendorDoc.data()!;
        const currency = String(vendor.currency || 'INR').toUpperCase();
        if (body.currency && String(body.currency).toUpperCase() !== currency) {
            return NextResponse.json({ error: 'Use the business currency for this invoice', field: 'currency' }, { status: 400 });
        }
        let decimals: number;
        try {
            decimals = currencyDecimals(currency);
        } catch (e: any) {
            return NextResponse.json({ error: e.message }, { status: 400 });
        }
        const toMajorNumber = (minor: bigint) => Number(minorToDecimalString(minor, decimals));

        const issueDate = String(body.issueDate || businessDate(new Date(), vendor.timezone || 'Asia/Kolkata'));
        const dueDate = String(body.dueDate || issueDate);
        for (const [name, d] of [['issueDate', issueDate], ['dueDate', dueDate]]) {
            if (!validCollectionDate(d)) {
                return NextResponse.json({ error: `${name} must be YYYY-MM-DD` }, { status: 400 });
            }
        }
        if (dueDate < issueDate) {
            return NextResponse.json({ error: 'dueDate cannot be before issueDate' }, { status: 400 });
        }

        // Items referenced by lines (for defaults; stock is re-read inside the transaction).
        const itemIds = [...new Set(lines.map((l: any) => l?.itemId).filter((x: unknown) => typeof x === 'string' && x && !x.includes('/')))] as string[];
        const itemDocs = itemIds.length ? await db.getAll(...itemIds.map((id) => vendorRef.collection('items').doc(id))) : [];
        const items = new Map(itemDocs.filter((d) => d.exists).map((d) => [d.id, { id: d.id, ...d.data() } as ItemRef]));

        let built;
        try {
            built = buildInvoice({ body, vendor, customer: customerSnap.data()!, items, currency });
        } catch (e) {
            if (e instanceof GstInputError) return NextResponse.json({ error: e.message, field: e.field }, { status: 400 });
            throw e;
        }
        const t0 = built.totals;
        if (t0.totalMinor <= 0n) {
            return NextResponse.json({ error: 'Invoice total must be greater than zero' }, { status: 400 });
        }

        const invoiceRef = idempotencyKey
            ? vendorRef.collection('invoices').doc(`inv_${idempotencyKey}`)
            : vendorRef.collection('invoices').doc();
        const fy = financialYear(issueDate);
        const counterRef = vendorRef.collection('counters').doc(`invoice-${fy}`);
        // Free allowance counts invoices issued in the current business month, whatever their issue date.
        const usageRef = vendorRef.collection('counters').doc(invoiceUsageDoc(businessDate(new Date(), vendor.timezone || 'Asia/Kolkata').slice(0, 7)));
        const limits = planLimits(vendor);

        const journalInput = {
            id: `je_${invoiceRef.id}`,
            businessId: vendorId,
            entryNumber: `JE-INV-${invoiceRef.id}`,
            entryDate: issueDate,
            description: `Customer invoice`,
            sourceType: 'INVOICE' as const,
            sourceId: invoiceRef.id,
            lines: [
                { accountId: SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE, debit: t0.totalMinor, credit: 0n, description: 'Invoice AR', currency, customerId },
                ...built.journal.map((j) => ({ accountId: j.accountCode, debit: j.debit, credit: j.credit, description: 'Invoice', currency, customerId })),
            ],
        };
        const { totalDebit, validatedLines } = validateJournalEntry(journalInput, currency);

        const totalMajor = toMajorNumber(t0.totalMinor);
        const now = new Date();
        const baseInvoice = {
            id: invoiceRef.id,
            businessId: vendorId,
            customerId,
            customerName: customerSnap.get('name') ?? null,
            issueDate,
            dueDate,
            financialYear: fy,
            currency,
            documentType: built.documentType,
            taxMode: built.mode,
            notes: body.notes ? String(body.notes).slice(0, 2000) : null,
            subtotalAmount: toMajorNumber(t0.subtotalMinor),
            discountAmount: toMajorNumber(t0.discountMinor),
            taxableAmount: toMajorNumber(t0.taxableMinor),
            taxAmount: toMajorNumber(t0.taxMinor),
            cgstAmount: toMajorNumber(t0.cgstMinor),
            sgstAmount: toMajorNumber(t0.sgstMinor),
            igstAmount: toMajorNumber(t0.igstMinor),
            roundOff: toMajorNumber(t0.roundOffMinor),
            totalAmount: totalMajor,
            totalAmountMinor: t0.totalMinor.toString(),
            amountInWords: built.amountInWords,
            paidAmount: 0,
            balanceDue: totalMajor,
            status: 'SENT',
            gst: built.gst,
            seller: built.seller,
            buyer: built.buyer,
            lines: built.lines,
            stockLineIndexes: built.stockLines.map(line => line.lineIndex),
            createdAt: now,
            updatedAt: now,
        };

        const result = await db.runTransaction(async (t) => {
            const stockRefs = [...new Set(built.stockLines.map((s) => s.itemId))].map((id) => vendorRef.collection('items').doc(id));
            const [customerDoc, existing, counter, ...stockDocs] = await Promise.all([
                t.get(customerRef), t.get(invoiceRef), t.get(counterRef), ...stockRefs.map((r) => t.get(r)),
            ]);
            const usage = await t.get(usageRef);
            if (!customerDoc.exists) return { status: 404 as const, error: 'Customer not found' };
            if (existing.exists) {
                const same = ['customerId', 'currency', 'issueDate', 'dueDate', 'notes', 'lines', 'gst', 'totalAmountMinor'] as const;
                return same.every(key => stableJson(existing.get(key) ?? null) === stableJson(baseInvoice[key] ?? null))
                    ? { status: 200 as const, invoice: existing.data() }
                    : { status: 409 as const, error: 'Idempotency key was already used for a different invoice' };
            }
            const issuedThisMonth = Number(usage.get('count') ?? 0);
            if (limits.limited && issuedThisMonth >= limits.invoicesPerMonth) {
                return { status: 403 as const, error: proRequiredBody('invoices').error, code: 'PRO_REQUIRED' as const, feature: 'invoices' as const };
            }
            // Stock check for every stocked item (quantities summed across lines).
            const need = new Map<string, bigint>();
            for (const s of built.stockLines) need.set(s.itemId, (need.get(s.itemId) ?? 0n) + s.qtyMilli);
            const stockAfter = new Map<string, bigint>();
            for (const d of stockDocs) {
                if (!d.exists) return { status: 400 as const, error: 'An item on this invoice no longer exists' };
                if (d.get('archived') || d.get('trackStock') === false) {
                    return { status: 409 as const, error: 'An item changed. Review the invoice and try again.' };
                }
                const have = BigInt(d.get('stockMilli') ?? 0);
                const after = have - need.get(d.id)!;
                if (after < 0n) {
                    return { status: 409 as const, error: `Not enough stock for "${d.get('name')}": ${minorToDecimalString(have, 3).replace(/\.?0+$/, '')} ${d.get('unit') || ''} available`.trim() };
                }
                stockAfter.set(d.id, after);
            }

            const seq = Number(counter.get('next') ?? 1);
            const invoiceNumber = formatInvoiceNumber(String(vendor.invoicePrefix || 'INV'), fy, seq);
            const invoice = { ...baseInvoice, invoiceNumber };
            const customerData = customerDoc.data() || {};
            const ledgerTracked = customerRequiresOutbox(customerData);

            const historyEntry = {
                id: invoiceRef.id,
                vendorId,
                customerId,
                type: 'CREDIT',
                amount: totalMajor,
                amountMinor: invoice.totalAmountMinor,
                description: `Invoice ${invoiceNumber}`,
                source: 'INVOICE',
                invoiceId: invoiceRef.id,
                date: new Date(`${issueDate}T12:00:00Z`),
                createdAt: new Date(`${issueDate}T12:00:00Z`),
                recordedAt: now,
                customer: { id: customerId, name: customerData.name ?? null, phoneNumber: customerData.phoneNumber ?? null },
            };

            t.set(counterRef, { next: seq + 1, financialYear: fy, updatedAt: now });
            t.set(usageRef, { count: issuedThisMonth + 1, updatedAt: now });
            t.create(invoiceRef, withoutUndefined({ ...invoice, ledger: ledgerTracked ? 'OUTBOX' : 'LEGACY_JOURNAL' }));
            t.create(customerRef.collection('transactions').doc(invoiceRef.id), historyEntry);
            t.create(vendorRef.collection('transactions').doc(invoiceRef.id), historyEntry);
            t.update(customerRef, { ...moveBalance(customerData, currency, t0.totalMinor), updatedAt: now });
            t.update(vendorRef, { totalPending: FieldValue.increment(totalMajor) });

            const running = new Map(stockDocs.map((d) => [d.id, BigInt(d.get('stockMilli') ?? 0)]));
            for (const s of built.stockLines) {
                const bal = running.get(s.itemId)! - s.qtyMilli;
                running.set(s.itemId, bal);
                const mvId = `${invoiceRef.id}_L${s.lineIndex}`;
                t.create(vendorRef.collection('stock_movements').doc(mvId), {
                    id: mvId, itemId: s.itemId, type: 'SALE', qtyMilli: -Number(s.qtyMilli), balanceMilli: Number(bal),
                    invoiceId: invoiceRef.id, note: `Invoice ${invoiceNumber}`, date: now, createdAt: now,
                });
            }
            for (const [id, after] of stockAfter) t.update(vendorRef.collection('items').doc(id), { stockMilli: Number(after), updatedAt: now });

            if (ledgerTracked) {
                const posting: PostingRequest = {
                    businessId: vendorId,
                    entryDate: issueDate,
                    currency,
                    description: `Invoice ${invoiceNumber}`,
                    sourceType: 'INVOICE',
                    sourceId: invoiceRef.id,
                    idempotencyKey: `invoice:${invoiceRef.id}`,
                    lines: validatedLines.map(l => ({
                        accountCode: l.accountId,
                        debit: l.debit,
                        credit: l.credit,
                        ...(l.accountId === SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE ? { partyType: 'CUSTOMER' as const, partyId: customerId } : {}),
                    })),
                };
                t.create(vendorRef.collection('ledger_outbox').doc(`invoice_${invoiceRef.id}`), buildJournalOutboxEvent(posting, customerId, now));
            } else {
                t.create(vendorRef.collection('journal_entries').doc(`je_${invoiceRef.id}`), withoutUndefined({
                    ...journalInput,
                    entryNumber: `JE-${invoiceNumber}`,
                    description: `Customer Invoice #${invoiceNumber}`,
                    lines: validatedLines.map(l => ({ ...l, debit: l.debit.toString(), credit: l.credit.toString() })),
                    status: 'POSTED',
                    totalAmount: totalDebit.toString(),
                    postedAt: now,
                }));
            }
            return { status: 201 as const, invoice };
        });

        if ('error' in result) {
            const pro = 'code' in result ? { code: result.code, feature: result.feature } : {};
            return NextResponse.json({ error: result.error, ...pro }, { status: result.status });
        }
        return NextResponse.json(serializeFirestoreData(result.invoice), { status: result.status });
    } catch (error) {
        console.error('Create invoice error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
