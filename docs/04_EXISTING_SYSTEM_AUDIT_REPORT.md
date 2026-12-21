# Existing-System Audit Report — Kada Ledger

**Audit date:** 2026-11-21
**Method:** direct reading of the source in this directory, `tsc`, `jest`, `next build`. Nothing in production (Firestore, Vercel, Razorpay, app stores) was accessed.
**Supersedes:** the 2026-11-20 version of this file. Corrections to that version are listed in §9.

---

## 1. What this repository actually is

| Part | Reality |
|---|---|
| **Web app + API** | Next.js 16 App Router (`app/`), React 19, Tailwind v4. Route handlers in `app/api/**` (44 routes) are the only backend. Deployed to Vercel (`vercel.json`). |
| **Database** | Google Cloud Firestore via `firebase-admin`. Tenancy = one Firestore document per vendor: `vendors/{vendorId}/…`. |
| **Auth** | Custom: phone + bcrypt password → HS256 JWT (7-day, no refresh, no revocation). Admin = one shared password from `ADMIN_PASSWORD`. |
| **Payments** | Razorpay orders for *subscription plans only*. No customer-payment collection. |
| **Flutter app (`mobile/`)** | *Rebuilt 2026-11-22 as a working app on the real API — see `mobile/README.md`.* Previously: **a UI mockup, not the shipped app.** ~2,400 lines: 3 screens + widgets, hardcoded sample lists, `double` for money, no HTTP client, no persistence, no auth. The production mobile app advertised on the marketing site (store badges) is **not in this repository**. |
| **"Accounting engine" (`lib/accounting/`)** | Added in a previous pass (2026-11-20). Pure TS functions for money, chart of accounts, journals, invoices, bills, bank matching, reports. Partly wired into new API routes (`/api/accounting/*`, `/api/invoices`, `/api/suppliers/bills`, `/api/reports/*`). **The live customer ledger (`/api/transactions`) does not use it.** |
| **Version control** | **None** — the directory is not a git repository. There is no way to tell from here which code is deployed. |

### Data model actually in use (Firestore)

```
vendors/{vendorId}                       businessName, phoneNumber, password(bcrypt), plan, planStatus,
                                         totalCustomers, totalPending(float), currency?
  customers/{customerId}                 name, phoneNumber, balance(float), creditLimit, ...
    transactions/{txId}                  type CREDIT|PAYMENT, amount(float), date, createdAt, customer{...}
  transactions/{txId}                    duplicate copy of the above (for vendor-wide queries)
  accounts/{code}                        (new; only after migrate-to-double-entry --commit)
  journal_entries/{id}                   (new)
  invoices/{id}, suppliers/{id}, supplier_bills/{id}, bank_accounts/{id}   (new)
plans/{planId}, config/pricing, notifications, campaigns, ...
```

`customer.balance` and `vendor.totalPending` are float counters updated with `FieldValue.increment`. They are the source of truth the UI shows; there is no ledger they are reconciled against.

---

## 2. Feature inventory & classification

