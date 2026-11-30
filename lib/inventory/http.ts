import { NextResponse } from 'next/server';
import { GstInputError } from '../gst/gst';
import { databaseUnavailableBody, firebaseAdmin, isDatabaseConfigured } from '../firebase-admin';
import { getJwtPayload } from '../auth';

/** Shared plumbing for the inventory / GST routes: auth, vendor lookup, 400s with a field. */
export async function vendorContext() {
    if (!isDatabaseConfigured()) return { error: NextResponse.json(databaseUnavailableBody(), { status: 503 }) };
    const user = await getJwtPayload();
    if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
    const db = firebaseAdmin.firestore();
    const vendorRef = db.collection('vendors').doc(user.sub);
    const vendor = await vendorRef.get();
    if (!vendor.exists) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) };
    const currency = String(vendor.get('currency') || 'INR').toUpperCase();
    return { db, vendorRef, vendor, currency, vendorId: user.sub };
}

export function inputError(e: unknown) {
    if (e instanceof GstInputError) return NextResponse.json({ error: e.message, field: e.field }, { status: 400 });
    return null;
}

export async function readJson(req: Request): Promise<any> {
    try {
        return await req.json();
    } catch {
        return undefined;
    }
}

export const badJson = () => NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
export const serverError = (where: string, e: unknown) => {
    console.error(`${where} error:`, e);
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
};
