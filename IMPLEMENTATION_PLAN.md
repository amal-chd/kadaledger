# Implementation plan and progress

23 December 2026 · Branch `product-quality`, uncommitted · This file is the progress tracker. Read TEST_REPORT.md and PRODUCTION_READINESS.md before releasing.

Legend: [x] done and tested locally · [~] done, partly verified · [ ] open

## Done

- [x] Discovery of both clients, API, data paths, tests and deployment (PRODUCT_AUDIT.md).
- [x] P0 · Exact party balances in minor units, refused when inconsistent. Emulator tests pass.
- [x] P0 · Customer removal re-checks the balance under lock and keeps the shop's history.
- [x] P0 · Business currency enforced on invoices and supplier bills. Real-calendar date validation.
- [x] P0 · Supplier bill double-submit protection. Bill reversal reverses its journal, or neither.
- [x] P0 · Invoice retries must match the original. Fixed the strict-equality regression on 23 December.
- [x] P0 · Password change ends other sessions. Suspended and closed accounts lose access on the next request.
- [x] P0 · Account closure revokes access and frees the phone number atomically. Records are kept for retention review.
- [x] P0 · Vendor sign-in no longer opens the admin panel. Tested.
- [x] P1 · Admin settings limited to known, typed fields. Maintenance switch label made truthful.
- [x] P1 · Invalid push tokens are actually removed (code-reviewed; no provider test).
- [x] P1 · Reversal and cancellation dates use the business time zone.
- [x] P2 · Amounts in lists never break mid-number. Measured at 320 and 1920 px.
- [~] P2 · Shared radii, shadow, focus outline, 44 px touch targets, reduced motion (web). Flutter wording and balance card.
- [~] P2 · Responsive check of 13 dashboard pages from 320 to 1920 px. No overflow found. 1280 px, the light theme and the admin pages are not checked.

## Open, can be done without outside help

- [ ] P1 · Turn off the legacy phone scan after running `scripts/firestore-bootstrap.js` on a staging copy, then set `DISABLE_LEGACY_PHONE_SCAN=true`.
- [ ] P1 · Cursor paging for invoices, bills and entries, which are currently capped at 100.
- [ ] P1 · Bounded admin statistics: today's figures read every shop's data.
- [ ] P1 · Admin audit log for plan, status and settings changes.
- [ ] P2 · Light theme, keyboard and screen-reader pass on the web dashboard. Admin panel visual pass.
- [ ] P2 · Remove the unused `lib/sync-service.ts` code (only `syncPricingPlans` is used).
- [ ] P3 · Shop totals (`totalPending`, `totalPayable`) still use increments to avoid locking the shop document on every entry (see docs/22). Readers round them. A periodic reconciliation job would close this.

## Blocked on outside services or decisions

- [ ] Password recovery needs an SMS or email provider and a decision on which to use.
- [ ] Retention period and purge workflow for closed accounts: a product and legal decision.
- [ ] Payment provider sandbox runs (Razorpay test keys, Play and App Store sandboxes).
- [ ] Device testing on Android and iOS hardware.
- [ ] Deploying: the Vercel account is blocked. Resolve it in the Vercel dashboard first.
