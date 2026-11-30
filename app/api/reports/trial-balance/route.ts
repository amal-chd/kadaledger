import { NextResponse } from 'next/server';
import { toMinorUnits } from '@/lib/accounting/journal-engine';
import { getJwtPayload } from '@/lib/auth';
import { STANDARD_CHART_OF_ACCOUNTS } from '@/lib/accounting/chart-of-accounts';
import { generateTrialBalance } from '@/lib/accounting/reports';
import { PostedJournalLine } from '@/lib/accounting/journal-engine';
import { firebaseAdmin } from '@/lib/firebase-admin';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const vendorId = user.sub;
        const db = firebaseAdmin.firestore();

        // Fetch all posted journal entries for this vendor
        const snap = await db
            .collection('vendors')
            .doc(vendorId)
            .collection('journal_entries')
            .where('status', '==', 'POSTED')
            .get();

        const allLines: PostedJournalLine[] = [];
        snap.docs.forEach(doc => {
            const data = doc.data();
            if (Array.isArray(data.lines)) {
                data.lines.forEach((l: any) => {
                    allLines.push({
                        ...l,
                        debit: toMinorUnits(l.debit ?? 0, 'debit'),
                        credit: toMinorUnits(l.credit ?? 0, 'credit')
                    });
                });
            }
        });

        const report = generateTrialBalance(STANDARD_CHART_OF_ACCOUNTS, allLines);

        // Serialize BigInt to string for JSON output
        return NextResponse.json({
            asOfDate: report.asOfDate,
            totalDebit: report.totalDebit.toString(),
            totalCredit: report.totalCredit.toString(),
            isBalanced: report.isBalanced,
            difference: report.difference.toString(),
            rows: report.rows.map(r => ({
                ...r,
                totalDebit: r.totalDebit.toString(),
                totalCredit: r.totalCredit.toString(),
                netDebit: r.netDebit.toString(),
                netCredit: r.netCredit.toString()
            }))
        });

    } catch (error) {
        console.error('Trial balance error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
