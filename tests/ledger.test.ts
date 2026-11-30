/**
 * Ledger tests against a real Postgres engine (PGlite). Invariants are
 * attacked both through LedgerService and with raw SQL that bypasses it,
 * to prove the database itself refuses bad data.
 */
import type { PGlite } from '@electric-sql/pglite';
import { createTestLedgerDb } from './helpers/pglite-db';
import { migrate, type SqlDatabase } from '@/lib/ledger/sql';
import {
    LedgerService, LedgerIdempotencyConflict, LedgerValidationError, LedgerPeriodLocked, LedgerError,
} from '@/lib/ledger/ledger-service';
import { khataEntry, customerOpeningBalanceEntry, reversalEntry, businessDate } from '@/lib/ledger/posting-rules';

jest.setTimeout(60000);

const BIZ = 'vendor_A';
const OTHER = 'vendor_B';

let pg: PGlite;
let db: SqlDatabase;
let superDb: SqlDatabase;
let ledger: LedgerService;

const credit = (tx: string, amount: bigint, customer = 'cust_1', biz = BIZ) =>
    khataEntry({ businessId: biz, transactionId: tx, customerId: customer, type: 'CREDIT', amountMinor: amount, currency: 'INR', entryDate: '2026-11-21' });
const payment = (tx: string, amount: bigint, customer = 'cust_1') =>
    khataEntry({ businessId: BIZ, transactionId: tx, customerId: customer, type: 'PAYMENT', amountMinor: amount, currency: 'INR', entryDate: '2026-11-21' });

/** Raw SQL as the app role with a tenant set — bypasses LedgerService. */
async function raw(sql: string, biz = BIZ) {
    return db.transaction(async (tx) => {
        await tx.query(`SELECT set_config('app.business_id', $1, true)`, [biz]);
        await tx.exec(sql);
    });
}

beforeAll(async () => {
    ({ db, pg, superDb } = await createTestLedgerDb());
    ledger = new LedgerService(db);
    await ledger.ensureChartOfAccounts(BIZ);
    await ledger.ensureChartOfAccounts(OTHER);
});

afterAll(async () => { await pg.close(); });

describe('migrations', () => {
    test('re-running is a no-op', async () => {
        expect(await migrate(superDb)).toEqual([]);
    });
    test('chart seeding is idempotent and marks AR/AP as control accounts', async () => {
        await ledger.ensureChartOfAccounts(BIZ);
        const { rows } = await superDb.query<any>(
            `SELECT code, control_party FROM ledger.accounts WHERE business_id = $1 AND control_party IS NOT NULL ORDER BY code`, [BIZ]);
        expect(rows).toEqual([{ code: '1200', control_party: 'CUSTOMER' }, { code: '2010', control_party: 'SUPPLIER' }]);
    });
});

