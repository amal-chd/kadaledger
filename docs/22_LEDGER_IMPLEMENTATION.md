# 22 — Ledger implementation (ADR-001)

**Status:** built and tested against a real Postgres engine (PGlite, Postgres 18.6). **Not deployed. No production database exists yet.** Nothing posts to a ledger until `LEDGER_DATABASE_URL` is set, and the Khata write path writes no outbox events until `LEDGER_OUTBOX_ENABLED=true`.

## Data flow

```
 Web / mobile client
        │  POST /api/transactions  (Idempotency-Key)
        ▼
 ┌──────────────── Firestore transaction (atomic) ────────────────┐
 │ customers/{c}/transactions/{tx}   vendors/{v}/transactions/{tx} │
 │ customer.balance += Δ             vendor.totalPending += Δ      │
 │ vendors/{v}/ledger_outbox/{tx}  ← only if LEDGER_OUTBOX_ENABLED │
 └────────────────────────────────────────────────────────────────┘
        │  GET /api/cron/ledger-relay  (CRON_SECRET)
        ▼
 LedgerService.postEntry(khataEntry(event))   key = khata:<tx>
        ▼
 Postgres  ledger.journal_entries / journal_lines   (source of truth)
        ▼
 ledger.party_balances, ledger.account_balances  (derived views)
```

Invoices follow the same path with a `JOURNAL` event (pre-built AR / Sales / Tax lines, `invoice:<id>` key) written in the invoice's Firestore transaction.

Firestore stays the system the existing apps read from during the transition; Postgres becomes authoritative per business at its cutover.

## Code map

| File | Role |
|---|---|
| `db/migrations/0001_ledger_core.sql` | Schema, invariants, RLS |
| `lib/ledger/sql.ts` | DB interface, `pg` adapter, migration runner |
| `lib/ledger/posting-rules.ts` | Event → balanced entry (Khata credit/payment, opening balance, reversal); business-timezone dates |
| `lib/ledger/ledger-service.ts` | The only writer: idempotent atomic posting, balances, trial balance, period lock, cutover |
| `lib/ledger/outbox.ts` | Outbox event, relay with race-safe ordering, retry/backoff policy |
| `lib/ledger/reconciliation.ts` | Read-only legacy reconciliation, cutover plan, CSV |
| `app/api/cron/ledger-relay/route.ts` | Relay loop (Firestore I/O) |
| `scripts/ledger/migrate.ts`, `scripts/ledger/reconcile.ts` | `npm run ledger:migrate`, `npm run ledger:reconcile -- --vendor=<id>` |

## Invariants and where they are enforced

| Invariant | Service | Database | Test |
|---|---|---|---|
| Entry balanced, ≥2 lines, non-zero | ✓ | deferred constraint trigger | raw-SQL tests bypass the service |
| Line is debit xor credit, ≥0, integer | ✓ | CHECK, bigint | ✓ |
| One currency per entry | ✓ | single `currency` column on entry | ✓ |
| AR/AP lines name the customer/supplier | ✓ | trigger via `accounts.control_party` | ✓ |
| Posted data immutable | — | UPDATE/DELETE/TRUNCATE triggers (also blocks superuser) | ✓ |
| No duplicate posting | key + request hash | UNIQUE (business, idempotency_key) | replay, conflict, 5 concurrent posts |
| One reversal per entry | — | UNIQUE (reversal_of) | ✓ |
| No posting into locked period | — | trigger | ✓ |
| Gapless entry numbers per business | counter row lock | UNIQUE (business, entry_number) | replay doesn't consume a number |
| Tenant isolation | `set_config('app.business_id')` per tx | FORCE RLS; unset tenant → 0 rows | tested as non-superuser role |
| Account type fixed once used | — | trigger | ✓ |

## Rollout (in order — each step is reversible until step 6)

1. **Provision Postgres** (owner). Managed Postgres ≥15, region chosen for data residency (India for Indian merchants under the DPDP Act). Create an app role **without** `BYPASSRLS` and not the table owner's superuser.
2. `LEDGER_DATABASE_URL=… npm run ledger:migrate` against staging, then production.
3. **Firestore index**: collection group `ledger_outbox`, fields `status ASC, nextAttemptAt ASC`.
4. **Reconcile** every vendor read-only: `npm run ledger:reconcile -- --vendor=<id>` → CSV + JSON. Review mismatches with the vendor. Nothing is changed by this step.
5. Set `LEDGER_OUTBOX_ENABLED=true` in Vercel. Outbox events accumulate as PENDING; the relay leaves them waiting because no business has a cutover yet. Add the cron entry for `/api/cron/ledger-relay` (e.g. every 5 minutes) to `vercel.json` under `crons`.
6. **Cutover per business** (see below). From this point that business's ledger is live.
7. Later: switch balance reads in the API to the ledger, keep `customer.balance` as a projection written from `balanceMinor`, add a nightly projection-vs-ledger check.

