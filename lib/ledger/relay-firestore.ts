import type { Firestore } from 'firebase-admin/firestore';
import { LedgerService } from './ledger-service';
import { relayWithFreshRead, outboxUpdateFor, type OutboxEvent, type RelayOutcome } from './outbox';

/**
 * One relay pass over PENDING Khata outbox events (all vendors).
 * Used by GET /api/cron/ledger-relay and by the emulator tests.
 *
 * Needs a collection-group index on ledger_outbox (status ASC, nextAttemptAt ASC)
 * in production; the emulator does not require it.
 */
export async function relayPendingOutbox(
    db: Firestore,
    ledger: LedgerService,
    opts: { limit?: number; now?: Date } = {}
): Promise<{ scanned: number; outcomes: Partial<Record<RelayOutcome['status'], number>> }> {
    const snap = await db
        .collectionGroup('ledger_outbox')
        .where('status', '==', 'PENDING')
        .where('nextAttemptAt', '<=', opts.now ?? new Date())
        .orderBy('nextAttemptAt')
        .limit(Math.min(opts.limit ?? 200, 500))
        .get();

    const outcomes: Partial<Record<RelayOutcome['status'], number>> = {};
    for (const doc of snap.docs) {
        const businessId = String(doc.get('businessId'));
        const outcome = await relayWithFreshRead(
            businessId,
            async () => {
                const fresh = await doc.ref.get();
                return fresh.exists ? (fresh.data() as OutboxEvent) : null;
            },
            ledger
        );
        outcomes[outcome.status] = (outcomes[outcome.status] || 0) + 1;

        const update = outboxUpdateFor({ attempts: Number(doc.get('attempts') || 0) }, outcome);
        if (update) {
            // Never move a doc out of a terminal state set meanwhile (e.g. by a cutover snapshot).
            await db.runTransaction(async (t) => {
                const cur = await t.get(doc.ref);
                if (cur.get('status') === 'PENDING') t.update(doc.ref, update);
            });
        }
        if (outcome.status === 'FAILED') {
            console.error('[ledger-relay] event failed', { path: doc.ref.path, error: outcome.error, permanent: outcome.permanent });
        }
    }
    return { scanned: snap.size, outcomes };
}
