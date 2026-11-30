# TARGET SYSTEM ARCHITECTURE: KADA LEDGER PLATFORM

**Author:** Principal Software Architect & Technical Architecture Board  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 1. High-Level System Architecture

Kada Ledger is architected as an **Offline-First, Mobile-Centric Financial SaaS Platform** supported by a high-throughput, modular backend service with event-driven background processing and multi-region datastores.

```
+-----------------------------------------------------------------------------------------+
|                                    CLIENT TIER                                          |
|                                                                                         |
|   +------------------------------------+       +------------------------------------+   |
|   |   FLUTTER MOBILE APP (iOS/Android) |       |   NEXT.JS 16 WEB & CUSTOMER PORTAL |   |
|   |   - Clean Architecture + Riverpod  |       |   - Responsive SSR / SPA           |   |
|   |   - Local Drift (SQLite) Cache     |       |   - Superadmin Portal              |   |
|   |   - Offline Mutation Sync Queue    |       |   - Customer View (/c/[token])     |   |
|   |   - Luxury Terracotta / OLED Dark  |       |   - Tailored Desktop Operations    |   |
|   +------------------------------------+       +------------------------------------+   |
+-----------------------------------------------------------------------------------------+
                                 |                                  |
                               HTTPS / WSS (REST / OpenAPI 3.1)     |
                                 v                                  v
+-----------------------------------------------------------------------------------------+
|                       API GATEWAY & SECURITY ENFORCEMENT                                |
|   - Cloudflare Edge (WAF, DDoS Shield, SSL Termination, Geolocation, CDN)               |
|   - Reverse Proxy / Load Balancer (Rate Limiting, Tenant Scoping, Auth Extraction)     |
+-----------------------------------------------------------------------------------------+
                                             |
                                             v
+-----------------------------------------------------------------------------------------+
|                               MODULAR BACKEND CORE                                      |
|                                                                                         |
|   +-------------------+  +-------------------+  +-------------------+  +------------+   |
|   | Identity & Auth   |  | Multi-Tenancy     |  | Double-Entry      |  | Customer & |   |
|   | - MFA, RBAC, JWT  |  | - Business/Branch |  | Accounting Engine |  | Supplier   |   |
|   +-------------------+  +-------------------+  +-------------------+  +------------+   |
|   +-------------------+  +-------------------+  +-------------------+  +------------+   |
|   | Invoicing Engine  |  | Banking & Recon   |  | Inventory & Stock |  | Payment    |   |
|   | - Taxes, PDF gen  |  | - Rules, Matching |  | - COGS, Barcodes  |  | Adapters   |   |
|   +-------------------+  +-------------------+  +-------------------+  +------------+   |
|   +-------------------+  +-------------------+  +-------------------+  +------------+   |
|   | Sync & Idempotency|  | Guardrailed AI    |  | Notification Hub  |  | Reporting  |   |
|   | - Conflict Res.   |  | - Read-only query |  | - WhatsApp/Push   |  | - P&L, BS  |   |
|   +-------------------+  +-------------------+  +-------------------+  +------------+   |
+-----------------------------------------------------------------------------------------+
                     |                                       |
                     v                                       v
+-----------------------------------------+   +-------------------------------------------+
|          DATA PERSISTENCE TIER          |   |          ASYNCHRONOUS WORKER TIER         |
|                                         |   |                                           |
|  - PostgreSQL / Distributed Document DB |   |  - Redis Queue (BullMQ / Celery)          |
|    - Immutable Journal Entries & Lines  |   |  - Background Statement Parsing           |
|    - Tenant Schemas / Scoped Tables     |   |  - Automated WhatsApp Reminders           |
|  - Redis 7 (Cache, Sessions, Locks)     |   |  - Daily / Weekly Summary Reports         |
|  - S3 / GCS (Encrypted Invoices, Attach)|   |  - Recurring Invoice Generation           |
+-----------------------------------------+   +-------------------------------------------+
```

---

## 2. Architectural Decision Records (ADRs)

### ADR-01: Modular Monolith vs. Microservices
- **Decision:** Build the target backend as a high-cohesion, low-coupling **Modular Monolith** organized by clean bounded contexts.
- **Rationale:** Microservices introduce excessive operational complexity, distributed transaction hurdles (Two-Phase Commit / Sagas), and latency overhead that are counterproductive for financial accounting where atomicity is paramount. Distinct internal modules with strict interfaces allow future separation into independent microservices if specific modules (e.g., PDF generation or statement parsing) require independent scaling.

### ADR-02: Double-Entry Immutable Core
- **Decision:** All financial operations must post through the immutable Double-Entry Accounting Core.
- **Rationale:** Single-entry mutable counters (`balance = balance + amount`) are prone to irrecoverable race conditions and cannot produce certified balance sheets or P&L statements. The ledger operates on append-only journal entries. Balance adjustments are achieved strictly via offsetting reversal journals.

### ADR-03: Scaled Integer Arithmetic for Currency
- **Decision:** All monetary values are represented as 64-bit integers (`BigInt`) representing the smallest currency denomination (e.g., 10000 = \$100.00 USD, 10000 = ₹100.00 INR, 100000 = 100.000 KWD/OMR with 3 decimals).
- **Rationale:** JavaScript and IEEE 754 floating-point operations (`0.1 + 0.2 = 0.30000000000000004`) introduce rounding discrepancies that compound over time and violate international financial reporting standards.

### ADR-04: Client-Generated UUIDs and Idempotency Keys
- **Decision:** All mobile and web transaction creations require a client-generated UUIDv4 and idempotency key passed in the request header (`Idempotency-Key: <uuid>`).
- **Rationale:** Guarantees that mobile network retries, connection drops, or duplicate user taps never produce duplicate ledger postings.

---

## 3. Core Bounded Contexts

1. **Identity & Access Management (IAM):** Handles authentication (Phone, Email, Passkey, OAuth2), MFA, session token lifecycle, tenant membership, and role-based permissions (RBAC).
2. **Tenancy Context:** Manages Businesses, Branches, Currencies, Tax Jurisdictions, and localized formatting configurations.
3. **General Ledger Context:** The financial core. Owns the Chart of Accounts, Journal Entries, Journal Lines, and Financial Closing Periods. Enforces the fundamental invariant:
   $$\sum \text{Debits} \equiv \sum \text{Credits}$$
4. **Accounts Receivable (AR) Context:** Customers, Invoices, Quotations, Credit Notes, and AR Aging. Reconciles directly with the GL Accounts Receivable control account.
5. **Accounts Payable (AP) Context:** Suppliers, Purchase Bills, Debit Notes, and AP Aging. Reconciles directly with the GL Accounts Payable control account.
6. **Cash & Banking Context:** Cash registers, bank accounts, statement import feeds, and rule-based reconciliation engines.
7. **Inventory & Valuation Context:** Item master, SKUs, warehouses, stock adjustments, and Cost of Goods Sold (COGS) journal generation.
8. **Communication & Notification Context:** Multi-channel notification pipeline (WhatsApp Cloud API, Push Notifications, SMS, Email).
9. **Subscription & Entitlement Context:** Tier management, payment processing, quota checks, and feature entitlement gating.
