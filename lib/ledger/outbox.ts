import { businessDate, khataEntry, PostingRuleError, type PostingLine, type PostingRequest } from './posting-rules';
import { LedgerError, LedgerService } from './ledger-service';

/**
 * Firestore → Postgres bridge (ADR-001, option B).
 *
 * Firestore and Postgres cannot share a transaction, so the Khata write path
 * stores an outbox event in the SAME Firestore transaction as the Khata
 * document and balance increment. A relay later posts each event to the
 * ledger with the deterministic key `khata:<transactionId>`, so relaying an
 * event twice (crash after posting, before marking) is a harmless replay.
 *
 * Event lifecycle:
 *   PENDING ──relay──▶ POSTED
 *      │                 ▲
 *      ├─ no cutover yet: stays PENDING (re-checked later)
 *      ├─ rule/validation error: FAILED (needs a human; never retried blindly)
 *      ├─ transient error: PENDING with attempts+1 and backoff
 *      └─ INCLUDED_IN_OPENING: set by the cutover when the event's effect is
 *         already inside the customer's opening balance → never posted.
 */

export type OutboxStatus = 'PENDING' | 'POSTED' | 'FAILED' | 'INCLUDED_IN_OPENING';

export interface KhataOutboxEvent {
    kind: 'KHATA';
    businessId: string;
    transactionId: string;
    customerId: string;
    type: 'CREDIT' | 'PAYMENT';
    amountMinor: string; // integer string (Firestore has no bigint)
    currency: string;
    entryDate: string;   // business-local YYYY-MM-DD
    status: OutboxStatus;
    attempts: number;
    nextAttemptAt: Date;
    createdAt: Date;
    lastError?: string | null;
    ledgerEntryId?: string | null;
}

/**
 * A pre-built journal (e.g. an invoice with its tax split) relayed to the
 * ledger as-is. Built server-side from trusted code, never from client lines.
 * `customerId` lets the cutover snapshot include it like a Khata event.
 */
export interface JournalOutboxEvent {
    kind: 'JOURNAL';
    businessId: string;
    customerId: string;
    sourceType: 'INVOICE';
    sourceId: string;
    idempotencyKey: string;
    entryDate: string;
    currency: string;
    description: string;
    lines: { accountCode: string; debit: string; credit: string; partyType?: 'CUSTOMER' | 'SUPPLIER'; partyId?: string }[];
    status: OutboxStatus;
    attempts: number;
    nextAttemptAt: Date;
    createdAt: Date;
    lastError?: string | null;
    ledgerEntryId?: string | null;
}

export type OutboxEvent = KhataOutboxEvent | JournalOutboxEvent;

const RELAYABLE_JOURNAL_SOURCES = new Set(['INVOICE']);

export function buildJournalOutboxEvent(req: PostingRequest, customerId: string, now = new Date()): JournalOutboxEvent {
    if (!RELAYABLE_JOURNAL_SOURCES.has(req.sourceType)) {
        throw new Error(`Source type ${req.sourceType} cannot be relayed as a journal event`);
    }
    return {
        kind: 'JOURNAL',
        businessId: req.businessId,
        customerId,
        sourceType: req.sourceType as 'INVOICE',
        sourceId: req.sourceId!,
        idempotencyKey: req.idempotencyKey,
        entryDate: req.entryDate,
        currency: req.currency.toUpperCase(),
        description: req.description,
        lines: req.lines.map(l => ({
            accountCode: l.accountCode,
            debit: l.debit.toString(),
            credit: l.credit.toString(),
            ...(l.partyType ? { partyType: l.partyType, partyId: l.partyId } : {}),
        })),
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: now,
        createdAt: now,
        lastError: null,
        ledgerEntryId: null,
    };
}

export function isLedgerOutboxEnabled(): boolean {
    return process.env.LEDGER_OUTBOX_ENABLED === 'true';
}

