import { Money } from '@/lib/accounting/money';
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

        const accounts = snap.docs.map(doc => doc.data())
            .filter(a => a.id !== 'bank_default_1')
            .sort((a, b) => String(a.accountName || '').localeCompare(String(b.accountName || '')));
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

        const name = String(accountName ?? '').trim().slice(0, 80);
        const bank = String(bankName ?? '').trim().slice(0, 80);
        const last4 = String(accountNumberLast4 ?? '').replace(/\D/g, '').slice(-4);
        const input = statementBalance ?? 0;
        if (!name || !bank) {
            return NextResponse.json({ error: 'Enter the account name and bank' }, { status: 400 });
        }
        if ((typeof input !== 'number' && typeof input !== 'string') || Math.abs(Number(input)) > 1e12) {
            return NextResponse.json({ error: 'Enter a valid balance' }, { status: 400 });
        }

        const db = firebaseAdmin.firestore();
        const vendorCurrency = (await db.collection('vendors').doc(user.sub).get()).get('currency') || 'INR';
        let balance: Money;
        try {
            balance = Money.parse(input, vendorCurrency);
        } catch {
            return NextResponse.json({ error: `Enter a valid balance in ${vendorCurrency}` }, { status: 400 });
        }
        const ref = db.collection('vendors').doc(user.sub).collection('bank_accounts').doc();

        const newAccount = {
            id: ref.id,
            businessId: user.sub,
            accountName: name,
            bankName: bank,
            accountNumberLast4: last4 || null,
            glAccountCode: '1050',
            currency: vendorCurrency,
            statementBalance: balance.toMajor(),
            statementBalanceMinor: balance.amount.toString(),
            balanceAsOf: new Date(),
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
