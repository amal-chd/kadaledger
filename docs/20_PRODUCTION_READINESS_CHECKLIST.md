# PRODUCTION READINESS CHECKLIST: KADA LEDGER SAAS

**Author:** Chief Product Officer & Principal Software Architect  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 1. Financial Correctness & Accounting Invariants

- [ ] **Zero Float Rule Enforced:** All monetary fields in database, API payloads, and frontend state use scaled integer math (`BigInt`). Floating-point money calculations are completely banned.
- [ ] **Unbalanced Journal Guard:** Every posted journal entry is validated for strict mathematical balance: $\sum \text{Debits} \equiv \sum \text{Credits}$. Unbalanced submissions return `400 Bad Request` and fail atomically.
- [ ] **Ledger Record Immutability:** Posted journal entries and lines cannot be updated or deleted in place. Reversals and authorized adjustments are the only permitted modification vectors.
- [ ] **Subledger-to-GL Reconciliation:** The sum of all customer AR balances matches the GL Accounts Receivable control account (`1200`) with zero variance.
- [ ] **Trial Balance Zero-Diff Check:** System-wide trial balance report calculates $\sum \text{Debits} - \sum \text{Credits} \equiv 0$ across all accounts.

---

## 2. Security, Authentication & Access Control

- [ ] **No Hardcoded Credentials:** Test accounts and backdoors (e.g. legacy `admin` / `admin123`) completely removed from all authentication endpoints.
- [ ] **Fail-Fast Secret Validation:** Server bootstrap validates that `JWT_SECRET`, database connection strings, and payment webhook secrets are present and meet minimum entropy requirements (minimum 32 characters).
- [ ] **Tenant Scoping on All Queries:** Every API route verifies caller membership in the target business before returning or mutating records. IDOR vulnerability testing passes 100%.
- [ ] **Rate Limiting Active:** Public login, registration, and notification dispatch endpoints are rate-limited via Redis sliding-window guards.
- [ ] **Signed Customer Portal Links:** Public customer views (`/c/[token]`) use cryptographically signed HMAC tokens with expiration and anti-tamper validation.

---

## 3. Data Migration & Legacy Preservation

- [ ] **Pre-Migration Backup Verified:** Full snapshot of production Firestore collections created, downloaded, and verified with SHA-256 checksums.
- [ ] **Zero Customer Data Loss:** 100% of historical vendors, customers, balances, and transactions mapped and converted without missing records.
- [ ] **Discrepancy Audit Clean:** Automated migration audit reports zero balance discrepancies between legacy `customer.balance` and the new general ledger opening entries.
- [ ] **Read-Only Fallback Available:** Legacy endpoints configured to switch to read-only fallback mode in under 5 minutes if cutover abort is triggered.

---

## 4. Mobile Application Readiness (Flutter 3.44+)

- [ ] **Visual Design Parity:** Mobile app implements the approved luxury Terracotta & OLED Obsidian design system matching the reference images.
- [ ] **Offline Resilience:** App supports full offline operation, queuing transactions locally in Drift SQLite and syncing deterministically with `Idempotency-Key` headers on reconnect.
- [ ] **120fps Smooth Performance:** Frame-rate rendering profile confirms zero jank during navigation, list scrolling, or curved sheet animations.
- [ ] **iOS & Android Compliance:** Permissions, push notification certificates (APNs & FCM), and store privacy declarations completed and validated.

---

## 5. Infrastructure, Observability & Disaster Recovery

- [ ] **Containerized Deployment:** Multi-stage Docker build produces lean, production-hardened images running as non-root user.
- [ ] **Real-Time Error Tracking:** Sentry initialized in both frontend, mobile, and backend services with sourcemaps configured.
- [ ] **Point-In-Time Recovery (PITR):** Primary database configured with automated PITR and multi-region replication.
- [ ] **Disaster Recovery Drill:** Team has successfully executed a simulated database restore and verification drill in under 15 minutes.
- [ ] **99.95% Availability SLA Monitoring:** External uptime monitoring configured with automated alerts to on-call engineering leads.
