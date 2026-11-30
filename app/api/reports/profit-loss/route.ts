import { NextResponse } from 'next/server';
import { toMinorUnits } from '@/lib/accounting/journal-engine';
import { getJwtPayload } from '@/lib/auth';
import { STANDARD_CHART_OF_ACCOUNTS } from '@/lib/accounting/chart-of-accounts';
import { generateProfitAndLoss } from '@/lib/accounting/reports';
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
        const startDate = searchParams.get('startDate') || `${new Date().getFullYear()}-01-01`;
        const endDate = searchParams.get('endDate') || new Date().toISOString().split('T')[0];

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
            if (entryDate >= startDate && entryDate <= endDate && Array.isArray(data.lines)) {
                data.lines.forEach((l: any) => {
                    allLines.push({
                        ...l,
                        debit: toMinorUnits(l.debit ?? 0, 'debit'),
                        credit: toMinorUnits(l.credit ?? 0, 'credit')
                    });
                });
            }
        });

        const report = generateProfitAndLoss(STANDARD_CHART_OF_ACCOUNTS, allLines, startDate, endDate);

        return NextResponse.json({
            startDate: report.startDate,
            endDate: report.endDate,
            revenue: {
                total: report.revenue.total.toString(),
                accounts: report.revenue.accounts.map(a => ({ ...a, amount: a.amount.toString() }))
            },
            cogs: {
                total: report.cogs.total.toString(),
                accounts: report.cogs.accounts.map(a => ({ ...a, amount: a.amount.toString() }))
            },
            grossProfit: report.grossProfit.toString(),
            expenses: {
                total: report.expenses.total.toString(),
                accounts: report.expenses.accounts.map(a => ({ ...a, amount: a.amount.toString() }))
            },
            operatingIncome: report.operatingIncome.toString(),
            netProfit: report.netProfit.toString()
        });

    } catch (error) {
        console.error('Profit and loss report error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
