# SECURITY ARCHITECTURE & COMPLIANCE SPECIFICATION

**Author:** Cybersecurity Engineer & Infrastructure Security Lead  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 1. Security Architecture Principles

Financial platforms handle critical monetary and commercial records. Kada Ledger enforces a **Zero-Trust Security Architecture** across all tiers:

1. **Elimination of Backdoors & Hardcoded Secrets:** Removal of all test credentials (such as legacy `admin` / `admin123`).
2. **Strict Multi-Tenant Isolation:** Every database read and write requires tenant membership validation. A user authenticated in Business A cannot access or mutate records in Business B under any circumstances.
3. **Defense-in-Depth Cryptography:** TLS 1.3 enforced for all transport; AES-GCM-256 for all persistent storage and backups; Argon2id / bcrypt (work factor 12) for credential hashing.
4. **Zero Client Trust for Financial Operations:** Permissions, debit/credit totals, and tenant boundaries are validated deterministically on the server.
5. **No Raw Card Storage (PCI-DSS Compliance):** All card payments are handled via hosted tokenization fields (Stripe Elements / Razorpay Checkout). Zero PCI cardholder data touches Kada Ledger servers.

---

## 2. Threat Modeling & Vulnerability Remediations

| Threat / Vulnerability | Vector | Mitigation in Target Architecture |
|---|---|---|
| **Cross-Tenant Data Leakage (IDOR)** | Altering `X-Business-Id` or entity UUID in API request | Server-side tenant scoping middleware validates `business_memberships` table for every request before query execution. |
| **Credential Stuffing & Brute Force** | Automated password guessing on `/api/auth/login` | Sliding-window IP and phone rate-limiting via Redis (5 attempts per 15 mins) + Cloudflare Bot Management. |
| **Tampering with Ledger Records** | Malicious insider modifying transaction amounts | Append-only database triggers; HMAC signature computed on journal entries; immutable audit log. |
| **Token Hijacking & Session Replay** | Intercepted JWT access token | Short-lived JWTs (15 min expiry) paired with encrypted, revocable Refresh Tokens stored in HTTP-only `SameSite=Strict` cookies. |
| **Customer Portal Token Tampering** | Changing `customerId` in public URL `/c/[id]` | URL uses cryptographic HMAC signed tokens (`/c/view?token=...`) with embedded expiry and nonce. |

---

## 3. Role-Based Access Control (RBAC) Matrix

| Permission Capability | Business Owner | Administrator | Accountant | Manager | Cashier | Auditor |
|---|:---:|:---:|:---:|:---:|:---:|:---:|
| **Manage Business Settings & Billing** | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Invite & Remove Staff** | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Create Invoices & Customer Entries**| ✅ | ✅ | ✅ | ✅ | ✅ | ❌ (Read only) |
| **Post Manual Journal Entries** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| **Post Adjusting & Reversal Entries** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ |
| **View Full Financial Statements (P&L)**| ✅ | ✅ | ✅ | ❌ | ❌ | ✅ |
| **Manage Supplier Bills & AP** | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ (Read only) |
| **Execute Bank Reconciliation** | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ (Read only) |
| **Delete/Archive Customers or Items** | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| **Export Audit Logs & Ledgers** | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ |
