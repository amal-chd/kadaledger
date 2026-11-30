-- 0001_ledger_core.sql
-- Double-entry ledger (ADR-001). Journal lines are the source of truth;
-- every balance is derived from them.
--
-- Invariants enforced by the database, not by application code:
--   * every entry has >= 2 lines and sum(debit) = sum(credit) > 0   (deferred constraint trigger)
--   * a line is either a debit or a credit, never negative            (CHECK)
--   * one currency per entry; amounts are bigint minor units          (column types)
--   * lines on control accounts (AR/AP) name the customer/supplier    (deferred constraint trigger)
--   * posted entries and lines can never be updated, deleted or truncated
--   * one entry per (business, idempotency key); one reversal per entry (UNIQUE)
--   * no posting into a locked period                                 (trigger)
--   * entry numbers are gapless per business                          (counter row, same tx)
--   * tenant isolation via row-level security on app.business_id     (FORCE RLS)

CREATE SCHEMA IF NOT EXISTS ledger;

-- ---------------------------------------------------------------- accounts
CREATE TABLE ledger.accounts (
    business_id    text        NOT NULL,
    code           text        NOT NULL CHECK (code ~ '^[0-9A-Za-z._-]{1,32}$'),
    name           text        NOT NULL CHECK (length(name) BETWEEN 1 AND 200),
    type           text        NOT NULL CHECK (type IN ('ASSET','LIABILITY','EQUITY','REVENUE','EXPENSE')),
    control_party  text        CHECK (control_party IN ('CUSTOMER','SUPPLIER')),
    is_active      boolean     NOT NULL DEFAULT true,
    created_at     timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (business_id, code)
);

-- ------------------------------------------------------- numbering / locks
CREATE TABLE ledger.entry_counters (
    business_id  text   PRIMARY KEY,
    last_number  bigint NOT NULL CHECK (last_number >= 0)
);

CREATE TABLE ledger.period_locks (
    business_id     text        PRIMARY KEY,
    locked_through  date        NOT NULL,
    locked_by       text        NOT NULL,
    locked_at       timestamptz NOT NULL DEFAULT now()
);

