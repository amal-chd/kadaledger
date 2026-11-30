# BACKEND ARCHITECTURE & SUBSYSTEM SPECIFICATION

**Author:** Senior Backend Engineer & Cloud Infrastructure Architect  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 1. Modular Monolith Architecture

To ensure atomic financial transactions, sub-millisecond inter-module communication, and operational simplicity, Kada Ledger’s backend is designed as a **Modular Monolith** organized by clean bounded contexts:

```
src/
├── identity/                  # Authentication, JWT, MFA, RBAC, Sessions
├── tenancy/                   # Business Profiles, Branches, Multi-Currency, Tax
├── accounting/                # Core Double-Entry Engine, General Ledger, Journals
├── accounts-receivable/       # Customers, Credit Limits, Invoicing, Payment Links
├── accounts-payable/          # Suppliers, Vendor Bills, Payment Schedules
├── banking/                   # Bank Accounts, Statement Feed Parser, Reconciliation
├── inventory/                 # Product Master, SKUs, Stock Levels, COGS Postings
├── notifications/             # Multi-channel Dispatcher (WhatsApp, Push, SMS, Email)
├── integrations/              # Payment Gateway Adapters (Stripe, Razorpay, PayPal)
└── worker/                    # Asynchronous Job Handlers (Redis / BullMQ)
```

Each module exposes a strict TypeScript interface contract. No module may directly query or mutate another module’s private database tables or documents; all cross-boundary interactions occur via domain service methods or event dispatches.

---

## 2. Asynchronous Event-Driven Processing

Financial recording requires synchronous atomicity, but supplementary tasks (PDF rendering, WhatsApp delivery, report aggregation) must never block the client request path.

```mermaid
flowchart LR
    A[Client Request] --> B[Synchronous Financial Posting]
    B --> C[Commit Journal Entry to DB]
    C --> D[Enqueue Event to Redis]
    B --> E[Return 201 Created to Client]
    
    subgraph BackgroundWorkers["Background Worker Pool"]
        D --> W1[Render PDF Invoice]
        D --> W2[Dispatch WhatsApp Reminder]
        D --> W3[Update Analytics Cache]
        D --> W4[Trigger OpenSearch Indexing]
    end
```

---

## 3. High-Performance Caching & Locking Strategy

- **Distributed Locks with Redlock:** Critical operations (such as processing an external payment webhook or reconciling a batch of bank transactions) acquire a short-lived Redis lock based on `businessId` and `entityId` to prevent concurrent race conditions.
- **Cache-Aside Pattern:** Frequently queried static configurations (Chart of Accounts definitions, active tax rate tables, subscription plan entitlements) are cached in Redis with a 1-hour TTL and invalidated automatically on mutation.
- **Tenant Isolation Enforcement:** A global NestJS / Next.js middleware extracts the caller's JWT, verifies their role in `business_memberships`, and injects a scoped `TenantContext` into all subsequent database queries.
