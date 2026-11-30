import { NextResponse } from 'next/server';
import { toMinorUnits } from '@/lib/accounting/journal-engine';
import { getJwtPayload } from '@/lib/auth';
import { STANDARD_CHART_OF_ACCOUNTS } from '@/lib/accounting/chart-of-accounts';
import { generateBalanceSheet } from '@/lib/accounting/reports';
import { PostedJournalLine } from '@/lib/accounting/journal-engine';
import { firebaseAdmin } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { searchParams } = new URL(req.url);
        const asOfDate = searchParams.get('asOfDate') || new Date().toISOString().split('T')[0];

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();

        const snap = await db
            .collection('vendors')
            .doc(vendorId)
            .collection('journal_entries')
            .where('status', '==', 'POSTED')
            .get();

        const allLines: PostedJournalLine[] = [];
        snap.docs.forEach(doc => {
            const data = doc.data();
            const entryDate = String(data.entryDate || '');
            if (entryDate <= asOfDate && Array.isArray(data.lines)) {
                data.lines.forEach((l: any) => {
                    allLines.push({
                        ...l,
                        debit: toMinorUnits(l.debit ?? 0, 'debit'),
                        credit: toMinorUnits(l.credit ?? 0, 'credit')
                    });
                });
            }
        });

        const report = generateBalanceSheet(STANDARD_CHART_OF_ACCOUNTS, allLines, asOfDate);

        return NextResponse.json({
            asOfDate: report.asOfDate,
            assets: {
                total: report.assets.total.toString(),
                accounts: report.assets.accounts.map(a => ({ ...a, amount: a.amount.toString() }))
            },
            liabilities: {
                total: report.liabilities.total.toString(),
                accounts: report.liabilities.accounts.map(a => ({ ...a, amount: a.amount.toString() }))
            },
            equity: {
                total: report.equity.total.toString(),
                currentPeriodEarnings: report.equity.currentPeriodEarnings.toString(),
                totalWithEarnings: report.equity.totalWithEarnings.toString(),
                accounts: report.equity.accounts.map(a => ({ ...a, amount: a.amount.toString() }))
            },
            totalLiabilitiesAndEquity: report.totalLiabilitiesAndEquity.toString(),
            isBalanced: report.isBalanced,
            discrepancy: report.discrepancy.toString()
        });

    } catch (error) {
        console.error('Balance sheet report error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
