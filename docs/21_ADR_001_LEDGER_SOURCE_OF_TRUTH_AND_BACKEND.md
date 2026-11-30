# ADR-001 — Ledger source of truth and backend direction

**Status:** ACCEPTED by owner, 2026-11-21 (Decision 1 rule as written; Decision 2 option B)
**Date:** 2026-11-21
**Context documents:** [04 audit](04_EXISTING_SYSTEM_AUDIT_REPORT.md) FIN-06/07/08, [05 target architecture](05_TARGET_SYSTEM_ARCHITECTURE.md)

## Problem

Kada Ledger currently has two incompatible ways of recording money:

1. **Live Khata path** — `POST /api/transactions` writes a CREDIT/PAYMENT document and bumps float counters `customer.balance` / `vendor.totalPending`. Every existing customer's data lives here.
2. **New accounting path** — `/api/accounting/journals`, `/api/invoices`, `/api/suppliers/bills` write double-entry journals. Invoices *also* bump `customer.balance` without writing a Khata transaction.

Reports built on journals never see day-to-day Khata activity; the customer screen's balance no longer equals the sum of the transactions it lists once an invoice is raised. Every further module (payments, inventory, AI answers, portal) would inherit this split.

The brief also proposes moving to NestJS + PostgreSQL. That is a separate, larger decision, but it should be made with the ledger question, because Postgres is what makes "atomic, balanced, immutable posting with constraints" cheap to guarantee.

## Decision 1 — one source of truth (recommended, needed regardless of backend)

**Journal lines are the source of truth. Balances are derived.**

- Every money-moving action (Khata credit, Khata payment, invoice, bill, payment, refund, adjustment) posts exactly one balanced journal entry, in the same atomic write as its business document, keyed by an idempotency key.
- Khata CREDIT = Dr Accounts Receivable (customer subledger) / Cr Sales; PAYMENT = Dr Cash-or-Bank / Cr Accounts Receivable. The vendor chooses the cash/bank account (default Cash).
- `customer.balance` stays as a **cached projection** for the existing clients, written in the same transaction from integer minor units (`balanceMinor`), and a nightly job recomputes it from journal lines and reports any difference instead of overwriting it.
- Legacy history is **not** re-booked transaction by transaction. At cutover each customer gets one opening entry (Dr AR / Cr Opening Balance Equity) equal to their reconciled cutover balance; legacy transactions remain visible as read-only history. Any customer whose legacy balance ≠ sum of legacy transactions is listed in the migration report and resolved by the vendor, not silently corrected.

Consequences: the Khata UI and API contract stay the same; reports become complete from cutover onwards; P&L for pre-cutover periods is explicitly unavailable (not wrong).

**Owner decisions needed:** (a) accept the rule above or prefer full historical re-booking; (b) whether historical credits count as sales revenue (affects tax reporting — needs an accountant in each launch market).

## Decision 2 — backend

| Option | Pros | Cons |
|---|---|---|
| **A. Stay on Next.js + Firestore, harden** | No data migration; ships soonest; existing clients unaffected | No DB-level constraints (balance, FK, uniqueness); reporting/aggregation is expensive; multi-entity/branch queries awkward; 500-write transaction limit |
| **B. Postgres for the ledger, Firestore for the rest (strangler)** | Ledger gets constraints, SQL reporting, RLS; migrate module by module; Khata API unchanged | Two databases during transition; needs a Postgres host and a migration staging env |
| **C. Full NestJS + Postgres rewrite** | Clean modular monolith as the brief describes | Largest risk to existing customers; months before parity; all clients must move |

**Recommendation: B**, implemented first inside the existing Next.js API (a `lib/ledger` module with a Postgres adapter) so no second service is needed yet. Extract to NestJS only if/when a measurable reason appears (background jobs, team size, independent scaling).

**Blockers outside this repo:** a managed Postgres instance (e.g. Supabase/Neon/RDS) and region choice (data residency — India DPDP Act for Indian merchants), staging Firestore project for migration rehearsal, git hosting + CI.

## What has already been done that is valid under every option

- Strict money parsing and currency precision (`lib/accounting/money.ts`).
- Journal validation: balanced, single-currency, integer, non-negative (`lib/accounting/journal-engine.ts`).
- Idempotent, immutable journal posting and idempotent Khata posting (`app/api/accounting/journals`, `app/api/transactions`).

## Acceptance record (2026-11-21)

Accepted: journal lines are the source of truth; cutover-opening-balance migration (no historical re-booking); Postgres for the ledger behind the existing Next.js API (option B).

Still open after acceptance:
- **(b) Tax treatment** of post-cutover Khata credits as sales revenue — rule is implemented as Dr AR / Cr Sales 4010; an accountant must confirm per launch market before tax reports are built on it.
- **Postgres host and region** — not provisioned. Code and migrations are ready; nothing posts to a real database until `LEDGER_DATABASE_URL` is set.
- **Firestore → Postgres bridge** is an outbox (see [22 Ledger implementation](22_LEDGER_IMPLEMENTATION.md)); writes to it stay off until `LEDGER_OUTBOX_ENABLED=true`.

