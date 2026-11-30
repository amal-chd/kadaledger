import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { parseUpiId } from '@/lib/ledger/party-entries';
import { GstInputError, parseTaxIdentity } from '@/lib/gst/gst';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export const dynamic = 'force-dynamic';

// GET: Fetch Vendor Profile
export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const db = firebaseAdmin.firestore();
        const vendorDoc = await db.collection('vendors').doc(user.sub).get();

        if (!vendorDoc.exists) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const vendor = vendorDoc.data();

        // The vendor's real plan: a paid subscription record if one exists,
        // otherwise the plan set at registration. (This used to return a
        // hardcoded LIFETIME / 999999 days for everyone.)
        const toDate = (v: any) => (v?.toDate ? v.toDate() : v ? new Date(v) : null);
        const sub = vendor?.subscription;
        const endDate = toDate(sub?.endDate);
        const planType = String(sub?.planType || vendor?.plan || 'FREE').toUpperCase();
        const status = String(sub?.status || vendor?.planStatus || 'ACTIVE').toUpperCase();
        const daysLeft = endDate && !planType.includes('LIFETIME')
            ? Math.max(0, Math.ceil((endDate.getTime() - Date.now()) / 86400000))
            : null;
        const profileData = {
            id: vendor?.id || user.sub,
            businessName: vendor?.businessName,
            phoneNumber: vendor?.phoneNumber,
            language: vendor?.language || 'English',
            currency: String(vendor?.currency || 'INR').toUpperCase(),
            timezone: vendor?.timezone || vendor?.timeZone || null,
            upiId: vendor?.upiId || null,
            gstin: vendor?.gstin || null,
            stateCode: vendor?.stateCode || null,
            address: vendor?.address || null,
            invoicePrefix: vendor?.invoicePrefix || 'INV',
            invoiceRoundOff: vendor?.invoiceRoundOff !== false,
            subscription: {
                planType,
                status: endDate && endDate.getTime() < Date.now() && !planType.includes('LIFETIME') ? 'EXPIRED' : status,
                daysLeft,
                startDate: toDate(sub?.startDate) ?? toDate(vendor?.createdAt),
                endDate,
            },
            totalPending: vendor?.totalPending || 0
        };

        return NextResponse.json(serializeFirestoreData(profileData));

    } catch (error) {
        console.error('Fetch profile error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}


// PATCH: Update Vendor Profile
export async function PATCH(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        let body: any;
        try {
            body = await req.json();
        } catch {
            return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
        }
        const updateData: Record<string, unknown> = { updatedAt: new Date() };
        if (body?.businessName !== undefined) {
            const name = typeof body.businessName === 'string' ? body.businessName.trim() : '';
            if (name.length < 1 || name.length > 120) {
                return NextResponse.json({ error: 'Business name must be 1-120 characters' }, { status: 400 });
            }
            updateData.businessName = name;
        }
        if (body?.language !== undefined) {
            if (typeof body.language !== 'string' || body.language.length > 40) {
                return NextResponse.json({ error: 'Invalid language' }, { status: 400 });
            }
            updateData.language = body.language;
        }

        if (body?.upiId !== undefined) {
            try {
                updateData.upiId = parseUpiId(body.upiId);
            } catch (e: any) {
                return NextResponse.json({ error: e.message }, { status: 400 });
            }
        }

        try {
            Object.assign(updateData, parseTaxIdentity(body ?? {}));
        } catch (e: any) {
            if (e instanceof GstInputError) return NextResponse.json({ error: e.message, field: e.field }, { status: 400 });
            throw e;
        }
        if (body?.invoicePrefix !== undefined) {
            const prefix = String(body.invoicePrefix ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
            if (prefix.length < 1 || prefix.length > 4) {
                return NextResponse.json({ error: 'Invoice prefix must be 1-4 letters or digits (GST invoice numbers are limited to 16 characters)', field: 'invoicePrefix' }, { status: 400 });
            }
            updateData.invoicePrefix = prefix;
        }
        if (body?.invoiceRoundOff !== undefined) updateData.invoiceRoundOff = body.invoiceRoundOff === true;

        const db = firebaseAdmin.firestore();
        await db.collection('vendors').doc(user.sub).update(updateData);
        const v = (await db.collection('vendors').doc(user.sub).get()).data() || {};

        // Only safe fields. This used to return the whole vendor document,
        // including the bcrypt password hash.
        return NextResponse.json(serializeFirestoreData({
            id: v.id || user.sub,
            businessName: v.businessName ?? null,
            phoneNumber: v.phoneNumber ?? null,
            language: v.language || 'English',
            currency: String(v.currency || 'INR').toUpperCase(),
            timezone: v.timezone || v.timeZone || null,
            upiId: v.upiId || null,
            gstin: v.gstin || null,
            stateCode: v.stateCode || null,
            address: v.address || null,
            invoicePrefix: v.invoicePrefix || 'INV',
            invoiceRoundOff: v.invoiceRoundOff !== false,
        }));
    } catch (error) {
        console.error('Update vendor profile error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
