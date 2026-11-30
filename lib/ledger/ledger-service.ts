import { createHash } from 'crypto';
import { STANDARD_CHART_OF_ACCOUNTS, SYSTEM_ACCOUNT_CODES } from '../accounting/chart-of-accounts';
import { validateJournalEntry, InvalidJournalError, UnbalancedJournalError } from '../accounting/journal-engine';
import { currencyDecimals } from '../accounting/money';
import type { SqlDatabase, SqlExecutor } from './sql';
import type { PartyType, PostingLine, PostingRequest } from './posting-rules';

/**
 * Ledger service (ADR-001). The only code path that writes journal entries.
 *
 * postEntry() is atomic and idempotent:
 *   1. lock the business's entry counter row (serialises posts per business,
 *      gives gapless numbers because a rollback also undoes the increment);
 *   2. if an entry with this idempotency key exists, roll back and return it
 *      (or fail with LedgerIdempotencyConflict if the payload differs);
 *   3. insert entry + lines; the deferred DB triggers check balance, control
 *      accounts and period locks at COMMIT.
 */

export class LedgerError extends Error {
    constructor(message: string, readonly code: string) {
        super(message);
        this.name = 'LedgerError';
    }
}
export class LedgerValidationError extends LedgerError {
    constructor(message: string) { super(message, 'LEDGER_VALIDATION'); }
}
export class LedgerIdempotencyConflict extends LedgerError {
    constructor(key: string) {
        super(`Idempotency key "${key}" was already used for a different entry`, 'LEDGER_IDEMPOTENCY_CONFLICT');
    }
}
export class LedgerPeriodLocked extends LedgerError {
    constructor(message: string) { super(message, 'LEDGER_PERIOD_LOCKED'); }
}

export interface PostedEntry {
    id: string;
    businessId: string;
    entryNumber: string;
    entryDate: string;
    currency: string;
    description: string;
    sourceType: string;
    sourceId: string | null;
    reversalOf: string | null;
    postedBy: string;
    postedAt: string;
    lines: PostingLine[];
}

export interface PostResult {
    entry: PostedEntry;
    /** true when an existing entry was returned for a repeated idempotency key */
    replayed: boolean;
}

const CONTROL_ACCOUNTS: Record<string, PartyType> = {
    [SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE]: 'CUSTOMER',
    [SYSTEM_ACCOUNT_CODES.ACCOUNTS_PAYABLE]: 'SUPPLIER',
};

async function setTenant(tx: SqlExecutor, businessId: string) {
    if (!businessId || businessId.length > 128) throw new LedgerValidationError('Invalid businessId');
    await tx.query(`SELECT set_config('app.business_id', $1, true)`, [businessId]);
}

/** Canonical hash of everything that defines an entry's accounting effect. */
export function requestHash(req: PostingRequest): string {
    const canonical = JSON.stringify({
        d: req.entryDate,
        c: req.currency.toUpperCase(),
        s: req.sourceType,
        i: req.sourceId ?? null,
        r: req.reversalOf ?? null,
        l: req.lines.map(l => [l.accountCode, l.debit.toString(), l.credit.toString(), l.partyType ?? null, l.partyId ?? null]),
    });
    return createHash('sha256').update(canonical).digest('hex');
}

function mapDbError(err: unknown): never {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('LEDGER_PERIOD_LOCKED')) throw new LedgerPeriodLocked(msg);
    for (const code of ['LEDGER_UNBALANCED', 'LEDGER_ACCOUNT_RULE', 'LEDGER_IMMUTABLE']) {
        if (msg.includes(code)) throw new LedgerError(msg, code);
    }
    if (/violates foreign key constraint/.test(msg) && /account/.test(msg)) {
        throw new LedgerError('Entry references an account that does not exist in this business', 'LEDGER_ACCOUNT_RULE');
    }
    throw err;
}

async function seedChartWithin(tx: SqlExecutor, businessId: string) {
    for (const a of STANDARD_CHART_OF_ACCOUNTS) {
        await tx.query(
            `INSERT INTO ledger.accounts (business_id, code, name, type, control_party)
             VALUES ($1, $2, $3, $4, $5) ON CONFLICT (business_id, code) DO NOTHING`,
            [businessId, a.code, a.name, a.type, CONTROL_ACCOUNTS[a.code] ?? null]
        );
    }
}