| Feature | Where | Status | Classification | Notes |
|---|---|---|---|---|
| Vendor register/login (phone+password, JWT) | `api/auth/*` | Works | **Improve** | No rate limit, no refresh/revocation, no MFA. Login falls back to scanning *every* vendor doc when the phone format doesn't match (`findVendorByPhone`) — O(N) per failed login. |
| Admin login | `api/admin/login`, `api/auth/login` | Works | **Replace** | Single shared password, no per-admin identity or audit trail. Dev default `admin123` when `NODE_ENV≠production`. |
| Customers CRUD + search | `api/customers*` | Works | **Keep / Improve** | Delete is a hard delete. |
| Customer credit ledger (CREDIT / PAYMENT) | `api/transactions` | Works | **Improve now, Rebuild later** | See SEC/FIN findings. Float counters. |
| Customer public view `/c/[id]` | `api/public/customer/[id]` | Works (route exists) | **Improve** | Unauthenticated; anyone with the ID gets name, phone, vendor phone and 50 transactions. ID is a 20-char Firestore auto-ID (hard to guess, but shared over WhatsApp). |
| WhatsApp reminders | `api/whatsapp/reminder`, `lib/whatsapp-templates.ts` | Template links | **Improve** | |
| Notifications / campaigns / device registration | `api/notifications*`, `api/admin/campaigns*`, `api/devices` | Works | **Keep** | |
| Vendor export/import, Google Drive backup | `api/vendor/*-data`, `drive-backup.tsx` | Works | **Keep** | |
| Subscription plans + Razorpay checkout | `api/plans`, `api/payments/*` | Works | **Improve** | See SEC-06/07. |
| Admin console (vendors, plans, stats, settings) | `app/admin`, `api/admin/*` | Works | **Improve** | |
| Analytics / dashboard stats | `api/analytics`, `api/vendor/dashboard` | Works | **Keep** | Computed from float counters. |
| Chart of accounts, journals, TB/P&L/BS | `lib/accounting`, `api/accounting/*`, `api/reports/*` | New, partial | **Improve** | Not fed by the live ledger, so reports only reflect manual journals / invoices / bills / migrated data. |
| Invoices, supplier bills | `api/invoices`, `api/suppliers/bills` | New, partial | **Rebuild** | FIN-05. |
| Bank accounts, bank matching | `api/banking/accounts`, `banking-engine.ts` | New, minimal | **Rebuild** | No statement import. |
| Flutter mobile app | `mobile/` | Mockup | **Rebuild** | Hardcoded data and placeholder actions ("Swipe to Pay" does nothing real). Must not ship as-is. |
| Offline sync | `lib/sync-service.ts` (web) | Partial | **Introduce** for mobile | |
| Multi-business, branches, staff roles, inventory, expenses, purchases, projects, AI, automation, customer portal payments | — | Absent | **Introduce** | |

---

## 3. Security findings

