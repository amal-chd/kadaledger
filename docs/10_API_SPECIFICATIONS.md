# API SPECIFICATIONS: KADA LEDGER REST & OPENAPI 3.1

**Author:** Senior Backend Engineer & API Architect  
**Product:** Kada Ledger (KadaVerse)  
**Standard:** OpenAPI 3.1 / JSON:API REST Guidelines  
**Date:** November 2026

---

## 1. Global API Conventions

- **Base URL:** `https://ledger.thekada.in/api` (Local Dev: `http://localhost:3000/api`)
- **Authentication:** `Authorization: Bearer <jwt_access_token>`
- **Multi-Tenancy Header:** `X-Business-Id: <business_uuid>` (Mandatory for multi-tenant endpoints)
- **Idempotency Header:** `Idempotency-Key: <client_uuid>` (Mandatory for `POST` / `PATCH` financial mutations)
- **Response Format:** Standard JSON wrapper:
  ```json
  {
    "success": true,
    "data": { ... },
    "meta": { "timestamp": "2026-11-20T20:00:00Z", "version": "v2.0" }
  }
  ```
- **Error Response Format:** RFC 7807 Problem Details:
  ```json
  {
    "success": false,
    "error": {
      "code": "UNBALANCED_JOURNAL_ENTRY",
      "message": "Debit lines total ($500.00) does not match credit lines total ($450.00)",
      "details": [ ... ]
    }
  }
  ```

---

## 2. API Endpoints Catalog

### 2.1 Identity, Authentication & MFA

#### `POST /api/auth/register`
- **Description:** Registers a new merchant user and provisions their primary business and standard Chart of Accounts.
- **Request Body:**
  ```json
  {
    "fullName": "Suresh Patel",
    "phoneNumber": "+919876543210",
    "email": "suresh@patelstores.in",
    "password": "SecurePassword123!",
    "businessName": "Patel Provisions",
    "baseCurrency": "INR"
  }
  ```

#### `POST /api/auth/login`
- **Description:** Authenticates user via phone or email and password; issues JWT access token.
- **Request Body:**
  ```json
  {
    "phoneNumber": "+919876543210",
    "password": "SecurePassword123!"
  }
  ```
- **Response (200 OK):**
  ```json
  {
    "access_token": "eyJhbGciOi...",
    "user": { "id": "usr_uuid", "fullName": "Suresh Patel", "role": "OWNER" },
    "businesses": [
      { "id": "biz_uuid", "name": "Patel Provisions", "role": "OWNER", "baseCurrency": "INR" }
    ]
  }
  ```

---

### 2.2 Chart of Accounts & Double-Entry Accounting

#### `GET /api/accounting/accounts`
- **Description:** Lists all Chart of Accounts entries for the active business.
- **Headers:** `X-Business-Id: <biz_uuid>`
- **Response (200 OK):**
  ```json
  [
    { "id": "acc_1010", "code": "1010", "name": "Cash on Hand", "type": "ASSET", "balance": 1542000 },
    { "id": "acc_1200", "code": "1200", "name": "Accounts Receivable", "type": "ASSET", "balance": 4820000 }
  ]
  ```

#### `POST /api/accounting/journals`
- **Description:** Posts an atomic, balanced double-entry journal entry.
- **Headers:** `X-Business-Id: <biz_uuid>`, `Idempotency-Key: <uuid>`
- **Request Body:**
  ```json
  {
    "entryDate": "2026-11-20",
    "description": "Adjustment for supplies expense",
    "lines": [
      { "accountId": "acc_6050", "debit": 15000, "credit": 0, "description": "Office supplies" },
      { "accountId": "acc_1010", "debit": 0, "credit": 15000, "description": "Paid from cash drawer" }
    ]
  }
  ```

---

### 2.3 Customers & Invoicing (Accounts Receivable)

#### `GET /api/customers`
- **Description:** Lists customers with their current reconciled AR balance and credit limit.

#### `POST /api/customers`
- **Description:** Creates a new customer with opening balance and payment terms.

#### `GET /api/invoices`
- **Description:** Lists invoices with status filtering (`DRAFT`, `SENT`, `PAID`, `OVERDUE`).

#### `POST /api/invoices`
- **Description:** Generates an invoice with itemized line items, calculating subtotal, taxes, and automatically generating the balanced Accounts Receivable journal entry.

---

### 2.4 Suppliers & Purchases (Accounts Payable)

#### `GET /api/suppliers`
- **Description:** Lists suppliers and current outstanding payables.

#### `POST /api/suppliers`
- **Description:** Creates a new supplier profile with tax identifier.

#### `POST /api/suppliers/bills`
- **Description:** Records an incoming supplier bill, updating accounts payable and inventory/expense accounts atomically.

---

### 2.5 Banking & Reconciliation

#### `GET /api/banking/accounts`
- **Description:** Lists connected bank and cash accounts with GL balance vs statement balance.

#### `POST /api/banking/transactions/import`
- **Description:** Ingests CSV or OFX bank statement feeds into the unmatched transaction queue.

#### `POST /api/banking/reconcile`
- **Description:** Matches bank statement lines with general ledger transactions.

---

### 2.6 Financial Statements & Reports

#### `GET /api/reports/trial-balance`
- **Parameters:** `asOfDate=2026-11-20`
- **Description:** Returns the trial balance verifying total debits equal total credits.

#### `GET /api/reports/profit-loss`
- **Parameters:** `startDate=2026-01-01&endDate=2026-11-20`
- **Description:** Computes Revenue, COGS, Gross Profit, Expenses, and Net Profit.

#### `GET /api/reports/balance-sheet`
- **Parameters:** `asOfDate=2026-11-20`
- **Description:** Computes Assets, Liabilities, and Equity balances.

---

### 2.7 Public Customer Portal

#### `GET /api/public/customer/[token]`
- **Description:** Tokenized public customer self-service endpoint (resolves the legacy broken route).
- **Authentication:** Public with HMAC-signed token or customer view token.
- **Response:** Customer profile, total outstanding due, itemized invoices, payment checkout link.