-- Records that a business has been migrated to the ledger (ADR-001 cutover).
CREATE TABLE ledger.cutovers (
    business_id        text        PRIMARY KEY,
    cutover_at         timestamptz NOT NULL,
    currency           char(3)     NOT NULL,
    customers_migrated integer     NOT NULL CHECK (customers_migrated >= 0),
    total_receivable   bigint      NOT NULL,
    report_checksum    text        NOT NULL,
    performed_by       text        NOT NULL,
    created_at         timestamptz NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------- journal entries
CREATE TABLE ledger.journal_entries (
    id               uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
    business_id      text        NOT NULL,
    entry_number     bigint      NOT NULL CHECK (entry_number > 0),
    entry_date       date        NOT NULL,
    currency         char(3)     NOT NULL CHECK (currency ~ '^[A-Z]{3}$'),
    description      text        NOT NULL CHECK (length(description) <= 500),
    source_type      text        NOT NULL CHECK (source_type IN (
                         'KHATA_CREDIT','KHATA_PAYMENT','OPENING_BALANCE','MANUAL',
                         'INVOICE','BILL','PAYMENT','REVERSAL')),
    source_id        text,
    idempotency_key  text        NOT NULL CHECK (length(idempotency_key) BETWEEN 8 AND 200),
    request_hash     text        NOT NULL,
    reversal_of      uuid,
    posted_by        text        NOT NULL,
    posted_at        timestamptz NOT NULL DEFAULT now(),
    UNIQUE (id, business_id),
    UNIQUE (business_id, idempotency_key),
    UNIQUE (business_id, entry_number),
    UNIQUE (reversal_of),
    FOREIGN KEY (reversal_of, business_id) REFERENCES ledger.journal_entries (id, business_id),
    CHECK ((source_type = 'REVERSAL') = (reversal_of IS NOT NULL))
);

CREATE INDEX journal_entries_business_date ON ledger.journal_entries (business_id, entry_date);
CREATE INDEX journal_entries_source ON ledger.journal_entries (business_id, source_type, source_id);

-- ------------------------------------------------------------ journal lines
CREATE TABLE ledger.journal_lines (
    entry_id      uuid   NOT NULL,
    line_no       int    NOT NULL CHECK (line_no >= 1),
    business_id   text   NOT NULL,
    account_code  text   NOT NULL,
    debit         bigint NOT NULL DEFAULT 0 CHECK (debit >= 0),
    credit        bigint NOT NULL DEFAULT 0 CHECK (credit >= 0),
    party_type    text   CHECK (party_type IN ('CUSTOMER','SUPPLIER')),
    party_id      text,
    description   text   CHECK (length(description) <= 500),
    PRIMARY KEY (entry_id, line_no),
    FOREIGN KEY (entry_id, business_id) REFERENCES ledger.journal_entries (id, business_id),
    FOREIGN KEY (business_id, account_code) REFERENCES ledger.accounts (business_id, code),
    CHECK ((debit > 0) <> (credit > 0)),
    CHECK ((party_type IS NULL) = (party_id IS NULL))
);

CREATE INDEX journal_lines_account ON ledger.journal_lines (business_id, account_code);
CREATE INDEX journal_lines_party ON ledger.journal_lines (business_id, party_type, party_id, account_code)
    WHERE party_id IS NOT NULL;

-- ------------------------------------------------------- balance invariant
CREATE FUNCTION ledger.assert_entry_valid(p_entry uuid) RETURNS void
LANGUAGE plpgsql AS $$
DECLARE
    n int; d numeric; c numeric; bad text;
BEGIN
    SELECT count(*), coalesce(sum(debit), 0), coalesce(sum(credit), 0)
      INTO n, d, c
      FROM ledger.journal_lines WHERE entry_id = p_entry;

    IF n < 2 THEN
        RAISE EXCEPTION 'LEDGER_UNBALANCED: entry % has % line(s); at least 2 required', p_entry, n
            USING ERRCODE = 'check_violation';
    END IF;
    IF d <> c OR d = 0 THEN
        RAISE EXCEPTION 'LEDGER_UNBALANCED: entry % debits % <> credits %', p_entry, d, c
            USING ERRCODE = 'check_violation';
    END IF;

    SELECT a.code INTO bad
      FROM ledger.journal_lines l
      JOIN ledger.accounts a ON a.business_id = l.business_id AND a.code = l.account_code
     WHERE l.entry_id = p_entry
       AND (NOT a.is_active
            OR (a.control_party IS NOT NULL AND (l.party_type IS DISTINCT FROM a.control_party)))
     LIMIT 1;
    IF bad IS NOT NULL THEN
        RAISE EXCEPTION 'LEDGER_ACCOUNT_RULE: entry % posts to account % (inactive, or control account without matching party)', p_entry, bad
            USING ERRCODE = 'check_violation';
    END IF;
END $$;

CREATE FUNCTION ledger.trg_check_entry() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF TG_TABLE_NAME = 'journal_entries' THEN
        PERFORM ledger.assert_entry_valid(NEW.id);
    ELSE
        PERFORM ledger.assert_entry_valid(NEW.entry_id);
    END IF;
    RETURN NULL;
END $$;

-- Deferred: evaluated at COMMIT, after all lines of the entry are inserted.
CREATE CONSTRAINT TRIGGER entry_balanced
    AFTER INSERT ON ledger.journal_entries
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION ledger.trg_check_entry();

CREATE CONSTRAINT TRIGGER line_entry_balanced
    AFTER INSERT ON ledger.journal_lines
    DEFERRABLE INITIALLY DEFERRED
    FOR EACH ROW EXECUTE FUNCTION ledger.trg_check_entry();

-- ------------------------------------------------------------ immutability
CREATE FUNCTION ledger.trg_immutable() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    RAISE EXCEPTION 'LEDGER_IMMUTABLE: % on % is not allowed; post a reversal instead', TG_OP, TG_TABLE_NAME
        USING ERRCODE = 'insufficient_privilege';
END $$;

CREATE TRIGGER journal_entries_immutable
    BEFORE UPDATE OR DELETE ON ledger.journal_entries
    FOR EACH ROW EXECUTE FUNCTION ledger.trg_immutable();
CREATE TRIGGER journal_lines_immutable
    BEFORE UPDATE OR DELETE ON ledger.journal_lines
    FOR EACH ROW EXECUTE FUNCTION ledger.trg_immutable();
CREATE TRIGGER journal_entries_no_truncate
    BEFORE TRUNCATE ON ledger.journal_entries
    FOR EACH STATEMENT EXECUTE FUNCTION ledger.trg_immutable();
CREATE TRIGGER journal_lines_no_truncate
    BEFORE TRUNCATE ON ledger.journal_lines
    FOR EACH STATEMENT EXECUTE FUNCTION ledger.trg_immutable();
CREATE TRIGGER cutovers_immutable
    BEFORE UPDATE OR DELETE ON ledger.cutovers
    FOR EACH ROW EXECUTE FUNCTION ledger.trg_immutable();

-- An account's type/control role cannot change once it has postings.
CREATE FUNCTION ledger.trg_account_guard() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF (NEW.type IS DISTINCT FROM OLD.type OR NEW.control_party IS DISTINCT FROM OLD.control_party)
       AND EXISTS (SELECT 1 FROM ledger.journal_lines
                    WHERE business_id = OLD.business_id AND account_code = OLD.code) THEN
        RAISE EXCEPTION 'LEDGER_ACCOUNT_RULE: account % has postings; type/control cannot change', OLD.code
            USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.code <> OLD.code OR NEW.business_id <> OLD.business_id THEN
        RAISE EXCEPTION 'LEDGER_ACCOUNT_RULE: account identity cannot change' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER accounts_guard BEFORE UPDATE ON ledger.accounts
    FOR EACH ROW EXECUTE FUNCTION ledger.trg_account_guard();

-- ----------------------------------------------------------- period locks
CREATE FUNCTION ledger.trg_period_lock() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE lock_date date;
BEGIN
    SELECT locked_through INTO lock_date FROM ledger.period_locks WHERE business_id = NEW.business_id;
    IF lock_date IS NOT NULL AND NEW.entry_date <= lock_date THEN
        RAISE EXCEPTION 'LEDGER_PERIOD_LOCKED: % is on or before the locked date %', NEW.entry_date, lock_date
            USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
END $$;

CREATE TRIGGER journal_entries_period_lock BEFORE INSERT ON ledger.journal_entries
    FOR EACH ROW EXECUTE FUNCTION ledger.trg_period_lock();

-- ---------------------------------------------------------- derived views
CREATE VIEW ledger.account_balances WITH (security_invoker = true) AS
SELECT l.business_id, l.account_code, e.currency,
       sum(l.debit)  AS total_debit,
       sum(l.credit) AS total_credit
  FROM ledger.journal_lines l
  JOIN ledger.journal_entries e ON e.id = l.entry_id
 GROUP BY l.business_id, l.account_code, e.currency;

-- Customer receivable / supplier payable per party, from control-account lines.
CREATE VIEW ledger.party_balances WITH (security_invoker = true) AS
SELECT l.business_id, l.party_type, l.party_id, l.account_code, e.currency,
       sum(l.debit) - sum(l.credit) AS net_debit
  FROM ledger.journal_lines l
  JOIN ledger.journal_entries e ON e.id = l.entry_id
  JOIN ledger.accounts a ON a.business_id = l.business_id AND a.code = l.account_code
 WHERE a.control_party IS NOT NULL
 GROUP BY l.business_id, l.party_type, l.party_id, l.account_code, e.currency;

-- --------------------------------------------------------- tenant isolation
-- The application sets `SET LOCAL app.business_id = '<vendorId>'` in every
-- transaction. FORCE makes this apply to the table owner too, so a missing
-- SET returns no rows instead of every tenant's rows.
DO $$
DECLARE t text;
BEGIN
    FOREACH t IN ARRAY ARRAY['accounts','entry_counters','period_locks','cutovers','journal_entries','journal_lines'] LOOP
        EXECUTE format('ALTER TABLE ledger.%I ENABLE ROW LEVEL SECURITY', t);
        EXECUTE format('ALTER TABLE ledger.%I FORCE ROW LEVEL SECURITY', t);
        EXECUTE format(
            'CREATE POLICY tenant_isolation ON ledger.%I USING (business_id = current_setting(''app.business_id'', true)) '
            'WITH CHECK (business_id = current_setting(''app.business_id'', true))', t);
    END LOOP;
END $$;