| ID | Finding | Severity | Status |
|---|---|---|---|
| **SEC-01** | JWT secret fallback `process.env.JWT_SECRET \|\| 'super-secret-key'` duplicated in 18 files. If the env var is ever missing, anyone can mint **ADMIN** tokens. | Critical | **Fixed 2026-11-21** — `lib/jwt-secret.ts`; throws in production if unset, random per-process secret in dev. |
| SEC-02 | Admin = shared password; default `admin123` outside production (Vercel *preview* runs with `NODE_ENV=production`, so preview is safe; local/staging servers are not). | High | Open (TASK-P0-07) |
| SEC-03 | No rate limiting on login, register, reminders, public customer view. | High | **Fixed** (2026-11-22) — Firestore-backed limits on login (per IP + per phone), admin login, register, public customer view, checkout (`lib/rate-limit.ts`). Enable a TTL policy on `rate_limits.expireAt` |
| SEC-04 | `/api/public/customer/[id]` exposes customer and vendor phone numbers to any holder of the link; no expiry or revocation. | Medium | Open — needs a product decision (signed, expiring links). |
| SEC-05 | CORS `Access-Control-Allow-Origin: *` on all `/api` routes (`proxy.ts`). Bearer-token auth limits the blast radius, but it should be an allow-list. | Medium | Open |
| SEC-06 | `/api/payments/verify` applies a valid Razorpay (order, payment, signature) tuple to whichever vendor's token is presented, and does not record used payment IDs — the same payment can be replayed to extend a plan repeatedly or applied to another account. Signature compared with `!==` (not constant-time). | High | **Fixed** (2026-11-22) — order bound to vendor; payment must be captured and match the order; payment id applied once (`subscription_payments`); constant-time signature check; renewals extend from current end |
| SEC-07 | `/api/payments/create-order` is unauthenticated and computes `amount * 100` in floats (a ₹499.99 plan gives a non-integer paise amount). | Low/Medium | **Fixed** — requires vendor login; exact integer paise |
| SEC-08 | Tokens: 7-day lifetime, no refresh, no revocation, no device list. Admin tokens and vendor tokens share a secret; vendor routes don't check `role`, so an admin token used on a vendor route reads/writes `vendors/admin/…`. | Medium | **Partly fixed** — vendor routes now refuse admin tokens (`verifyVendorToken`, HS256 pinned). Still open: refresh/revocation, device list |
| SEC-09 | `firestore.rules` allow vendor reads where `request.auth.uid == vendorId`, but the app does not use Firebase Auth for vendors — clients cannot read anything directly, which is fine, but the rules don't reflect the real auth model. | Low | Open |
| SEC-12 | `POST /api/whatsapp/reminder` sends nothing: it logs and returns `success: true, "Reminder sent (mock)"`. The web UI uses `wa.me` links instead, but any client calling this endpoint tells the merchant a reminder was sent when it wasn't. | Medium | **Fixed** (2026-11-22) — now returns `501` with `success: false, delivered: false` and tells the merchant to use their own WhatsApp. Real sending needs a WhatsApp Business API integration (Module S) |
| SEC-13 | Monthly renewals used `setMonth(+1)`: a renewal on 31 Jan ended on 3 Mar. | Low | **Fixed** — month-end clamping |
| SEC-14 | `PATCH /api/vendor/profile` returned the whole vendor document **including the bcrypt password hash**; the admin vendor list/detail routes returned every vendor's hash to the admin console. | High | **Fixed** (2026-11-22) — safe fields only |
| SEC-15 | `GET /api/vendor/profile` returned a hardcoded `LIFETIME / 999999 days` plan for every vendor (fake data shown to users). | Medium | **Fixed** — real plan, currency and timezone |
| SEC-11 | Cron routes compared the header against `` `Bearer ${process.env.CRON_SECRET}` `` — with the secret unset, the header `Bearer undefined` was accepted. | Medium | **Fixed** — `lib/cron-auth.ts` |
| SEC-10 | Secrets: `.env.local` is in the working directory and there was no `.dockerignore`, so `docker build` (`COPY . .`) baked it into the image. | Medium | **Fixed** — `.dockerignore` added. `.gitignore` already excludes it. |

## 4. Financial-integrity findings