describe('posting through LedgerService', () => {
    test('credit then partial payment: balances derive from journal lines', async () => {
        const a = await ledger.postEntry(credit('tx_001', 50000n), 'vendor_A');
        const b = await ledger.postEntry(payment('tx_002', 20000n), 'vendor_A');
        expect(a.replayed).toBe(false);
        expect(a.entry.entryNumber).toBe('1');
        expect(b.entry.entryNumber).toBe('2');
        expect(await ledger.customerBalance(BIZ, 'cust_1')).toBe(30000n);

        const tb = await ledger.trialBalance(BIZ);
        expect(tb.balanced).toBe(true);
        const cash = tb.accounts.find(x => x.accountCode === '1010')!;
        expect(cash.totalDebit).toBe(20000n);
    });

    test('replaying an idempotency key returns the original and does not consume a number', async () => {
        const again = await ledger.postEntry(credit('tx_001', 50000n), 'vendor_A');
        expect(again.replayed).toBe(true);
        expect(again.entry.entryNumber).toBe('1');
        const next = await ledger.postEntry(credit('tx_003', 100n), 'vendor_A');
        expect(next.entry.entryNumber).toBe('3'); // gapless
        expect(await ledger.customerBalance(BIZ, 'cust_1')).toBe(30100n);
    });

    test('reusing a key with a different amount is a conflict, not a silent replay', async () => {
        await expect(ledger.postEntry(credit('tx_001', 99999n), 'vendor_A')).rejects.toBeInstanceOf(LedgerIdempotencyConflict);
    });

    test('concurrent posts of the same event create exactly one entry', async () => {
        const results = await Promise.all(Array.from({ length: 5 }, () => ledger.postEntry(credit('tx_concurrent', 700n, 'cust_2'), 'vendor_A')));
        expect(new Set(results.map(r => r.entry.id)).size).toBe(1);
        expect(results.filter(r => !r.replayed)).toHaveLength(1);
        expect(await ledger.customerBalance(BIZ, 'cust_2')).toBe(700n);
    });

    test('service rejects unbalanced, empty, negative and mixed-party input before the DB', async () => {
        const bad = credit('tx_bad', 100n);
        await expect(ledger.postEntry({ ...bad, lines: [bad.lines[0]] }, 'x')).rejects.toBeInstanceOf(LedgerValidationError);
        await expect(ledger.postEntry({ ...bad, lines: [{ ...bad.lines[0], debit: 101n }, bad.lines[1]] }, 'x'))
            .rejects.toBeInstanceOf(LedgerValidationError);
        await expect(ledger.postEntry({ ...bad, lines: [{ ...bad.lines[0], partyId: undefined }, bad.lines[1]] }, 'x'))
            .rejects.toBeInstanceOf(LedgerValidationError);
        await expect(ledger.postEntry({ ...bad, currency: 'ZZZ' }, 'x')).rejects.toBeInstanceOf(LedgerValidationError);
    });

    test('unknown account is refused by the database', async () => {
        const e = credit('tx_unknown_acct', 100n);
        await expect(ledger.postEntry({ ...e, lines: [e.lines[0], { ...e.lines[1], accountCode: '9999' }] }, 'x'))
            .rejects.toMatchObject({ code: 'LEDGER_ACCOUNT_RULE' });
    });

    test('a control-account line without its party is refused by the database', async () => {
        const e = payment('tx_no_party', 100n);
        const noParty = { ...e, lines: [e.lines[0], { accountCode: '1200', debit: 0n, credit: 100n }] };
        await expect(ledger.postEntry(noParty, 'x')).rejects.toMatchObject({ code: 'LEDGER_ACCOUNT_RULE' });
    });
});