class Replay extends Error {
    constructor(readonly entryId: string) { super('replay'); }
}

export class LedgerService {
    constructor(private readonly db: SqlDatabase) {}

    /** Creates the standard chart for a business if it has none. Idempotent. */
    async ensureChartOfAccounts(businessId: string): Promise<void> {
        await this.db.transaction(async (tx) => {
            await setTenant(tx, businessId);
            await seedChartWithin(tx, businessId);
        });
    }

    /** Friendly validation before touching the DB (which re-checks everything). */
    private prepare(req: PostingRequest, postedBy: string): { currency: string; hash: string } {
        const currency = req.currency.toUpperCase();
        try {
            currencyDecimals(currency);
            validateJournalEntry({
                businessId: req.businessId,
                entryDate: req.entryDate,
                description: req.description,
                lines: req.lines.map(l => ({ accountId: l.accountCode, debit: l.debit, credit: l.credit, currency })),
            }, currency);
        } catch (e) {
            if (e instanceof InvalidJournalError || e instanceof UnbalancedJournalError || (e as Error).name === 'InvalidAmountError') {
                throw new LedgerValidationError((e as Error).message);
            }
            throw e;
        }
        for (const l of req.lines) {
            if ((l.partyType == null) !== (l.partyId == null)) {
                throw new LedgerValidationError('partyType and partyId must be given together');
            }
        }
        if (!postedBy) throw new LedgerValidationError('postedBy is required');
        return { currency, hash: requestHash({ ...req, currency }) };
    }

    /**
     * Inserts one entry inside the caller's transaction (tenant already set).
     * Returns the existing entry id instead when the idempotency key was
     * already used with the same payload.
     */
    private async insertWithin(
        tx: SqlExecutor, req: PostingRequest, currency: string, hash: string, postedBy: string
    ): Promise<{ id: string; existing: boolean }> {
        const { rows } = await tx.query<{ last_number: string }>(
            `INSERT INTO ledger.entry_counters (business_id, last_number) VALUES ($1, 1)
             ON CONFLICT (business_id) DO UPDATE SET last_number = ledger.entry_counters.last_number + 1
             RETURNING last_number`,
            [req.businessId]
        );
        const existing = (await tx.query<{ id: string; request_hash: string }>(
            `SELECT id, request_hash FROM ledger.journal_entries WHERE business_id = $1 AND idempotency_key = $2`,
            [req.businessId, req.idempotencyKey]
        )).rows[0];
        if (existing) {
            if (existing.request_hash !== hash) throw new LedgerIdempotencyConflict(req.idempotencyKey);
            return { id: existing.id, existing: true }; // caller must roll back the counter increment
        }
        const ins = await tx.query<{ id: string }>(
            `INSERT INTO ledger.journal_entries
               (business_id, entry_number, entry_date, currency, description, source_type, source_id,
                idempotency_key, request_hash, reversal_of, posted_by)
             VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING id`,
            [req.businessId, rows[0].last_number, req.entryDate, currency, req.description.slice(0, 500),
             req.sourceType, req.sourceId ?? null, req.idempotencyKey, hash, req.reversalOf ?? null, postedBy]
        );
        const id = ins.rows[0].id;
        const params: unknown[] = [];
        const values = req.lines.map((l, i) => {
            params.push(id, i + 1, req.businessId, l.accountCode, l.debit.toString(), l.credit.toString(),
                l.partyType ?? null, l.partyId ?? null, l.description ?? null);
            const b = i * 9;
            return `($${b + 1},$${b + 2},$${b + 3},$${b + 4},$${b + 5}::bigint,$${b + 6}::bigint,$${b + 7},$${b + 8},$${b + 9})`;
        });
        await tx.query(
            `INSERT INTO ledger.journal_lines
               (entry_id, line_no, business_id, account_code, debit, credit, party_type, party_id, description)
             VALUES ${values.join(',')}`,
            params
        );
        return { id, existing: false };
    }

