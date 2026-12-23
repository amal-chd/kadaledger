# Production readiness

**Decision on 23 December 2026 — FAIL. Hold the release.**

All local checks pass on the final code (see TEST_REPORT.md): types, lint, 214 unit tests, 80 emulator tests, both production builds, Flutter analysis and 130 Flutter tests. That supports a staging candidate after review. It does not establish database behaviour on real data, regulatory compliance, billing correctness or device reliability. No production changes were made, and the Vercel account that serves the site is currently blocked.

## Ratings

Evidence-based, from this local run only.

| Area | Rating | Evidence or gap |
|---|---|---|
| Visual design | PARTIAL | Consistent dark dashboard checked at nine widths. Light theme, admin and marketing pages not reviewed |
| User experience | PARTIAL | Credit and undo workflow checked on screen. No password recovery. Invoice and supplier flows not run on screen |
| Feature completeness | PARTIAL | See the inventory in PRODUCT_AUDIT.md |
| Business logic | PASS (local) | Emulator suites cover posting, retries, reversals, invoices, stock and bills |
| Financial accuracy | PASS (local) | Exact minor-unit balances. Hand-checked dashboard totals. Shop-level totals still use increments (rounded on read) |
| Data integrity | PARTIAL | Append-only corrections and history kept on removal. Restore into a separate project not tested |
| Security | PARTIAL | Session revocation, admin shortcut removed, typed admin settings. Shared admin password and no admin audit log remain |
| Performance | NOT VERIFIED | Not measured in this run |
| Scalability | NOT VERIFIED | No load test. Admin statistics and the legacy sign-in scan read whole collections |
| Accessibility | PARTIAL | Focus outline, touch targets, reduced motion, chart text alternative. No screen-reader or keyboard pass |
| Maintainability | PASS | Types, lint and tests clean. Some dead code remains |
| Production readiness | FAIL | Release gates below are not met |

## Release gates

| Priority | Owner | Required evidence |
|---|---|---|
| P0 | Backend and QA | Run all 12 emulator suites, including concurrent writes, tenant boundaries, authorization, cutover, reversals, supplier archives, missing stock records, backup retries and provider mocks. Add authenticated and anonymous direct-rule tests for Firestore and Storage and verify no supported client reads merchant data directly. |
| P0 | Finance and QA | Reconcile an isolated copy of a representative legacy book and a tracked book. Match each balance, pending item, journal pair, stock movement, invoice sequence, reversal and outbox delivery. Investigate mismatches before enabling writes. |
| P0 | Operations | Demonstrate restoration of database, original attachment objects and optional Postgres data into separate staging resources. Record recovery time, data loss window, record counts and variance. A downloaded CSV is insufficient. |
| P0 | Product and privacy | Decide retention, owner, review deadline, provider cleanup, legal holds and deletion evidence for closed accounts. Implement and test the review or purge workflow before exposing closure. Verify the privacy, terms, data deletion and store disclosures. |
| P0 | Security and payments | Exercise Razorpay test keys and provider sandboxes for capture, duplicate delivery, wrong owner, failed checkout, delayed verification, renewal, cancellation, expiry, partial and full refunds, stale notifications and purchase restoration. Reconcile provider IDs to the correct shop. |
| P1 | Web and mobile QA | Test registration through first credit, partial payment, overpayment, correction, period statement, invoice cancellation, supplier purchase, billing, logout, stale token, recovery, and restore. Use real browser engines, Android and iOS test devices. Verify offline retries, focus, large text, RTL, safe areas, attachments and notifications. |
| P1 | Reliability | Load-test a large tenant, hot customer, admin listing, long export, relay and scheduled jobs. Define measured service objectives, alert thresholds and query budgets. Review permissions and audit trail coverage for support staff. |

## Deployment controls