| ID | Finding | Status |
|---|---|---|
| **FIN-01** | `POST /api/transactions`: any `type` other than `CREDIT` was treated as a payment (`'credit'`, `'DEBIT'`, typos all *reduced* the balance); negative amounts accepted (a CREDIT of −500 reduced the balance); no precision limit; missing customer → 500. | **Fixed** — `lib/ledger/legacy-transaction-input.ts` (strict type enum, positive decimal with currency precision, date sanity, 404 for missing customer). |
| **FIN-02** | No idempotency anywhere: a retried request (flaky mobile network) posts the transaction twice and double-increments the balance. | **Fixed for `/api/transactions` and `/api/accounting/journals`** — optional `Idempotency-Key` header, check-and-create inside a Firestore transaction. *Clients must start sending the key* (TASK-P0-04). |
| **FIN-03** | `POST /api/accounting/journals` used `batch.set()` with a client-supplied `id`, so any posted entry could be silently overwritten. And it returned `bigint`s in JSON, which throws *after* the commit → client sees 400 on success → retries → duplicate entry. | **Fixed** — server-owned IDs, `create()` only, whitelisted fields, account codes validated against the chart, amounts stored as exact integer strings. |
| **FIN-04** | `validateJournalEntry` clamped negative amounts to 0 and rounded fractional minor units, hiding bad input; lines in different currencies were summed together. | **Fixed** |
| **FIN-05** | `Money.fromMajor` used `parseFloat * 10^n` (loses precision > 2^53/100, accepts `"12abc"`); unknown currencies silently got 2 decimals; invoice/bill routes hardcoded `* 100` and defaulted to USD. | **Fixed** — decimal-string parsing, ISO-4217 precision via `Intl`, vendor currency default. |
| **FIN-06** | **Two sources of truth.** Invoices increment `customer.balance` and post a journal, but create no legacy `transactions` doc — so the customer's transaction list no longer sums to their balance. The live CREDIT/PAYMENT path posts no journal, so the GL/reports never see day-to-day activity. | **Open — needs a decision** (ADR-001 / TASK-P0-05). |
| FIN-07 | `customer.balance` / `vendor.totalPending` are float counters with no reconciliation job. Drift cannot currently be detected. | Open (TASK-P0-06: read-only reconciliation report). |
| FIN-08 | *(Superseded by the ADR-001 cutover in doc 22; keep this script unused.)* `scripts/migrate-to-double-entry.ts` books every historical credit as Dr AR / Cr *Opening Balance Equity* and every payment as Dr *Cash* — so migrated P&L shows no historical revenue and Cash is overstated by all historical collections. It reconciles only the vendor-wide AR total, not per customer. | Open — **do not run `--commit`** until the conversion rule is decided (see doc 13). |
| FIN-10 | `POST /api/transactions` wrote `customer.phoneNumber` even when undefined; Firestore rejects `undefined`, so every credit/payment failed with 500 for customer documents that have no `phoneNumber` field at all. Customers created through the API store `null` and are unaffected; imported or migrated records (e.g. from the MySQL→Firestore migration or `import-data`) can lack the field. Found on the emulator. | **Fixed** (2026-11-22) |
| FIN-11 | `POST /api/invoices` and `POST /api/suppliers/bills` spread validated journal lines containing `undefined` fields into Firestore writes — **both failed with an error on every call** against real Firestore. Found on the emulator. | **Fixed** (2026-11-22) |
| FIN-12 | Web entry forms sent `parseFloat(amount)`: a typed `1,000` was posted as **1** without any error. | **Fixed** — amount sent as typed; server parses strictly |
| FIN-13 | Invoice engine subtracted a line's full discount even when it exceeded the line, so line totals didn't sum to the invoice total; quantity × price was truncated. Invoices also skipped `totalPending` and the customer's history list. | **Fixed** |
| FIN-09 | Hard delete of customers/transactions; no audit log. | Open |

## 5. Build & quality state (verified 2026-11-21)

| Check | Before | After |
|---|---|---|
| `tsc --noEmit` | Failing: BigInt literals under target ES2017 throughout `lib/accounting`, plus `DEFAULT_PLANS` exported from a route file, a missing `onSuccess` prop, and a journal-line type error | **0 errors** |
| `jest` | 43 passing | **71 passing** (28 new in `tests/financial-integrity.test.ts`) |
| `next build --webpack` | not run | **Succeeds** |
| Flutter `mobile/` | not built | not built — mockup only |

`tests/api.test.ts` hits `API_URL` and does not exercise Firestore; there are **no** integration tests against a Firestore emulator yet, so the route-level idempotency/transaction behaviour is covered by code review, not by an automated test (TASK-P0-03).

## 6. API inventory (all 44 routes)

Auth: `JWT` = bearer token via `getJwtPayload` or `jwt.verify`; `ADMIN` = JWT with `role: ADMIN`; `CRON` = `CRON_SECRET` bearer.