export function buildKhataOutboxEvent(args: {
    businessId: string;
    transactionId: string;
    customerId: string;
    type: 'CREDIT' | 'PAYMENT';
    amountMinor: bigint;
    currency: string;
    date: Date;
    timeZone?: string;
    now?: Date;
}): KhataOutboxEvent {
    const now = args.now ?? new Date();
    return {
        kind: 'KHATA',
        businessId: args.businessId,
        transactionId: args.transactionId,
        customerId: args.customerId,
        type: args.type,
        amountMinor: args.amountMinor.toString(),
        currency: args.currency.toUpperCase(),
        entryDate: businessDate(args.date, args.timeZone || 'Asia/Kolkata'),
        status: 'PENDING',
        attempts: 0,
        nextAttemptAt: now,
        createdAt: now,
        lastError: null,
        ledgerEntryId: null,
    };
}

/** Exponential backoff: 1, 2, 4 … minutes, capped at 6 hours. */
export function nextAttemptDelayMs(attempts: number): number {
    return Math.min(60_000 * 2 ** Math.max(0, attempts), 6 * 60 * 60_000);
}

export const MAX_TRANSIENT_ATTEMPTS = 12;

export type RelayOutcome =
    | { status: 'POSTED'; ledgerEntryId: string; replayed: boolean }
    | { status: 'WAITING_FOR_CUTOVER' }
    | { status: 'SKIPPED'; reason: string }
    | { status: 'FAILED'; error: string; permanent: boolean };

function toPostingRequest(ev: OutboxEvent): PostingRequest {
    if (ev.kind === 'KHATA') {
        let amount: bigint;
        try { amount = BigInt(ev.amountMinor); } catch { throw new PostingRuleError(`Invalid amountMinor "${ev.amountMinor}"`); }
        return khataEntry({
            businessId: ev.businessId,
            transactionId: ev.transactionId,
            customerId: ev.customerId,
            type: ev.type,
            amountMinor: amount,
            currency: ev.currency,
            entryDate: ev.entryDate,
        });
    }
    if (ev.kind === 'JOURNAL') {
        if (!RELAYABLE_JOURNAL_SOURCES.has(ev.sourceType)) throw new PostingRuleError(`Unsupported journal source ${ev.sourceType}`);
        const lines: PostingLine[] = ev.lines.map((l, i) => {
            if (!/^\d+$/.test(l.debit) || !/^\d+$/.test(l.credit)) throw new PostingRuleError(`Line ${i + 1} has an invalid amount`);
            return {
                accountCode: l.accountCode,
                debit: BigInt(l.debit),
                credit: BigInt(l.credit),
                ...(l.partyType ? { partyType: l.partyType, partyId: l.partyId } : {}),
            };
        });
        return {
            businessId: ev.businessId,
            entryDate: ev.entryDate,
            currency: ev.currency,
            description: ev.description,
            sourceType: ev.sourceType,
            sourceId: ev.sourceId,
            idempotencyKey: ev.idempotencyKey,
            lines,
        };
    }
    throw new PostingRuleError(`Unknown outbox event kind "${(ev as { kind?: string }).kind}"`);
}

/** Posts one event. Pure with respect to Firestore — the caller records the outcome. */
export async function relayOutboxEvent(ev: OutboxEvent, ledger: LedgerService): Promise<RelayOutcome> {
    if (ev.status === 'INCLUDED_IN_OPENING') return { status: 'SKIPPED', reason: 'included in opening balance' };
    if (ev.status === 'POSTED') return { status: 'SKIPPED', reason: 'already posted' };
    if (ev.status === 'FAILED') return { status: 'SKIPPED', reason: 'failed; needs review' };

    try {
        if (!(await ledger.hasCutover(ev.businessId))) return { status: 'WAITING_FOR_CUTOVER' };
        const res = await ledger.postEntry(toPostingRequest(ev), `outbox:${ev.businessId}`);
        return { status: 'POSTED', ledgerEntryId: res.entry.id, replayed: res.replayed };
    } catch (err) {
        const message = (err as Error)?.message ?? String(err);
        // Accounting-rule violations will not fix themselves on retry.
        const permanent = err instanceof LedgerError || (err as Error)?.name === 'PostingRuleError';
        return { status: 'FAILED', error: message.slice(0, 500), permanent };
    }
}

