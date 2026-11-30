import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cron-auth';

// Cron job stub - daily summary notifications
export async function GET(req: Request) {
    try {
        // Verify cron secret
        if (!isAuthorizedCron(req)) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }

        // TODO: Implement daily summary logic with Firestore
        console.log('Daily summary cron executed');

        return NextResponse.json({ success: true, message: 'Daily summary sent' });
    } catch (error) {
        console.error('Daily summary error:', error);
        return NextResponse.json({ error: 'Internal server error' }, { status: 500 });
    }
}