| Route | Methods | Auth |
|---|---|---|
| `/api/auth/login`, `/api/auth/register` | POST | public |
| `/api/auth/verify` | POST | token in body |
| `/api/auth/delete-account` | DELETE | JWT |
| `/api/admin/login` | POST | public |
| `/api/admin/{stats,transactions,vendors,campaigns}` | GET | ADMIN |
| `/api/admin/vendors/[id]` | GET PATCH DELETE | ADMIN |
| `/api/admin/vendors/bulk` | PATCH | ADMIN |
| `/api/admin/plans` | GET PUT | ADMIN |
| `/api/admin/settings` | GET PATCH | ADMIN |
| `/api/admin/campaigns/[id]/retry` | POST | ADMIN |
| `/api/customers` | GET POST | JWT |
| `/api/customers/[id]` | GET PATCH DELETE | JWT |
| `/api/customers/search` | GET | JWT |
| `/api/transactions` | GET POST | JWT (POST accepts `Idempotency-Key`) |
| `/api/transactions/report` | POST | JWT |
| `/api/vendor/{profile,dashboard,export-data}` | GET (+PATCH profile) | JWT |
| `/api/vendor/import-data` | POST | JWT |
| `/api/analytics` | GET | JWT |
| `/api/notifications` | GET | JWT |
| `/api/notifications/preferences` | GET PATCH PUT | JWT |
| `/api/notifications/send` | POST | JWT |
| `/api/devices/register` | POST | JWT |
| `/api/whatsapp/reminder` | POST | JWT |
| `/api/plans` | GET | public |
| `/api/payments/create-order` | POST | **public** |
| `/api/payments/verify` | POST | JWT + Razorpay signature |
| `/api/public/customer/[id]` | GET | **public** |
| `/api/cron/{check-risks,daily-summary}` (removed 21 Dec 2026) | GET | CRON |
| `/api/accounting/accounts` | GET | JWT |
| `/api/accounting/journals` | GET POST | JWT (POST accepts `Idempotency-Key`) |
| `/api/invoices`, `/api/suppliers`, `/api/suppliers/bills`, `/api/banking/accounts` | GET POST | JWT |
| `/api/reports/{trial-balance,profit-loss,balance-sheet}` | GET | JWT |

## 7. Data-migration risk assessment

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Historical balances don't equal the sum of their transactions (float drift, deleted txns, manual edits) | **High** — nothing has ever checked | High | Run a *read-only* per-customer reconciliation first (TASK-P0-06); migrate the **cutover balance** as an opening entry and carry any difference as an explicit, reported adjustment. Never "fix" history silently. |
| Wrong conversion rule (FIN-08) baked into the GL | Medium | High | Decide the rule (ADR-001), review with an accountant, dry-run on an export. |
| Running a script with `--commit` against production by accident | Medium | Catastrophic | Scripts read prod credentials from env. Require an explicit project-ID confirmation flag and a verified export before any write (TASK-P0-08). |
| Mobile clients posting duplicates during the transition | High on flaky networks | Medium | Ship idempotency keys in clients (TASK-P0-04). |
| No version control → can't diff or roll back | Certain | High | `git init` and commit this tree before any deploy (TASK-P0-01). |

## 8. Technical debt (highest impact first)

1. Two ledgers (float counters vs. journals) with no reconciliation — FIN-06/07.
2. No git, no CI.
3. The real mobile app is outside this repo; the Flutter code here is a mockup.
4. Auth model: shared admin password, long-lived tokens, no revocation, no rate limiting.
5. Route handlers mix HTTP, validation, Firestore and business rules; only the new `lib/` code is unit-testable.
6. Client-side aggregation in dashboard reports (fetches raw transactions).
7. No Firestore emulator tests.

## 9. Corrections to the 2026-11-20 version of this report

| Previous claim | Actual |
|---|---|
| "Hardcoded `admin`/`admin123` in production" | Production requires `ADMIN_PASSWORD`; `admin123` is the non-production default only. Still a shared password (SEC-02). |
| "`/api/public/customer/[id]` is missing (BROKEN)" | The route exists (it was added in the same pass). |
| "`mobile/` is completely empty" / Flutter app "Introduce" | `mobile/` contains a UI mockup with hardcoded data. The shipped mobile app is not in this repo. |
| Legacy `customers.vendorId FK`, `TRANSACTIONS.date` etc. presented as a relational schema | It is Firestore subcollections; there are no FKs. See §1. |
| Product docs titled "Version 2.0.0 (International SaaS Release)" | No such release exists. Docs 01–03 and 05–20 are **design targets**, not descriptions of implemented functionality; competitor facts in 02/03 were not verified against sources. |

## 10. Findings added 2026-11-22

