# Kada Ledger product audit

21 December 2026 · Baseline a815ad87 · Local review, no live customer data

## Product and trust boundary

Small merchants record who owes them, what they owe suppliers, stock movements and expenses. This is a party credit book with invoicing and selected journals. Its current Khata and expense flows do not amount to a complete general ledger. The Postgres journal is a separate, opt-in cutover. Neither a credit nor a receipt is proof of profit. The repository contains no Sellix storefront.

Web (Next App Router, React contexts and local bearer token) and Flutter (Riverpod and repository) call Next handlers. A verified vendor subject determines the Firestore subtree. Admin SDK bypasses client rules. Writes affect party history, vendor mirrors and projected balances. Tracked customers also generate an atomic outbox event for the Postgres relay. The home screen reads customer summary, recent activity, payables, items and history. Reports, exports, admin totals and backups use different queries. Clients can see inconsistent results when these diverge.

## Feature inventory at discovery

Classification applies to the listed surface as a whole. Read TEST_REPORT.md for the scope actually exercised. Route presence alone earns no pass.

| Area | Classification | Observed behavior or gap |
|---|---|---|
| Public home, about, resources, blog, pricing, testimonials, legal and contact | Implemented but unverified | No external claims, links or contact delivery certified |
| Password registration, verify, login, Apple/Google and linking | Partially implemented | JWT plus bcrypt, OTP and provider handlers. No dedicated forgotten-password route found. Session checks need live account status |
| Business setup, onboarding, profile, language, UPI, tax identity | Partially implemented | One vendor context per token. No staff role matrix, workspace switcher or arbitrary fiscal calendar established |
| Password change, sign-out, deletion | Broken | Password changes record a timestamp but shared token checks ignore it. Account deletion drops the parent while child data can survive |
| Customer creation, edit, search, limits, due dates | Partially implemented | Duplicate check outside write transaction, impossible dates normalize, empty edits possible |
| Credit, payment, advance, undo | Partially implemented | Exact entry amounts but float increments, replay check omits context, mirror ID shared across customers |
| Customer deletion | Broken | Legacy deletion removes both history copies before final balance check. Race with new credits. Locked path has different behavior |
| Supplier list, history, purchases, payments, advances | Partially implemented | Float payable updates, bill undo can diverge from journal |
| Supplier bills | Broken | Unkeyed batch can duplicate a bill. Journal ID based on millisecond clock, request currency can differ from business |
| GST and ordinary invoices, stock and cancellations | Partially implemented | Atomic sequence, totals and movement writes. Same total can replay another invoice. Cancellation treats service lines as returned stock |
| Inventory, items, adjustments, alerts | Implemented but unverified | Milliquantity and stock journal present. Live contention and offline reconciliation unknown |
| Collections, aging, follow-ups, WhatsApp, UPI links | Partially implemented | Aging access checked server-side. Links are invitations only. No live messaging or collections tested |
| Expenses and receipts | Partially implemented | Minor-unit expense records. Replay compares only amount and category. Storage is server-only |
| Dashboard and activity | Broken | Fixed two-decimal aggregation, partial hiding, supplier errors appear as no debt, 100 rows loaded for eight, repeat profile read |
| Period report, prior comparison, PDFs, CSV | Broken | Date filtering misses older formats, request races, net calculated at two decimals, corrections can look like cash. Reports route redirects to analytics |
| Statements and attachment sharing | Partially implemented | Bounded histories, authenticated customer view, details and file routes. Large exports and native sharing need device tests |
| Banking, manual journal, chart, P&L, trial balance, balance sheet | Partially implemented | Partial journal coverage. Do not present as reconciled books |
| Postgres ledger, cutover, reconciliation and relay | Implemented but unverified end to end | SQL migrations, guards and Postgres-compatible tests exist. Check staging cutover and relay before use |
| Refunds, transfers, direct opening-balance workflow | Missing essential functionality for full accounting | Reversal is a correction. It does not transfer money. Opening migration is separate |
| JSON backup and legacy CSV restore | Partially implemented | Create-only groups, protected during cutover at preflight. Two-decimal legacy arithmetic, import contents require validation |
| Free, seven-day trial, monthly, annual, lifetime, Play, App Store, Razorpay | Partially implemented | Server-side entitlement and provider handlers. No provider round trip, refund, renewal or restore verified here |
| Admin login, vendor search/detail, bulk actions, plans, settings | Partially implemented | Admin role checks. Unknown bulk status defaults to active. Suspension and effective plan differ. Limited audit trail |
| Admin overview, transactions, campaigns, devices, WhatsApp | Poorly designed | Per-vendor reads, mixed currencies summed, recent push window, no complete support, incident or role console |
| Flutter adaptive shell, contact picker, lock, locale, PDFs, purchases | Implemented but unverified | Tests and screens exist. Platform services need isolated device runs |
| Retention, support, reliability | Partially implemented | No verified first-transaction funnel, restore drill or release gates. No new customer telemetry authorized |

## Benchmarks

These are observations from public product documentation, not hands-on competitor tests.

- [QuickBooks](https://quickbooks.intuit.com/learn-support/en-global/help-article/accounts-receivable-reports/run-accounts-receivable-ageing-report/L4N7PC2hg_ROW_en) separates aging summary and detail. [Xero](https://central.xero.com/0/article/Aged-Receivables-Summary-report-New) explains as-of dates and overpayments. [FreshBooks](https://support.freshbooks.com/hc/en-us/articles/115015407988-How-do-I-use-my-dashboard) groups outstanding and overdue balances.
- [Wave](https://support.waveapps.com/hc/en-us/articles/208621816-Create-and-send-customer-statements) separates unpaid invoices and account activity. [Zoho Books](https://www.zoho.com/in/books/help/customer-portal/) connects date selection with statement export.
- [Vyapar](https://vyaparapp.in/videos/how-to-send-payment-reminder) offers editable reminders. [Khatabook](https://khatabook.com/) emphasizes credit records and collections. [Linear](https://linear.app/docs/search) exposes keyboard search and filters. [Stripe](https://docs.stripe.com/dashboard/search) supports searching payment records.

Our decisions are to keep the first action close to balances, separate gross receivables, advances and payables, label corrections, explain date ranges and preserve the trail behind each total. No competitor pricing, badges or marketing claims are imported.

## Addendum, 23 December 2026

A second review of the uncommitted work found and fixed:

- **Invoice retries were refused (regression).** Strict deep equality also compares object prototypes, so a genuine retry returned 409. Fixed with a stable JSON comparison.
- **Vendor sign-in accepted the admin password.** Entering "admin" as the phone number on the vendor route issued an admin token, skipping the admin route's stricter rate limits. Removed. The project's security plan (docs 12, 18, 20) already required this.
- **Admin settings stored any field sent.** Now limited to five known fields with type checks.
- **Invalid push tokens were never removed.** Cleanup used the raw token as the document id, but devices are stored under an encoded id.
- **Amounts broke mid-number** in the customer panel at wide screens because of a CSS rule added earlier. Fixed.
- **The maintenance switch promised to suspend vendor access**, but nothing reads it. The label now says what it does.

Still open: no password recovery, a shared admin password with no audit log, admin statistics that read every shop, lists capped at 100 rows, and a sign-in fallback that scans every account's phone number until the backfill runs.