## Cutover procedure (L-05 — built)

Run per vendor. Scripts load `.env`, not `.env.local`: export `FIREBASE_*` and `LEDGER_DATABASE_URL` in the shell first.

```bash
# 1. Dry run — reads only, writes reconciliation/<vendor>-<time>.{csv,json}
npm run ledger:cutover -- --vendor=<id>

# 2. Commit — after taking a Firestore export and reviewing the CSV
npm run ledger:cutover -- --vendor=<id> --commit --project=<firebase project id> \
    --backup=<path to the export> --performed-by=<name> [--accept-recorded-balances]
```

What `--commit` does (`lib/ledger/cutover.ts`):

| Step | Where | Effect | If it stops here |
|---|---|---|---|
| 1. `ledger.state = CUTTING_OVER` | Firestore vendor doc (compare-and-set) | Bulk import returns 409; deleting a customer with a balance returns 409; new customers are created `ledgerTracked` | Khata keeps working; re-run continues |
| 2. Snapshot each customer | One Firestore transaction per customer | Reads balance + transactions, marks that customer's PENDING events `INCLUDED_IN_OPENING`, sets `customer.ledgerTracked = true`. Repeats until no new customers appear | Safe to re-snapshot: included events are inside the balance |
| 3. Reconcile + plan | in memory | Blocked on unreadable balances, or on mismatches without `--accept-recorded-balances` | Exit 3, state stays CUTTING_OVER |
| 4. `applyCutover` | **One Postgres transaction** | All opening entries + receivables check + `ledger.cutovers` row | Nothing committed → re-run from step 2 |
| 5. `ledger.state = LIVE` | Firestore | Recorded with report checksum | Re-run sees the ledger cutover and only does this step |
| 6. Safety-net sweep | Firestore, per straggler | Tracks any untracked zero-balance customer; reports (exit code 4) any untracked customer **with** a balance | Re-run repeats the sweep |

**Why it is exactly-once:** `POST /api/transactions` emits an outbox event iff the customer doc has `ledgerTracked: true`, and it reads that doc inside its own Firestore transaction. The snapshot sets the flag in the transaction that reads the balance. Firestore serialises the two on the customer doc, so a write is either before the snapshot (inside the opening balance; any event it emitted is marked included) or after it (sees the flag, emits an event that stays PENDING until the relay posts it after the cutover row exists). Customers created after step 1 are tracked at creation (`POST /api/customers` reads the vendor state in its transaction).

*Design note (found on the emulator):* the first version read the **vendor** doc inside every Khata transaction. Because that transaction also updates the vendor doc (`totalPending`), concurrent writes for one vendor deadlocked on lock upgrades (`ABORTED: Transaction lock timeout`). The per-customer flag removes the vendor read entirely.

**Proof by test:**
- `npm run test:emulator` (needs Java 21; uses a `demo-` Firebase project, so never touches real Firebase): real route handlers on the Firestore emulator + Postgres (PGlite). A full cutover with the real write route firing continuously — 948 writes during the cutover in the last run, and 1,599 with the outbox enabled early (644 events included in openings, 960 relayed) — ends with every customer's ledger balance equal to Firestore. Also: idempotent retries, 10 concurrent retries → one increment, 10 concurrent different credits on one customer, 20 across one vendor, relay crash-replay, guards.
- `tests/cutover.test.ts` (in-memory model) lands Khata writes before *every* store operation, adds a customer mid-cutover, simulates a crash between steps 4 and 5, and blocks and resumes a cutover. In every case each customer's ledger balance equals their Firestore balance afterwards, and every event ends up POSTED or INCLUDED. Removing the marking in step 2 makes the test fail with a double count (checked by mutation).

## Known gaps

- **Emulator ≠ production.** The protocol now runs on the Firestore emulator (18 tests). Production Firestore has the same transaction semantics but different latency and contention behaviour, so **still rehearse a cutover on a staging copy** before any real vendor.
- Large customers: one snapshot transaction can mark at most ~450 pending events (Firestore's 500-write limit). Fine unless the outbox was enabled long before the cutover.
- `DELETE /api/customers/[id]` for non-ledger vendors still doesn't adjust `totalPending` (existing behaviour).
- Invoices, supplier bills and manual journals still write the old Firestore `journal_entries`; they move to `LedgerService` after cutover tooling exists (L-05).
- Customer edits that delete transactions (`DELETE /api/customers/[id]`) have no ledger equivalent yet; after cutover they must post reversals instead (L-06).
- Tax on Khata credits: posted as plain Sales 4010 with no tax split. Needs an accountant's rule per market (ADR-001 open point b).