- Pin the lockfiles, Node 24 and the tested Flutter SDK or verify upgrades separately. The checked-in cloud build builds an image. Add required checks for lint, TypeScript, Jest, emulator tests, Flutter analysis, widget tests and release builds to the actual merge and deployment process. No CI or live configuration was changed.
- Isolate development, staging and production project IDs, Firestore, object buckets, auth issuers, webhook secrets, store IDs and databases. Review `.env.example`, hosting rewrites, `cloudbuild.yaml`, `vercel.json`, the Docker image, service identity and region. The Firebase hosting rewrite points to asia-south1. Confirm the actual deployed stack independently.
- Verify admin authentication and separate least-privilege support access. Replace a shared admin credential with individual identities, MFA and attributable audit events before granting team access. Keep JWT signing material, Firebase service credentials, database access, billing keys, webhook verification and cron secrets in managed server-side storage. Check CORS and CSP on the deployed origin. Do not log tokens, financial notes, phone numbers, files or raw payment bodies.
- Set `DISABLE_LEGACY_PHONE_SCAN=true` once `scripts/firestore-bootstrap.js` has backfilled `phoneSearchKey` on every account. Until then, a sign-in attempt with an unknown phone number reads the phone field of every account.
- Password recovery does not exist. Users are told to contact support. Choose an SMS or email provider before launch.
- Check Apple and Google provider associations, redirect addresses and review accounts. The Android Apple sign-in services ID is empty in the checked client configuration. Sandbox access must remain restricted. Confirm pricing and trial terms against the saved plan catalog and stores. No pricing change is part of this revision.
- Confirm in staging that API and storage permissions enforce the same tenant. The local Firestore rules deny direct merchant reads and writes. Admin SDK calls bypass those rules. Test old app builds against a staged policy before any rollout. A removed merchant's records can persist in nested collections.
- Monitor request failures, write conflicts, unconfirmed submissions, transaction retries, login failure rates, blocked restores, failed closures, billing mismatch counts, outbox age and failed relay jobs. Use request IDs and aggregate counters. No external analytics or crash telemetry was added. The admin usage counts show existing records, not a measured funnel or cohort retention.

## Data transition and rollback

1. Capture a consistent vendor export with subcollections, bucket inventory, audit records, queue state, Postgres snapshot and schema versions in staging. Verify object checksums, access, retention and a recovery owner. Keep independently managed copies.
2. Run a read-only comparison by business and currency. Check signed entry sums plus documented opening balances, party projections, both transaction copies and reversal links. Compare invoice lines and movements, supplier journals and bank statement dates. Queue ambiguous records for review. Never infer a missing receipt from an amount alone.
3. The added fields are additive. No bulk migration ran. Use one version of the posting API at a time. Existing documents acquire minor fields on a valid write. An old writer that only updates a number can leave the exact field stale. Stop writes on disagreement and reconcile instead of blindly regenerating the exact field.
4. Deploy to a separate staging project, then use a controlled release after all gates pass and authorization exists. Verify password rotation, dashboard response version, comparison entitlement, new customer, statement, duplicate retry and removal on a synthetic shop. Roll out server before clients that require the new report currency and session response. Coordinate the rules release with client compatibility.
5. On divergence, pause affected writes and the relay, preserve logs and new records, and isolate the affected shops. Prefer rolling back the UI first. Keep session revocation, archive protections and exact-field writes in place. A pre-change server can invalidate new balances, expose suspended accounts or delete history. Never restore a snapshot over newer valid postings. Reconcile into a clean copy, replay validated changes once, then reopen writes after sign-off.

## Cost sensitivity, USD per 30 days

This is a planning illustration. Assume one active business generates 2,000 document reads, 80 writes and 150 HTTP requests each day. That could mean several visits to a shop with hundreds of contacts plus 20 four-write entries. It gives 60,000 reads, 2,400 writes and 4,500 requests per business each month. Use illustrative on-demand rates of $0.03 per 100,000 reads, $0.09 per 100,000 writes and $0.40 per million requests. See [Firestore pricing](https://cloud.google.com/firestore/pricing), [operation billing](https://firebase.google.com/docs/firestore/pricing) and [Cloud Run pricing](https://cloud.google.com/run/pricing). Confirm region and plan in the billing account.

| Active businesses | Reads | Writes | Requests | Read + write charges | Request charges | Modeled subtotal |
|---:|---:|---:|---:|---:|---:|---:|
| 100 | 6 M | 240 k | 450 k | $2.02 | $0.18 | $2.20 |
| 1,000 | 60 M | 2.4 M | 4.5 M | $20.16 | $1.80 | $21.96 |
| 10,000 | 600 M | 24 M | 45 M | $201.60 | $18.00 | $219.60 |
| 100,000 | 6 B | 240 M | 450 M | $2,016.00 | $180.00 | $2,196.00 |

**This subtotal is not a hosting budget.** Compute time, idle instances, database and index storage, attachment traffic, network egress, backups, extra index reads, deletes, logs, Postgres, SMS, payments, support, discounts, free tiers and taxes are excluded. Costs can be materially higher. A full admin scan across 100,000 businesses with 500 customers each alone would inspect about 50 million customer documents per refresh. Avoid that architecture at scale.

Highest priorities are indexed cursor pagination, date normalization, reconciled per-currency daily summaries, bounded admin aggregation, caching public reads, streaming large exports and resumable server-side restores. Measure each on staged large data against raw reconstruction before switching authoritative reads.