    async postEntry(req: PostingRequest, postedBy: string): Promise<PostResult> {
        const { currency, hash } = this.prepare(req, postedBy);
        let entryId: string;
        let replayed = false;
        try {
            entryId = await this.db.transaction(async (tx) => {
                await setTenant(tx, req.businessId);
                const r = await this.insertWithin(tx, req, currency, hash, postedBy);
                if (r.existing) throw new Replay(r.id); // rolls back the counter increment
                return r.id;
            });
        } catch (err) {
            if (err instanceof Replay) {
                entryId = err.entryId;
                replayed = true;
            } else if (err instanceof LedgerError) {
                throw err;
            } else {
                mapDbError(err);
            }
        }

        const entry = await this.getEntry(req.businessId, entryId!);
        if (!entry) throw new LedgerError('Posted entry could not be read back', 'LEDGER_INTERNAL');
        return { entry, replayed };
    }

    async getEntry(businessId: string, entryId: string): Promise<PostedEntry | null> {
        return this.db.transaction(async (tx) => {
            await setTenant(tx, businessId);
            const e = (await tx.query<any>(
                `SELECT id, business_id, entry_number::text AS entry_number, to_char(entry_date, 'YYYY-MM-DD') AS entry_date,
                        currency, description, source_type, source_id, reversal_of, posted_by, posted_at
                   FROM ledger.journal_entries WHERE id = $1`, [entryId]
            )).rows[0];
            if (!e) return null;
            const lines = (await tx.query<any>(
                `SELECT account_code, debit::text AS debit, credit::text AS credit, party_type, party_id, description
                   FROM ledger.journal_lines WHERE entry_id = $1 ORDER BY line_no`, [entryId]
            )).rows;
            return {
                id: e.id,
                businessId: e.business_id,
                entryNumber: e.entry_number,
                entryDate: e.entry_date,
                currency: String(e.currency).trim(),
                description: e.description,
                sourceType: e.source_type,
                sourceId: e.source_id,
                reversalOf: e.reversal_of,
                postedBy: e.posted_by,
                postedAt: new Date(e.posted_at).toISOString(),
                lines: lines.map((l: any) => ({
                    accountCode: l.account_code,
                    debit: BigInt(l.debit),
                    credit: BigInt(l.credit),
                    ...(l.party_type ? { partyType: l.party_type, partyId: l.party_id } : {}),
                    ...(l.description ? { description: l.description } : {}),
                })),
            };
        });
    }

    /** Amount a customer owes (positive) or has in advance (negative), from AR lines. */
    async customerBalance(businessId: string, customerId: string): Promise<bigint> {
        return this.db.transaction(async (tx) => {
            await setTenant(tx, businessId);
            const { rows } = await tx.query<{ net: string | null }>(
                `SELECT coalesce(sum(net_debit), 0)::text AS net FROM ledger.party_balances
                  WHERE business_id = $1 AND party_type = 'CUSTOMER' AND party_id = $2`,
                [businessId, customerId]
            );
            return BigInt(rows[0]?.net ?? '0');
        });
    }

    /** All customer balances for a business, keyed by customerId. */
    async customerBalances(businessId: string): Promise<Map<string, bigint>> {
        return this.db.transaction(async (tx) => {
            await setTenant(tx, businessId);
            const { rows } = await tx.query<{ party_id: string; net: string }>(
                `SELECT party_id, sum(net_debit)::text AS net FROM ledger.party_balances
                  WHERE business_id = $1 AND party_type = 'CUSTOMER' GROUP BY party_id`,
                [businessId]
            );
            return new Map(rows.map(r => [r.party_id, BigInt(r.net)]));
        });
    }

    /** Trial balance; `balanced` must always be true. */
    async trialBalance(businessId: string) {
        return this.db.transaction(async (tx) => {
            await setTenant(tx, businessId);
            const { rows } = await tx.query<{ account_code: string; currency: string; total_debit: string; total_credit: string }>(
                `SELECT account_code, currency, total_debit::text, total_credit::text
                   FROM ledger.account_balances WHERE business_id = $1 ORDER BY account_code`,
                [businessId]
            );
            const accounts = rows.map(r => ({
                accountCode: r.account_code,
                currency: String(r.currency).trim(),
                totalDebit: BigInt(r.total_debit),
                totalCredit: BigInt(r.total_credit),
            }));
            const totalDebit = accounts.reduce((s, a) => s + a.totalDebit, 0n);
            const totalCredit = accounts.reduce((s, a) => s + a.totalCredit, 0n);
            return { accounts, totalDebit, totalCredit, balanced: totalDebit === totalCredit };
        });
    }

