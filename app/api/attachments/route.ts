import { NextResponse } from 'next/server';
import { randomUUID } from 'crypto';
import { FieldValue } from 'firebase-admin/firestore';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { MAX_ATTACHMENT_BYTES, MAX_ATTACHMENTS_PER_ENTRY, safeFileName, sniffType } from '@/lib/attachments';
import { serverError, vendorContext } from '@/lib/inventory/http';
import { checkRateLimit } from '@/lib/rate-limit';
import { planLimits, proRequired } from '@/lib/payments/limits';

export const dynamic = 'force-dynamic';

/**
 * Attach a bill / receipt photo or PDF to an entry.
 * multipart/form-data: file, kind = customer | supplier, partyId, entryId.
 * JPEG, PNG, WebP, HEIC or PDF up to 5 MB; at most 5 per entry.
 */
export async function POST(req: Request) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        if (planLimits(ctx.vendor.data()!).limited) return proRequired('attachments');
        const limit = await checkRateLimit(ctx.db, { name: 'attach', limit: 60, windowSec: 3600 }, ctx.vendorId);
        if (!limit.allowed) return NextResponse.json({ error: 'Too many uploads. Try again later.' }, { status: 429 });

        const len = Number(req.headers.get('content-length') || 0);
        if (len > MAX_ATTACHMENT_BYTES + 64 * 1024) return NextResponse.json({ error: 'File is larger than 5 MB' }, { status: 413 });
        let form: FormData;
        try {
            form = await req.formData();
        } catch {
            return NextResponse.json({ error: 'Send the file as multipart/form-data' }, { status: 400 });
        }
        const file = form.get('file');
        const kind = String(form.get('kind') ?? '');
        const partyId = String(form.get('partyId') ?? '');
        const entryId = String(form.get('entryId') ?? '');
        if (!(file instanceof Blob)) return NextResponse.json({ error: 'Choose a file to attach', field: 'file' }, { status: 400 });
        if (!['customer', 'supplier'].includes(kind) || !partyId || !entryId || /[/]/.test(partyId + entryId)) {
            return NextResponse.json({ error: 'kind, partyId and entryId are required' }, { status: 400 });
        }
        if (file.size === 0) return NextResponse.json({ error: 'The file is empty', field: 'file' }, { status: 400 });
        if (file.size > MAX_ATTACHMENT_BYTES) return NextResponse.json({ error: 'File is larger than 5 MB', field: 'file' }, { status: 413 });
        const bytes = new Uint8Array(await file.arrayBuffer());
        const type = sniffType(bytes);
        if (!type) return NextResponse.json({ error: 'Only photos (JPEG, PNG, WebP, HEIC) and PDF files can be attached', field: 'file' }, { status: 415 });

        const partyRef = ctx.vendorRef.collection(kind === 'customer' ? 'customers' : 'suppliers').doc(partyId);
        const entryRef = partyRef.collection(kind === 'customer' ? 'transactions' : 'entries').doc(entryId);
        const entry = await entryRef.get();
        if (!entry.exists) return NextResponse.json({ error: 'Entry not found' }, { status: 404 });
        if (((entry.get('attachments') as unknown[]) ?? []).length >= MAX_ATTACHMENTS_PER_ENTRY) {
            return NextResponse.json({ error: `An entry can have at most ${MAX_ATTACHMENTS_PER_ENTRY} attachments` }, { status: 409 });
        }

        const id = randomUUID().replace(/-/g, '');
        const name = safeFileName((file as File).name, type);
        const path = `vendors/${ctx.vendorId}/attachments/${id}`;
        await firebaseAdmin.storage().bucket().file(path).save(Buffer.from(bytes), {
            resumable: false,
            contentType: type,
            metadata: { cacheControl: 'private, max-age=0', metadata: { vendorId: ctx.vendorId, entryId } },
        });

        const now = new Date();
        const meta = { id, name, contentType: type, size: file.size, uploadedAt: now };
        // Link it to the entry. Entries are append-only for money fields; an
        // attachment is evidence, so adding one is allowed (and capped).
        const result = await ctx.db.runTransaction(async (t) => {
            const vendorCopy = kind === 'customer' ? ctx.vendorRef.collection('transactions').doc(entryId) : null;
            const [e, vc] = await Promise.all([t.get(entryRef), vendorCopy ? t.get(vendorCopy) : Promise.resolve(null)]);
            if (!e.exists) return 404;
            if (((e.get('attachments') as unknown[]) ?? []).length >= MAX_ATTACHMENTS_PER_ENTRY) return 409;
            t.create(ctx.vendorRef.collection('attachments').doc(id), { ...meta, path, kind, partyId, entryId, removedAt: null });
            t.update(entryRef, { attachments: FieldValue.arrayUnion(meta) });
            if (vc?.exists) t.update(vendorCopy!, { attachments: FieldValue.arrayUnion(meta) });
            return 201;
        });
        if (result !== 201) {
            await firebaseAdmin.storage().bucket().file(path).delete({ ignoreNotFound: true });
            return NextResponse.json({ error: result === 404 ? 'Entry not found' : `An entry can have at most ${MAX_ATTACHMENTS_PER_ENTRY} attachments` }, { status: result });
        }
        return NextResponse.json({ ...meta, uploadedAt: now.toISOString() }, { status: 201 });
    } catch (e) {
        return serverError('Upload attachment', e);
    }
}
