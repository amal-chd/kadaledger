# DETAILED IMPLEMENTATION BACKLOG & ENGINEERING EPICS

**Author:** Chief Product Officer & Principal Software Architect  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 0. Verified P0 backlog (2026-11-21) — do these before any new module

Derived from the verified audit ([04](04_EXISTING_SYSTEM_AUDIT_REPORT.md)). Status is factual: **Done** means implemented *and* covered by a passing automated test or build; **Done (code)** means implemented and type-checked but not yet exercised against Firestore.

| ID | Task | Business value | Implementation | Depends on | Acceptance criteria | Tests | Status |
|---|---|---|---|---|---|---|---|
| P0-01 | Put the code under version control and CI | Can diff, review and roll back what is deployed | `git init`, push to private remote, CI running `tsc`, `jest`, `next build` | — | Every deploy maps to a commit; CI red blocks merge | CI itself | **Open (owner)** |
| P0-02 | Remove forgeable JWT fallback secret (SEC-01) | Nobody can mint admin tokens | `lib/jwt-secret.ts`, 18 call sites | — | No literal secret in code; prod throws if `JWT_SECRET` unset | `financial-integrity.test.ts` › JWT | **Done** — *confirm `JWT_SECRET` (≥32 chars) is set in Vercel before deploying* |
| P0-03 | Firestore-emulator integration tests for posting routes | Proves idempotency/atomicity end-to-end | `npm run test:emulator` (`tests/emulator/`, `jest.emulator.config.js`, `firebase.json` on ports 8187/4487/4587, demo project) | — | Duplicate key → one doc, one increment; 404/400 write nothing; concurrent writes all land; full cutover under traffic consistent | 18 emulator tests | **Done** |
| P0-04 | Clients send `Idempotency-Key` | Retries on bad networks stop double-posting | `lib/client/khata-entry.ts`: one key per entry attempt, kept on retryable errors; amount sent as typed | mobile repo access | Network-retry posts once | 4 unit tests + emulator retry tests | **Done for web** (both entry forms). **Open for the production mobile app** — its source isn't in this repo |
| P0-05 | Decide ledger source of truth (FIN-06) | Reports, balances and future modules agree | [ADR-001](21_ADR_001_LEDGER_SOURCE_OF_TRUTH_AND_BACKEND.md) | — | ADR accepted | — | **Done** — accepted 2026-11-21 |
| P0-06 | Read-only balance reconciliation report | Find existing drift before migrating anything | `lib/ledger/reconciliation.ts`, `npm run ledger:reconcile` | — | Lists every mismatch/anomaly with exact amounts; CSV safe against formula injection | 7 tests | **Done (code)** — not yet run on real data |
| P0-07 | Replace shared admin password (SEC-02, SEC-08) | Per-admin identity, auditability | `admins` collection, bcrypt, MFA, `role` checked on every route | P0-01 | No shared credential; vendor routes reject admin tokens | route tests | **Partly done** — admin tokens refused on vendor routes (SEC-08). Per-admin accounts + MFA still open |
| P0-08 | Guard migration scripts | Prevent accidental prod writes | `ledger:cutover --commit` requires `--project` = `FIREBASE_PROJECT_ID`, an existing `--backup` path and `--performed-by` | — | Script refuses without them | manual check | **Done for ledger:cutover**; old `migrate-*.ts` scripts unchanged — don't use them |
| P0-09 | Razorpay verify hardening (SEC-06/07) | Payments can't be replayed or misapplied | Store used `payment_id`s; bind order to vendor at create; constant-time compare; integer paise | Razorpay **test** keys | Replay → 409; other vendor → 403 | integration (test mode) | **Done (code)** — `lib/payments/subscription-payments.ts`; 6 unit + 6 emulator tests with mocked Razorpay. *Verify once with Razorpay test keys before deploying* |
| P0-10 | Rate limiting on auth/public/reminder routes (SEC-03) | Brute force and WhatsApp spam | Upstash/Redis sliding window or Vercel firewall rules | infra choice | 429 after threshold | route tests | **Done** — `lib/rate-limit.ts` (Firestore counters, hashed identities, fail-open); 3 emulator tests. *Enable Firestore TTL on `rate_limits.expireAt`* |
| P0-11 | Strict transaction input (FIN-01) | No silent wrong-sign entries | `lib/ledger/legacy-transaction-input.ts` | — | Unknown type/negative/malformed → 400 | 10 tests | **Done** |
| P0-12 | Idempotent Khata posting (FIN-02) | No duplicates on retry | `runTransaction` check-and-create keyed by `Idempotency-Key` | — | Replay returns original; key reuse with different payload → 409 | covered by P0-03 | **Done (code)** |
| P0-13 | Immutable, idempotent journal posting (FIN-03) | Posted entries can't be overwritten | server IDs, `create()`, account validation, integer-string amounts | — | Client `id` ignored; unknown account → 400; success returns 201 (was 400) | covered by P0-03 | **Done (code)** |
| P0-14 | Exact money parsing & currency precision (FIN-04/05) | Correct amounts in every currency | `money.ts`, journal validator, invoice/bill routes | — | No float in parse/multiply/allocate; JPY/KWD correct; mixed-currency entry rejected | 15 tests | **Done** |
| P0-15 | Fix build-breaking type errors | `next build` succeeds | tsconfig ES2020 + 3 fixes | — | `tsc` 0 errors; build passes | build | **Done** |
| P0-16 | Replace the `mobile/` mockup with a real app | No fake data or placeholder money actions | Flutter app rebuilt on the real API: auth, dashboard, customers, customer detail, entry sheet, entries, reports, settings (`mobile/README.md`) | — | Runs on iOS Simulator against the local API; payment posted end to end with idempotency key | 14 Flutter tests + manual simulator walk-through | **Done** — offline queue, push, invoices/suppliers screens and translations still open |
| L-01 | Ledger schema with DB-enforced invariants | Ledger cannot be corrupted by app bugs | `db/migrations/0001_ledger_core.sql` | P0-05 | All invariants in doc 22 enforced in SQL | raw-SQL tests on Postgres | **Done** |
| L-02 | LedgerService: idempotent atomic posting, balances, trial balance, period lock | Single correct writer | `lib/ledger/ledger-service.ts` | L-01 | Replay/conflict/concurrency/RLS behave as specified | 24 tests | **Done** |
| L-03 | Outbox write + relay | Khata activity reaches the ledger without double posting | `lib/ledger/outbox.ts`, `/api/cron/ledger-relay`, flag `LEDGER_OUTBOX_ENABLED` | L-02 | Exactly-once effect; waits before cutover; race-safe vs cutover | 9 tests (Firestore side untested) | **Done (code)** |
| L-04 | Provision Postgres + run migrations + Firestore index | Ledger exists | doc 22 rollout 1–3 | owner | `ledger:migrate` reports up to date | — | **Open (owner: host/region)** |
| L-05 | Cutover snapshot-and-mark + guarded cutover command | Businesses can move to the ledger | `lib/ledger/cutover.ts`, `cutover-firestore.ts`, `npm run ledger:cutover`; per-customer `ledgerTracked` flag; tracked-at-birth customers; 409 guards on invoices/import/delete-with-balance; post-live sweep | L-03 | Ledger = Firestore per customer under concurrent traffic; atomic apply; crash-resume | 8 model tests + mutation checks + 4 emulator e2e tests | **Done** — rehearse on staging before real vendors |
| L-06a | Invoices through the ledger | Ledger vendors can invoice again; tax split reaches the GL | `JOURNAL` outbox events; invoice route rewritten as one Firestore transaction (invoice + history entry + balance + totalPending + outbox/legacy journal), idempotent, strict line validation | L-05 | Ledger = Firestore under concurrent invoice traffic | 2 PGlite + 4 emulator tests + e2e traffic | **Done** |
| L-06b | Supplier bills and manual journals through the ledger; customer deletes become reversals | One ledger for all money movement | — | L-06a | No writes to Firestore `journal_entries` for ledger vendors | route tests | Open |
| L-07 | Read balances from ledger; `customer.balance` becomes a projection + nightly drift check | UI shows ledger truth | — | L-05 | Projection drift reported, never silently overwritten | tests | Open |
| F-01 | Supplier khata (app + API) | Parity with Khatabook/OkCredit; "you owe" side | `/api/suppliers/[id]`, `/entries`, reverse; app Suppliers tab, detail, form | — | Purchase/pay/undo/delete rules; idempotent | 2 emulator + app tests; simulator walk-through | **Done** — supplier entries are not yet posted to the Postgres ledger (L-08) |
| F-02 | Undo an entry as a reversal | Fix mistakes without losing the audit trail | `reversePartyEntry`, `/api/transactions/[id]/reverse`; app entry sheet | — | Opposite entry, links, balance restored, idempotent, ledger outbox for tracked customers | 3 emulator tests; simulator | **Done** |
| F-03 | PDF statements | Core competitor feature; dispute resolution | On-device PDF (opening/running/closing), share sheet | — | Correct balances incl. reversals | statement tests; rendered and checked | **Done** — needs Unicode fonts for non-Latin names (F-07) |
| F-04 | Due dates + overdue | Collections | `dueDate` on customers/suppliers; chips, filter, Home section | — | Validated YYYY-MM-DD | emulator + app tests | **Done** (no automatic sending yet — F-06) |
| F-05 | UPI pay link in reminders | One-tap collection (OkCredit parity) | Business UPI ID; NPCI `upi://pay` link | — | Exact amount; INR only | app tests | **Done** — payments are not auto-recorded (needs a gateway) |
| F-06 | Automatic due-date reminders (WhatsApp Business API / SMS) | Collections without effort | Provider integration + scheduler | owner: provider accounts | — | — | Open |
| F-07 | Languages + Unicode PDF fonts (Hindi, Malayalam, Tamil, Arabic RTL) | Indian + Gulf markets | ARB/intl, bundled Noto fonts, native-speaker review | translators | — | — | Open |
| F-08 | Offline queue | Top competitor complaint | Drift local DB + idempotent sync (server side already safe) | — | — | — | Open — next priority |
| L-08 | Supplier (AP) entries into the Postgres ledger | Complete double-entry | Cutover must migrate supplier opening balances first | L-05 | — | — | Open |
| A-01 | Registration returned an opaque 500 | Sign-up failures are diagnosable | `isDatabaseConfigured()` / 503 with a non-secret `detail` outside production; register rewritten: validation with field errors, bcrypt 12, `phone_index` doc created in the same transaction (no duplicate accounts under concurrency) | — | Bad input → 400 + field; duplicate → 409; concurrent duplicates → one account | 3 unit + 4 emulator tests | **Done** — root cause on this machine: `FIREBASE_PRIVATE_KEY` in `.env.local` is not a PEM key (owner must replace it) |
| A-02 | Password rules + change password (web + app) | Account security parity | `lib/auth-validation.ts` (8–128 chars, common/repeated/phone-number passwords refused); `/api/auth/change-password` (rate-limited, verifies current); web Settings › Security card; app Settings › Change password | — | Old password stops working | emulator test | **Done** |
| A-03 | Self-service password reset | Users locked out can recover | Needs an OTP channel (SMS/WhatsApp provider) or verified email | owner: provider | — | — | Open — login now says "Contact support" instead of a dead `#` link |
| A-04 | Per-device sessions, token revocation, login alerts | Lost-phone protection | Token version on vendor doc, session list | — | — | — | Open |
| W-01 | Web customer page: correct reminder text, undo, due date | The web reminder said "advance" for money owed (sign reversed) | `lib/client/reminder.ts` (shared with tests), reverse route, PATCH dueDate | — | Positive balance → "you owe" + UPI link | 3 unit tests; checked in browser | **Done** |
| W-02 | Web supplier detail page | Supplier khata on the web | `/dashboard/suppliers/[id]`: purchase/payment with idempotency key, undo, due date; list links to it; bill form no longer uses `parseFloat` or a "$" label | F-01 | Exact amounts | build + manual check on local stack (payment then undo restores ₹10,740.50) | **Done** |
| M-01 | Marketing site honesty pass | No claims we can't back | Home + features rewritten from real screenshots; removed "India's Best", "10,000+/5,000+ merchants", "24/7", fake newsletter, dead `#` links (social, API docs, resources), fake "Lifetime Unlimited" plan card | — | Every claim matches the product | review | **Done** — testimonials page still needs owner confirmation that quotes are real and consented |
| G-01 | GST invoicing (web + app) | Compete with Vyapar / myBillBook on billing | `lib/gst/gst.ts` (GSTIN check digit, CGST+SGST vs IGST by place of supply, per-line half-up rounding, tax-inclusive prices, round-off, amount in words, FY numbering ≤ 16 chars); `/api/invoices` (atomic: invoice + khata entry + stock + journal/outbox, consecutive numbers via a per-FY counter), `/api/invoices/[id]/cancel` (reversal; number stays used); `/api/gst/summary` GSTR-1 (B2B, B2CL, B2CS, HSN, documents) + CSV; web pages; app Billing › Invoices (create with live preview from a Dart port in `mobile/lib/core/gst_math.dart`, detail, PDF share, cancel); Settings › GST details | — | Same totals on web, app and server; short stock → 409; concurrent invoices get unique consecutive numbers | 10 unit + 6 emulator + 6 Dart tests; simulator walk-through (issue ₹341.00 → stock 24→23, balance +341; cancel → restored) | **Done** — no credit/debit notes, no e-invoice (IRN/QR) or e-way bill; GSTR-1 is a preparation aid, not a filing; businesses without a GSTIN get a plain invoice |
| G-02 | Inventory (web + app) | Stock that reduces when you bill | `lib/inventory/items.ts`, `/api/items`, `/api/items/[id]`, `/api/items/[id]/stock` (thousandths, append-only movements, no negative stock, adjust needs a reason); web Inventory page; app Billing › Items (list, stock value, low-stock filter, add/edit, detail with movements, stock in/adjust) | — | Movement history always sums to stock on hand | emulator tests; simulator walk-through | **Done** — no purchase invoices/batches/expiry yet |
| G-03 | Bill & receipt attachments (web + app) | End disputes with the bill itself | Firebase Storage (server-only rules), `/api/attachments` (type sniffed from bytes: JPEG/PNG/WebP/HEIC/PDF, ≤ 5 MB, ≤ 5 per entry, rate-limited), private download, soft removal; web chips on entries; app entry sheet (camera / photos, re-encoded to JPEG ≤ 1600 px, thumbnails, full-screen viewer, remove) | storage bucket in prod | Another business can't read a file; script disguised as .jpg refused | emulator test; simulator walk-through (gallery photo attached, 40 KB) | **Done** — set `FIREBASE_STORAGE_BUCKET` and deploy `storage.rules` before production |
| G-04 | App lock (app) | Shop phones are shared | `mobile/lib/core/app_lock.dart`: 4–6 digit PIN, PBKDF2-HMAC-SHA256 (20k rounds, random salt) in Keychain/Keystore; Face ID / fingerprint (local_auth); lock on cold start and after background ≥ chosen delay; app-switcher privacy cover; 5th wrong PIN → 30 s cooldown doubling to 1 h, persisted; "Forgot PIN?" signs out | — | PIN never stored; cooldown survives restart | 7 Dart tests incl. RFC PBKDF2 vectors; simulator: set PIN → relaunch → wrong PIN refused → right PIN unlocks | **Done** — biometrics not exercised on the simulator (no enrolled face); test on a device |
| SEC-11 | Cron auth accepted `Bearer undefined` when `CRON_SECRET` unset | Cron endpoints can't be triggered by anyone | `lib/cron-auth.ts` (fail closed, constant-time) | — | Unset secret authorises nothing | 2 tests | **Done** |