    /** Locks every date up to and including `through`. Can only move forward. */
    async lockPeriod(businessId: string, through: string, lockedBy: string): Promise<void> {
        await this.db.transaction(async (tx) => {
            await setTenant(tx, businessId);
            const { rows } = await tx.query<{ locked_through: string }>(
                `INSERT INTO ledger.period_locks (business_id, locked_through, locked_by) VALUES ($1, $2, $3)
                 ON CONFLICT (business_id) DO UPDATE SET locked_through = EXCLUDED.locked_through,
                     locked_by = EXCLUDED.locked_by, locked_at = now()
                 WHERE ledger.period_locks.locked_through < EXCLUDED.locked_through
                 RETURNING to_char(locked_through, 'YYYY-MM-DD') AS locked_through`,
                [businessId, through, lockedBy]
            );
            if (rows.length === 0) throw new LedgerValidationError('Period lock can only move forward');
        });
    }

    /**
     * Posts a cutover plan's opening entries AND records the cutover in ONE
     * Postgres transaction: either the business is fully cut over or nothing
     * happened. (Posting entries one by one would let a crash leave some
     * customers with an opening balance that a re-snapshot then contradicts.)
     *
     * PRECONDITION (see lib/ledger/cutover.ts): every Khata outbox event whose
     * effect is inside these balances is already marked INCLUDED_IN_OPENING.
     * Recording the cutover is what lets the relay start posting.
     */
    async applyCutover(plan: {
        businessId: string; currency: string; cutoverDate: string;
        entries: PostingRequest[]; totalReceivableMinor: bigint; customersMigrated: number; reportChecksum: string;
    }, performedBy: string): Promise<{ posted: number }> {
        const prepared = plan.entries.map(e => {
            if (e.businessId !== plan.businessId || e.sourceType !== 'OPENING_BALANCE') {
                throw new LedgerValidationError('Cutover plan contains a non-opening entry');
            }
            if (e.currency.toUpperCase() !== plan.currency.toUpperCase()) {
                throw new LedgerValidationError('Cutover plan mixes currencies');
            }
            return { e, ...this.prepare(e, performedBy) };
        });

        try {
            return await this.db.transaction(async (tx) => {
                await setTenant(tx, plan.businessId);
                const done = await tx.query(`SELECT 1 FROM ledger.cutovers WHERE business_id = $1`, [plan.businessId]);
                if (done.rows.length) throw new LedgerValidationError(`Business ${plan.businessId} has already been cut over`);
                const anyEntries = await tx.query(`SELECT 1 FROM ledger.journal_entries WHERE business_id = $1 LIMIT 1`, [plan.businessId]);
                if (anyEntries.rows.length) {
                    throw new LedgerValidationError(`Business ${plan.businessId} already has ledger entries; cutover must start from an empty ledger`);
                }
                await seedChartWithin(tx, plan.businessId);
                for (const p of prepared) {
                    await this.insertWithin(tx, p.e, p.currency, p.hash, performedBy);
                }
                const { rows } = await tx.query<{ net: string }>(
                    `SELECT coalesce(sum(net_debit), 0)::text AS net FROM ledger.party_balances
                      WHERE business_id = $1 AND party_type = 'CUSTOMER'`, [plan.businessId]);
                if (BigInt(rows[0].net) !== plan.totalReceivableMinor) {
                    throw new LedgerError(
                        `Cutover check failed: ledger receivables ${rows[0].net} ≠ planned ${plan.totalReceivableMinor}`,
                        'LEDGER_CUTOVER_MISMATCH');
                }
                await tx.query(
                    `INSERT INTO ledger.cutovers (business_id, cutover_at, currency, customers_migrated, total_receivable, report_checksum, performed_by)
                     VALUES ($1, now(), $2, $3, $4::bigint, $5, $6)`,
                    [plan.businessId, plan.currency.toUpperCase(), plan.customersMigrated,
                     plan.totalReceivableMinor.toString(), plan.reportChecksum, performedBy]
                );
                return { posted: prepared.length };
            });
        } catch (err) {
            if (err instanceof LedgerError) throw err;
            mapDbError(err);
        }
    }

    async hasCutover(businessId: string): Promise<boolean> {
        return this.db.transaction(async (tx) => {
            await setTenant(tx, businessId);
            const { rows } = await tx.query(`SELECT 1 FROM ledger.cutovers WHERE business_id = $1`, [businessId]);
            return rows.length > 0;
        });
    }
}