/** @deprecated use relayOutboxEvent */
export const relayKhataEvent = relayOutboxEvent;

/**
 * The safe entry point for the relay.
 *
 * Ordering invariant: the cutover (1) marks pre-cutover events
 * INCLUDED_IN_OPENING in Firestore and only then (2) inserts the cutover row
 * in Postgres. So we check for the cutover row FIRST and read the event
 * status AFTER; if the row exists, step (1) has finished and the status we
 * read is final. Reading the status first could see PENDING just before it
 * was marked, then see the cutover row, and post an event twice.
 */
export async function relayWithFreshRead(
    businessId: string,
    loadFresh: () => Promise<OutboxEvent | null>,
    ledger: LedgerService
): Promise<RelayOutcome> {
    try {
        if (!(await ledger.hasCutover(businessId))) return { status: 'WAITING_FOR_CUTOVER' };
    } catch (err) {
        return { status: 'FAILED', error: (err as Error).message.slice(0, 500), permanent: false };
    }
    const ev = await loadFresh();
    if (!ev) return { status: 'SKIPPED', reason: 'event no longer exists' };
    if (ev.businessId !== businessId) return { status: 'FAILED', error: 'businessId mismatch', permanent: true };
    return relayOutboxEvent(ev, ledger);
}

/** Firestore field updates to record an outcome on the outbox document. */
export function outboxUpdateFor(ev: Pick<KhataOutboxEvent, 'attempts'>, outcome: RelayOutcome, now = new Date()): Record<string, unknown> | null {
    switch (outcome.status) {
        case 'POSTED':
            return { status: 'POSTED', ledgerEntryId: outcome.ledgerEntryId, lastError: null, postedAt: now };
        case 'WAITING_FOR_CUTOVER':
            // Don't burn attempts while the business hasn't been migrated.
            return { nextAttemptAt: new Date(now.getTime() + 60 * 60_000) };
        case 'SKIPPED':
            return null;
        case 'FAILED': {
            const attempts = (ev.attempts || 0) + 1;
            if (outcome.permanent || attempts >= MAX_TRANSIENT_ATTEMPTS) {
                return { status: 'FAILED', attempts, lastError: outcome.error, failedAt: now };
            }
            return { attempts, lastError: outcome.error, nextAttemptAt: new Date(now.getTime() + nextAttemptDelayMs(attempts)) };
        }
    }
}

/**
 * Whether a Khata write for this customer must emit an outbox event.
 *
 * The signal lives on the CUSTOMER doc (`ledgerTracked: true`), set by the
 * cutover snapshot in the same Firestore transaction that reads the balance,
 * and at creation for customers created once a cutover has started. The Khata
 * write already reads and updates the customer doc in its transaction, so the
 * check costs nothing and needs no lock on the vendor doc. (Reading the vendor
 * doc in every Khata transaction serialised all of a vendor's writes and
 * deadlocked under concurrency — found on the Firestore emulator.)
 */
export function customerRequiresOutbox(customerData: { ledgerTracked?: unknown } | undefined | null): boolean {
    return customerData?.ledgerTracked === true || isLedgerOutboxEnabled();
}

/** Writers that bypass the outbox (invoices, bulk import) must refuse these vendors. */
export function vendorLedgerLocked(vendorData: { ledger?: { state?: string } } | undefined | null): boolean {
    const state = vendorData?.ledger?.state;
    return state === 'CUTTING_OVER' || state === 'LIVE';
}
