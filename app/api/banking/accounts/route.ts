import { NextResponse } from 'next/server';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getJwtPayload } from '@/lib/auth';
import { serializeFirestoreData } from '@/lib/firestore-utils';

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
            .collection('bank_accounts')
            .get();

        if (snap.empty) {
            // Provide default demo bank accounts to populate the UI (matching Reference Image 2: "Bank 1", "$16,786 Bank Balance", "$3,450 In QuickBooks/GL", "120 To Review")
            const defaultBank = {
                id: 'bank_default_1',
                businessId: user.sub,
                accountName: 'Operating Bank 1',
                bankName: 'HDFC / Chase Commercial',
                accountNumberLast4: '4892',
                glAccountCode: '1050',
                currency: 'USD',
                statementBalance: 16786,
                ledgerBalance: 3450,
                unreviewedCount: 120, // Signature "120 To Review" pill from reference image!
                lastReconciledAt: new Date(Date.now() - 4 * 86400000).toISOString()
            };
            return NextResponse.json([defaultBank]);
        }

        const accounts = snap.docs.map(doc => doc.data());
        return NextResponse.json(serializeFirestoreData(accounts));

    } catch (error) {
        console.error('Fetch bank accounts error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}

export async function POST(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const body = await req.json();
        const { accountName, bankName, accountNumberLast4, statementBalance } = body;

        if (!accountName || !bankName) {
            return NextResponse.json({ error: 'Account name and bank name are required' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        const ref = db.collection('vendors').doc(user.sub).collection('bank_accounts').doc();

        const newAccount = {
            id: ref.id,
            businessId: user.sub,
            accountName,
            bankName,
            accountNumberLast4: accountNumberLast4 || '0000',
            glAccountCode: '1050',
            currency: body.currency || 'USD',
            statementBalance: Number(statementBalance) || 0,
            ledgerBalance: 0,
            unreviewedCount: 0,
            createdAt: new Date()
        };

        await ref.set(newAccount);
        return NextResponse.json(newAccount, { status: 201 });

    } catch (error) {
        console.error('Create bank account error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
