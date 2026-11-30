import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';
import { STANDARD_CHART_OF_ACCOUNTS } from '@/lib/accounting/chart-of-accounts';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { serializeFirestoreData } from '@/lib/firestore-utils';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();

        // Check if custom accounts exist in Firestore
        const accountsSnap = await db
            .collection('vendors')
            .doc(vendorId)
            .collection('accounts')
            .get();

        if (accountsSnap.empty) {
            // Return standard chart of accounts
            return NextResponse.json(STANDARD_CHART_OF_ACCOUNTS);
        }

        const accounts = accountsSnap.docs.map(doc => doc.data());
        return NextResponse.json(serializeFirestoreData(accounts));

    } catch (error) {
        console.error('Fetch accounts error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