| ID | Finding | Severity | Status |
|---|---|---|---|
| AUTH-01 | `POST /api/auth/register` returned 500 for every sign-up on the developer machine. Cause: `FIREBASE_PRIVATE_KEY` in `.env.local` is 81 characters and not a PEM key, so Firebase Admin never initialised and every Firestore call threw. The route surfaced this as a generic 500. | High (no one can sign up when misconfigured) | Fixed in code: 503 with a clear operator message; startup log names the problem without printing the secret. **Owner action:** replace the key with a real service-account key, or use `npm run dev:local`. |
| AUTH-02 | Registration had a check-then-write race (two concurrent sign-ups with one phone could both succeed) and accepted 6-character passwords. | Medium | Fixed: `phone_index` created in the same transaction; password policy. Emulator-tested. |
| AUTH-03 | No way to change a password; "Forgot password?" linked to `#`. | Medium | Change password added (web + app). Reset still needs an OTP provider (backlog A-03). |
| WEB-01 | Web customer page built the WhatsApp/SMS reminder with the sign reversed: a customer who owed money was told they had an advance. | High (wrong message to real customers) | Fixed; shared `lib/client/reminder.ts` with tests. |
| WEB-02 | Settings showed a hardcoded "Lifetime Unlimited ₹0 Free Forever" plan regardless of the real subscription. | Medium | Fixed: shows the real plan and expiry. |
| MKT-01 | Marketing pages claimed unverified numbers ("10,000+ businesses", "5,000+ merchants"), "24/7 support", "India's Best", features that don't exist (multi-store sync, API docs), and had a newsletter form that saved nothing. | Medium (consumer-protection risk) | Removed. Testimonials still need owner confirmation. |

## 11. Findings during the 2026-11-23 website redesign

| ID | Finding | Status |
|---|---|---|
| MKT-02 | Dashboard home was a template with invented figures (crypto tickers "ETH/BNB", "$9,780 unpaid", "$24,000", a fixed wallet balance). | Replaced with a real overview (owed to you, you owe, overdue, due this week, low stock, recent invoices and entries). |
| MKT-03 | Contact form simulated sending ("Message sent successfully!") and sent nothing. | Now opens the visitor's email app with the message pre-filled to support@thekada.in; says so plainly. |
| MKT-04 | Root structured data claimed a 4.9★ rating from 1,250 reviews; `sameAs` listed unverified social accounts. | Removed. |
| MKT-05 | Viewport blocked pinch-zoom (`maximumScale: 1, userScalable: false`). | Removed (WCAG 1.4.4). |
| MKT-06 | About page claimed "10K+ active vendors", "thousands of transactions daily", "vernacular support"; login claimed "bank-grade security and real-time backups"; sidebar said "FREE TO USE — all features unlocked". | Removed or replaced with facts (sidebar shows the account's real plan). |
| MKT-07 | Blog had a newsletter form that saved nothing and a "Share" button that did nothing. | Newsletter removed; Share uses the share sheet or copies the link. |
| MKT-08 | Testimonials describe features that don't exist (multi-shop, daily backup, automated reminders). | Hidden behind `CONFIRMED = false` in `components/marketing/testimonials-content.tsx` until the owner confirms they are real and consented. |
| MKT-09 | Privacy policy said financial records are "hashed". | Corrected: passwords are bcrypt-hashed; data is encrypted in transit and at rest (Google Cloud). **Needs legal review.** |

## 12. Findings while adding GST, inventory, attachments and app lock (2026-11-28)

| ID | Finding | Status |
|---|---|---|
| WEB-03 | The old web invoices page showed hardcoded figures ("$9,780 unpaid", progress bars) and recomputed totals in floating point on the client. | Replaced: totals come from the server; the form previews with the same integer GST engine. |
| API-01 | `POST /api/customers` parsed `creditLimit` with `parseFloat` (e.g. "1,000" → 1). | Fixed: strict decimal parsing (`parseCreditLimit`), 400 with a field. |
| APP-01 | Invoice history entries are dated at 12:00 UTC of the invoice date, so the app shows "5:30 pm" for them in India. | Cosmetic; open — show date only for invoice entries. |