describe('database-enforced invariants (raw SQL bypassing the service)', () => {
    const header = (id: string, n: number, key: string) => `
        INSERT INTO ledger.journal_entries (id, business_id, entry_number, entry_date, currency, description,
            source_type, idempotency_key, request_hash, posted_by)
        VALUES ('${id}', '${BIZ}', ${n}, '2026-11-21', 'INR', 'raw', 'MANUAL', '${key}', 'h', 'attacker');`;

    test('unbalanced entry fails at COMMIT', async () => {
        const id = '00000000-0000-0000-0000-000000000001';
        await expect(raw(header(id, 900, 'raw-unbalanced') + `
            INSERT INTO ledger.journal_lines (entry_id, line_no, business_id, account_code, debit, credit)
            VALUES ('${id}', 1, '${BIZ}', '1010', 500, 0), ('${id}', 2, '${BIZ}', '4010', 0, 400);`))
            .rejects.toThrow(/LEDGER_UNBALANCED/);
    });

    test('entry with a single line or no lines fails at COMMIT', async () => {
        const id = '00000000-0000-0000-0000-000000000002';
        await expect(raw(header(id, 901, 'raw-oneline') + `
            INSERT INTO ledger.journal_lines (entry_id, line_no, business_id, account_code, debit, credit)
            VALUES ('${id}', 1, '${BIZ}', '1010', 500, 0);`)).rejects.toThrow(/LEDGER_UNBALANCED/);
        await expect(raw(header('00000000-0000-0000-0000-000000000003', 902, 'raw-nolines'))).rejects.toThrow(/LEDGER_UNBALANCED/);
    });

    test('a line cannot be both debit and credit, or negative', async () => {
        const id = '00000000-0000-0000-0000-000000000004';
        await expect(raw(header(id, 903, 'raw-both') + `
            INSERT INTO ledger.journal_lines (entry_id, line_no, business_id, account_code, debit, credit)
            VALUES ('${id}', 1, '${BIZ}', '1010', 5, 5), ('${id}', 2, '${BIZ}', '4010', 0, 0);`)).rejects.toThrow(/check/i);
        await expect(raw(header(id, 903, 'raw-neg') + `
            INSERT INTO ledger.journal_lines (entry_id, line_no, business_id, account_code, debit, credit)
            VALUES ('${id}', 1, '${BIZ}', '1010', -5, 0), ('${id}', 2, '${BIZ}', '4010', 0, -5);`)).rejects.toThrow(/check/i);
    });

    test('posted entries and lines cannot be updated, deleted or truncated — even by a superuser', async () => {
        await expect(raw(`UPDATE ledger.journal_lines SET debit = debit + 1 WHERE business_id = '${BIZ}'`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
        await expect(raw(`UPDATE ledger.journal_entries SET description = 'edited'`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
        await expect(raw(`DELETE FROM ledger.journal_entries`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
        await expect(superDb.exec(`TRUNCATE ledger.journal_lines CASCADE`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
        await expect(superDb.exec(`DELETE FROM ledger.journal_lines`)).rejects.toThrow(/LEDGER_IMMUTABLE/);
        expect(await ledger.customerBalance(BIZ, 'cust_1')).toBe(30100n);
    });

    test('an account with postings cannot change type or control role', async () => {
        await expect(raw(`UPDATE ledger.accounts SET type = 'REVENUE' WHERE business_id = '${BIZ}' AND code = '1010'`))
            .rejects.toThrow(/LEDGER_ACCOUNT_RULE/);
        await expect(raw(`UPDATE ledger.accounts SET control_party = NULL WHERE business_id = '${BIZ}' AND code = '1200'`))
            .rejects.toThrow(/LEDGER_ACCOUNT_RULE/);
    });
});

describe('tenant isolation (row-level security)', () => {
    test('another business sees none of vendor_A\'s data', async () => {
        await ledger.postEntry(credit('tx_b1', 1234n, 'cust_1', OTHER), 'vendor_B');
        expect(await ledger.customerBalance(OTHER, 'cust_1')).toBe(1234n); // same customer id, separate ledger
        expect(await ledger.customerBalance(BIZ, 'cust_1')).toBe(30100n);
        const tb = await ledger.trialBalance(OTHER);
        expect(tb.totalDebit).toBe(1234n);
    });

    test('with no tenant set, queries return nothing (fail closed)', async () => {
        const { rows } = await db.query(`SELECT count(*)::int AS n FROM ledger.journal_entries`);
        expect(rows[0]).toEqual({ n: 0 });
    });

    test('cannot write rows for another business while scoped to one', async () => {
        await expect(raw(`INSERT INTO ledger.accounts (business_id, code, name, type) VALUES ('${OTHER}', 'X1', 'x', 'ASSET')`))
            .rejects.toThrow(/row-level security/);
    });

    test('a reversal cannot point at another business\'s entry', async () => {
        const other = await ledger.postEntry(credit('tx_b2', 10n, 'cust_9', OTHER), 'vendor_B');
        const rev = reversalEntry({ ...other.entry, businessId: BIZ }, 'cross-tenant', '2026-11-21');
        await expect(ledger.postEntry(rev, 'vendor_A')).rejects.toThrow();
    });
});

describe('reversals, opening balances and period locks', () => {
    test('a reversal restores the balance; an entry can be reversed only once', async () => {
        const orig = await ledger.postEntry(credit('tx_rev', 5000n, 'cust_3'), 'vendor_A');
        const rev = await ledger.postEntry(reversalEntry(orig.entry, 'entered by mistake', '2026-11-21'), 'vendor_A');
        expect(rev.entry.reversalOf).toBe(orig.entry.id);
        expect(await ledger.customerBalance(BIZ, 'cust_3')).toBe(0n);

        // Same reversal again is an idempotent replay ...
        const again = await ledger.postEntry(reversalEntry(orig.entry, 'entered by mistake', '2026-11-21'), 'vendor_A');
        expect(again.replayed).toBe(true);
        // ... and a second, different reversal is refused by the unique constraint.
        const second = { ...reversalEntry(orig.entry, 'x', '2026-11-22'), idempotencyKey: 'reversal:other-key' };
        await expect(ledger.postEntry(second, 'vendor_A')).rejects.toThrow(/reversal_of|unique/i);
        expect(await ledger.customerBalance(BIZ, 'cust_3')).toBe(0n);
    });

    test('opening balances: debtor, advance and zero', async () => {
        const owes = customerOpeningBalanceEntry({ businessId: BIZ, customerId: 'cust_ob1', balanceMinor: 125050n, currency: 'INR', cutoverDate: '2026-11-01' })!;
        const adv = customerOpeningBalanceEntry({ businessId: BIZ, customerId: 'cust_ob2', balanceMinor: -3000n, currency: 'INR', cutoverDate: '2026-11-01' })!;
        expect(customerOpeningBalanceEntry({ businessId: BIZ, customerId: 'z', balanceMinor: 0n, currency: 'INR', cutoverDate: '2026-11-01' })).toBeNull();
        await ledger.postEntry(owes, 'migration');
        await ledger.postEntry(adv, 'migration');
        expect(await ledger.customerBalance(BIZ, 'cust_ob1')).toBe(125050n);
        expect(await ledger.customerBalance(BIZ, 'cust_ob2')).toBe(-3000n);
        expect((await ledger.trialBalance(BIZ)).balanced).toBe(true);
    });

    test('period lock blocks back-dated postings and only moves forward', async () => {
        await ledger.lockPeriod(BIZ, '2026-10-31', 'accountant');
        const backdated = khataEntry({ businessId: BIZ, transactionId: 'tx_old', customerId: 'cust_1', type: 'CREDIT', amountMinor: 1n, currency: 'INR', entryDate: '2026-10-15' });
        await expect(ledger.postEntry(backdated, 'vendor_A')).rejects.toBeInstanceOf(LedgerPeriodLocked);
        await expect(ledger.lockPeriod(BIZ, '2026-09-30', 'someone')).rejects.toBeInstanceOf(LedgerValidationError);
        const current = { ...backdated, entryDate: '2026-11-21', idempotencyKey: 'khata:tx_new' };
        await expect(ledger.postEntry(current, 'vendor_A')).resolves.toBeTruthy();
    });

    test('every error from the DB surfaces as a typed LedgerError, never a raw driver error for rule breaks', async () => {
        const e = credit('tx_typed', 1n);
        const err = await ledger.postEntry({ ...e, lines: [e.lines[0], { ...e.lines[1], accountCode: '9999' }] }, 'x').catch(x => x);
        expect(err).toBeInstanceOf(LedgerError);
    });
});

describe('posting rules', () => {
    test('ledger dates use the business timezone, not UTC', () => {
        const instant = new Date('2026-11-20T19:00:00Z'); // 00:30 IST on the 21st
        expect(businessDate(instant, 'Asia/Kolkata')).toBe('2026-11-21');
        expect(businessDate(instant, 'America/New_York')).toBe('2026-11-20');
    });

    test('khata keys are deterministic per source transaction', () => {
        expect(credit('abc', 1n).idempotencyKey).toBe('khata:abc');
        expect(payment('abc', 1n).lines[1]).toMatchObject({ accountCode: '1200', credit: 1n, partyId: 'cust_1' });
    });
});
