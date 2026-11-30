import { NextResponse } from 'next/server';
import { isAuthorizedCron } from '@/lib/cron-auth';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { getLedgerDatabase } from '@/lib/ledger/sql';
import { LedgerService } from '@/lib/ledger/ledger-service';
import { relayPendingOutbox } from '@/lib/ledger/relay-firestore';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * Posts pending Khata outbox events to the Postgres ledger (ADR-001).
 * Safe to run concurrently or repeatedly — see lib/ledger/relay-firestore.ts.
 */
export async function GET(req: Request) {
    if (!isAuthorizedCron(req)) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const sql = getLedgerDatabase();
    if (!sql) {
        return NextResponse.json({ skipped: 'LEDGER_DATABASE_URL not configured' });
    }
    const limit = Number(new URL(req.url).searchParams.get('limit')) || 200;
    try {
        const result = await relayPendingOutbox(firebaseAdmin.firestore(), new LedgerService(sql), { limit });
        return NextResponse.json(result);
    } catch (error) {
        console.error('[ledger-relay] pass failed', error);
        return NextResponse.json({ error: 'Relay pass failed' }, { status: 500 });
    }
}