---

## 1. Engineering Epics Overview

The transformation backlog is structured into 10 cohesive engineering epics, covering the entire transition from existing-system audit to international production launch.

```
EPIC 1: Architecture, Security Fixes & Double-Entry Accounting Core
EPIC 2: Multi-Tenancy, Multi-Branch & Identity Foundation
EPIC 3: Customer Management & Accounts Receivable Subledger
EPIC 4: Supplier Management & Accounts Payable Subledger
EPIC 5: Invoicing, Billing & Tax Calculation Engine
EPIC 6: Banking & Automated Reconciliation Queue
EPIC 7: Inventory Management & Cost of Goods Sold
EPIC 8: Flutter Mobile App with Reference Design System
EPIC 9: Offline-First SQLite Sync Engine & Idempotency
EPIC 10: Financial Reporting, Customer Portal & Production Deployment
```

---

## 2. Granular Task Backlog

| Task ID | Epic | Description | Priority | Dependencies | Acceptance Criteria | Definition of Done |
|---|---|---|---|---|---|---|
| **TASK-101** | Epic 1 | Eliminate hardcoded admin credentials & insecure JWT fallback | **P0** | None | `/api/auth/login` checks bcrypt hash in Firestore/DB; throw error if `JWT_SECRET` < 32 chars. | Verified via security tests; zero hardcoded passwords. |
| **TASK-102** | Epic 1 | Implement Integer Money Value Object & Currency Math in TypeScript/Dart | **P0** | None | Scaled BigInt arithmetic for all monetary calculations; Banker's rounding. | 100% unit test coverage on arithmetic edge cases. |
| **TASK-103** | Epic 1 | Implement Chart of Accounts (COA) Model & Standard Hierarchy | **P0** | TASK-102 | Seed standard 5-category COA (Assets, Liabilities, Equity, Revenue, Expense). | Schema provisioned and queryable by `businessId`. |
| **TASK-104** | Epic 1 | Implement Immutable Journal Entry Posting Engine with Debit/Credit validation | **P0** | TASK-103 | Enforce `sum(debit) == sum(credit)` atomically; immutable once posted. | Unit tests verify unbalanced journals fail with 400 error. |
| **TASK-105** | Epic 1 | Build Trial Balance, P&L, and Balance Sheet report aggregators | **P0** | TASK-104 | Aggregates journal lines; Trial Balance diff strictly 0. | Verified against test journal entries. |
| **TASK-201** | Epic 2 | Multi-Tenancy & Multi-Branch Schema Implementation | **P1** | TASK-101 | Support multiple businesses per user; branch filtering on transactions. | API routes enforce `X-Business-Id` header validation. |
| **TASK-202** | Epic 2 | Role-Based Access Control (RBAC) Middleware | **P1** | TASK-201 | Enforce permissions for Owner, Admin, Accountant, Manager, Cashier. | Unauthorized roles receive 403 Forbidden. |
| **TASK-301** | Epic 3 | Customer AR Subledger Migration & General Ledger Linkage | **P0** | TASK-104 | Customer balances derived from / reconciled with GL Account 1200. | Zero drift between customer balance and GL. |
| **TASK-302** | Epic 3 | WhatsApp Reminder Cloud API Integration with Tokenized Portal Links | **P1** | TASK-301 | Send automated payment reminder with localized template & HMAC link. | Delivery webhook processed; reminder logged in customer audit. |
| **TASK-401** | Epic 4 | Supplier AP Subledger & Supplier Bills Implementation | **P0** | TASK-104 | Record supplier bills, generate credit/debit lines, track AP aging. | Full Accounts Payable workflow verified in tests. |
| **TASK-501** | Epic 5 | Invoicing Engine with Line Items, Discounts & Multi-Tax | **P0** | TASK-104 | Generate quotes, proformas, invoices; calculate GST/VAT/Sales Tax. | Itemized invoice posts balanced journal entry upon issuance. |
| **TASK-502** | Epic 5 | Server-side & Client-side PDF Invoice Generator | **P1** | TASK-501 | Render luxury PDF invoice with logo, tax breakdown, and UPI QR code. | PDF renders correctly across desktop and mobile viewers. |
| **TASK-601** | Epic 6 | Bank Account Management & Statement CSV Import | **P1** | TASK-104 | Ingest bank statement lines into unmatched transaction queue. | CSV parser handles standard international bank formats. |
| **TASK-602** | Epic 6 | Bank Reconciliation Matching Engine & Swipe UI | **P1** | TASK-601 | Rule-based matching with confidence scores; 1-tap confirmation. | "120 To Review" pill accurately reflects queue. |
| **TASK-701** | Epic 7 | Inventory Master, Multi-Warehouse & Barcode Tracking | **P1** | TASK-104 | Track SKUs, quantities, reorder levels; auto-post COGS journal lines. | Camera barcode scan looks up item in < 200ms. |
| **TASK-801** | Epic 8 | Flutter Mobile App Initialization with Feature-First Clean Architecture | **P0** | None | Flutter 3.44+ app configured with Riverpod, GoRouter, and Dio. | App compiles and runs cleanly on iOS and Android. |
| **TASK-802** | Epic 8 | Build Terracotta Luxe & Obsidian OLED Theme System | **P0** | TASK-801 | Implement tokens matching Reference Images 1, 2, and 4. | Dynamic theme toggle switches between Terracotta & OLED. |
| **TASK-803** | Epic 8 | Build Signature Quick-Action Header & 4 Circular Action Pills | **P0** | TASK-802 | 4 circular buttons `[ ↙ ] [ ↗ ] [ ⇄ ] [ + ]` with curved bottom sheet. | Pixel-perfect match with Reference Image 1. |
| **TASK-804** | Epic 8 | Build Rapid Numeric Keypad & "Swipe to Post" Interactive Flow | **P0** | TASK-802 | Large format display, 3x4 keypad, and haptic swipe slider. | Matches Reference Image 1 (Right Screen). |
| **TASK-805** | Epic 8 | Build Visual Progress Indicators & Donut Analytics Charts | **P1** | TASK-802 | Segmented overdue vs due invoice bars, bank review pill, donut chart. | Matches Reference Image 2. |
| **TASK-901** | Epic 9 | Drift SQLite Local Database & Offline Mutation Queue | **P0** | TASK-801 | Local persistence for customers, transactions, and invoices. | App operates fully offline with pending sync flags. |
| **TASK-902** | Epic 9 | Background Synchronization Engine with Exponential Backoff | **P0** | TASK-901 | Sync queue dispatches mutations with `Idempotency-Key` headers. | Zero duplicate postings on network reconnection. |
| **TASK-1001**| Epic 10| Fix Broken Public Customer Portal (`/c/[token]`) | **P0** | TASK-301 | Resolve missing `/api/public/customer/[token]` endpoint with HMAC security. | Public customer page loads balance and itemized activity. |
| **TASK-1002**| Epic 10| Automated End-to-End Migration & Reconciliation Suite | **P0** | TASK-104 | Automated script converts legacy Firestore data to double-entry ledger. | Migrates all test and production data with 0 balance discrepancy. |
| **TASK-1003**| Epic 10| Centralized SaaS Entitlements Engine | **P1** | TASK-201 | Centralized feature gating for Free, Starter, Growth, Pro tiers. | Non-scattered subscription checks with upgrade modal. |
