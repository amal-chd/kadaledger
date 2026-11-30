# DATABASE SCHEMA & DATA MODEL SPECIFICATION

**Author:** Database Architect & Financial Systems Lead  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 1. Relational & Firestore Document Design Philosophy

To support multi-tenancy, immutable double-entry accounting, and high-performance financial querying, Kada Ledger adopts a unified data specification that maps cleanly to both relational databases (PostgreSQL) and distributed document databases (Google Cloud Firestore):

1. **UUIDv4 Primary Keys:** All entity IDs are client- or server-generated UUIDv4 strings.
2. **Tenant Scoping:** Every business entity includes `businessId`. Queries are strictly scoped by `businessId`.
3. **Scaled Integer Monetary Representation:** All currency amounts (`amount`, `balance`, `debit`, `credit`, `tax`, `total`) are stored as 64-bit integers in the currency's smallest denomination (e.g., USD cents, INR paise, GBP pence, AED fils).
4. **Append-Only Immutability:** Journal entries and lines are strictly append-only. No `UPDATE` or `DELETE` operations are permitted on posted financial lines.

---

## 2. Core Entities & Schema Definitions

### 2.1 Identity & Multi-Tenancy

#### `users`
Represents an individual user of the platform.
- `id` (VARCHAR(36), PK): UUID.
- `email` (VARCHAR(255), UNIQUE, NULLABLE).
- `phoneNumber` (VARCHAR(32), UNIQUE, INDEXED): E.164 normalized phone.
- `passwordHash` (VARCHAR(255)): bcrypt hash.
- `fullName` (VARCHAR(255)).
- `avatarUrl` (VARCHAR(512), NULLABLE).
- `isMfaEnabled` (BOOLEAN, DEFAULT FALSE).
- `mfaSecret` (VARCHAR(128), NULLABLE).
- `createdAt` (TIMESTAMP WITH TIME ZONE).
- `updatedAt` (TIMESTAMP WITH TIME ZONE).

#### `businesses`
An organization or merchant legal entity.
- `id` (VARCHAR(36), PK): UUID.
- `legalName` (VARCHAR(255)).
- `tradeName` (VARCHAR(255)).
- `taxId` (VARCHAR(64), NULLABLE): GSTIN, VAT Number, EIN.
- `baseCurrency` (VARCHAR(3), DEFAULT 'USD'): ISO 4217 code.
- `fiscalYearStartMonth` (SMALLINT, DEFAULT 1): 1 to 12.
- `timeZone` (VARCHAR(64), DEFAULT 'UTC').
- `logoUrl` (VARCHAR(512), NULLABLE).
- `subscriptionPlanId` (VARCHAR(36), FK -> `subscription_plans.id`).
- `subscriptionStatus` (VARCHAR(32), DEFAULT 'TRIAL'): TRIAL, ACTIVE, PAST_DUE, CANCELLED.
- `createdAt` (TIMESTAMP WITH TIME ZONE).
- `updatedAt` (TIMESTAMP WITH TIME ZONE).

#### `business_memberships`
Links users to businesses with explicit roles.
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `userId` (VARCHAR(36), FK -> `users.id`, INDEXED).
- `role` (VARCHAR(32)): OWNER, ADMIN, ACCOUNTANT, MANAGER, CASHIER, AUDITOR.
- `branchId` (VARCHAR(36), NULLABLE, FK -> `branches.id`): If restricted to a specific branch.
- `permissions` (JSONB): Custom granular overrides.
- `status` (VARCHAR(32), DEFAULT 'ACTIVE'): ACTIVE, INVITED, SUSPENDED.
- `createdAt` (TIMESTAMP WITH TIME ZONE).

#### `branches`
Physical or logical locations of a business.
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `name` (VARCHAR(255)): e.g., "Main Street Branch", "Online Store".
- `code` (VARCHAR(32), NULLABLE): Branch code prefix.
- `addressLine1` (VARCHAR(255)).
- `addressLine2` (VARCHAR(255), NULLABLE).
- `city` (VARCHAR(128)).
- `stateProvince` (VARCHAR(128)).
- `postalCode` (VARCHAR(32)).
- `country` (VARCHAR(2)): ISO 3166-1 alpha-2.
- `isPrimary` (BOOLEAN, DEFAULT FALSE).
- `createdAt` (TIMESTAMP WITH TIME ZONE).

---

### 2.2 Double-Entry Accounting Core

#### `accounts` (Chart of Accounts)
The structural foundation of the general ledger.
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `code` (VARCHAR(32), INDEXED): Account code, e.g., "1010" (Cash), "1200" (Accounts Receivable).
- `name` (VARCHAR(255)): Human-readable name.
- `type` (VARCHAR(32)): ASSET, LIABILITY, EQUITY, REVENUE, EXPENSE.
- `subType` (VARCHAR(64)): CASH, BANK, RECEIVABLE, PAYABLE, INVENTORY, CURRENT_LIABILITY, RETAINED_EARNINGS, DIRECT_EXPENSE, etc.
- `currency` (VARCHAR(3), DEFAULT 'USD').
- `parentAccountId` (VARCHAR(36), NULLABLE, FK -> `accounts.id`): For hierarchical tree structure.
- `isSystemAccount` (BOOLEAN, DEFAULT FALSE): Cannot be deleted if critical to automated posting.
- `isActive` (BOOLEAN, DEFAULT TRUE).
- `createdAt` (TIMESTAMP WITH TIME ZONE).
- `updatedAt` (TIMESTAMP WITH TIME ZONE).

#### `journal_entries`
Header record for every atomic financial transaction.
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `entryNumber` (VARCHAR(64), INDEXED): Human-readable sequential ID (e.g., `JE-2026-00104`).
- `entryDate` (DATE, INDEXED): Accounting transaction date.
- `periodId` (VARCHAR(36), FK -> `accounting_periods.id`).
- `sourceType` (VARCHAR(32)): MANUAL, INVOICE, PAYMENT, BILL, EXPENSE, REVERSAL.
- `sourceId` (VARCHAR(36), NULLABLE): ID of the invoice, bill, or payment that produced this entry.
- `description` (TEXT).
- `status` (VARCHAR(32), DEFAULT 'POSTED'): DRAFT, POSTED, REVERSED.
- `isReversal` (BOOLEAN, DEFAULT FALSE).
- `reversalOfEntryId` (VARCHAR(36), NULLABLE, FK -> `journal_entries.id`).
- `createdByUserId` (VARCHAR(36), FK -> `users.id`).
- `postedAt` (TIMESTAMP WITH TIME ZONE).
- `createdAt` (TIMESTAMP WITH TIME ZONE).

#### `journal_lines`
Individual debit and credit postings.
- `id` (VARCHAR(36), PK): UUID.
- `journalEntryId` (VARCHAR(36), FK -> `journal_entries.id`, INDEXED).
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `accountId` (VARCHAR(36), FK -> `accounts.id`, INDEXED).
- `description` (VARCHAR(512), NULLABLE).
- `debit` (BIGINT, DEFAULT 0): Stored in smallest currency denomination.
- `credit` (BIGINT, DEFAULT 0): Stored in smallest currency denomination.
- `currency` (VARCHAR(3)): ISO 4217 currency.
- `exchangeRate` (DECIMAL(18, 6), DEFAULT 1.0): Multiplier to base currency.
- `baseDebit` (BIGINT, DEFAULT 0): Debit in business base currency.
- `baseCredit` (BIGINT, DEFAULT 0): Credit in business base currency.
- `customerId` (VARCHAR(36), NULLABLE, FK -> `customers.id`, INDEXED): Subledger link for AR.
- `supplierId` (VARCHAR(36), NULLABLE, FK -> `suppliers.id`, INDEXED): Subledger link for AP.
- `branchId` (VARCHAR(36), NULLABLE, FK -> `branches.id`).
- `createdAt` (TIMESTAMP WITH TIME ZONE).

---

### 2.3 Customers & Invoicing (Accounts Receivable)

#### `customers`
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `name` (VARCHAR(255)).
- `phoneNumber` (VARCHAR(32), NULLABLE, INDEXED).
- `phoneSearchKey` (VARCHAR(16), NULLABLE, INDEXED): Clean last 10 digits.
- `email` (VARCHAR(255), NULLABLE).
- `taxId` (VARCHAR(64), NULLABLE): Customer GSTIN/VAT number.
- `creditLimit` (BIGINT, NULLABLE): Stored in integer minor units.
- `paymentTermsDays` (INTEGER, DEFAULT 0): Due date offset.
- `currentBalance` (BIGINT, DEFAULT 0): Reconciled AR balance in minor units.
- `status` (VARCHAR(32), DEFAULT 'ACTIVE'): ACTIVE, BLOCKED, ARCHIVED.
- `createdAt` (TIMESTAMP WITH TIME ZONE).
- `updatedAt` (TIMESTAMP WITH TIME ZONE).

#### `invoices`
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `branchId` (VARCHAR(36), NULLABLE, FK -> `branches.id`).
- `customerId` (VARCHAR(36), FK -> `customers.id`, INDEXED).
- `invoiceNumber` (VARCHAR(64), INDEXED): e.g., `INV-2026-0042`.
- `issueDate` (DATE).
- `dueDate` (DATE).
- `currency` (VARCHAR(3), DEFAULT 'USD').
- `exchangeRate` (DECIMAL(18, 6), DEFAULT 1.0).
- `subtotalAmount` (BIGINT): Net before tax.
- `discountAmount` (BIGINT, DEFAULT 0).
- `taxAmount` (BIGINT, DEFAULT 0).
- `totalAmount` (BIGINT): Subtotal - Discount + Tax.
- `paidAmount` (BIGINT, DEFAULT 0).
- `balanceDue` (BIGINT): Total - Paid.
- `status` (VARCHAR(32), DEFAULT 'DRAFT'): DRAFT, SENT, PARTIALLY_PAID, PAID, OVERDUE, VOID.
- `pdfUrl` (VARCHAR(512), NULLABLE).
- `journalEntryId` (VARCHAR(36), NULLABLE, FK -> `journal_entries.id`).
- `createdAt` (TIMESTAMP WITH TIME ZONE).
- `updatedAt` (TIMESTAMP WITH TIME ZONE).

#### `invoice_items`
- `id` (VARCHAR(36), PK): UUID.
- `invoiceId` (VARCHAR(36), FK -> `invoices.id`, INDEXED).
- `itemId` (VARCHAR(36), NULLABLE, FK -> `inventory_items.id`).
- `description` (VARCHAR(512)).
- `quantity` (DECIMAL(12, 4), DEFAULT 1.0).
- `unitPrice` (BIGINT): Stored in integer minor units.
- `discountAmount` (BIGINT, DEFAULT 0).
- `taxRatePercentage` (DECIMAL(6, 4), DEFAULT 0.0): e.g., 18.0000 for 18%.
- `taxAmount` (BIGINT, DEFAULT 0).
- `lineTotal` (BIGINT): Quantity * UnitPrice - Discount + Tax.

---

### 2.4 Suppliers & Purchases (Accounts Payable)

#### `suppliers`
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `name` (VARCHAR(255)).
- `contactPerson` (VARCHAR(255), NULLABLE).
- `phoneNumber` (VARCHAR(32), NULLABLE).
- `email` (VARCHAR(255), NULLABLE).
- `taxId` (VARCHAR(64), NULLABLE): Supplier GSTIN/VAT.
- `currentPayable` (BIGINT, DEFAULT 0): Current outstanding AP balance.
- `createdAt` (TIMESTAMP WITH TIME ZONE).
- `updatedAt` (TIMESTAMP WITH TIME ZONE).

#### `supplier_bills`
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `supplierId` (VARCHAR(36), FK -> `suppliers.id`, INDEXED).
- `billNumber` (VARCHAR(64)): Vendor's external invoice reference.
- `billDate` (DATE).
- `dueDate` (DATE).
- `totalAmount` (BIGINT).
- `paidAmount` (BIGINT, DEFAULT 0).
- `status` (VARCHAR(32), DEFAULT 'PENDING'): PENDING, PARTIALLY_PAID, PAID, OVERDUE, VOID.
- `journalEntryId` (VARCHAR(36), NULLABLE, FK -> `journal_entries.id`).
- `createdAt` (TIMESTAMP WITH TIME ZONE).

---

### 2.5 Banking & Reconciliation

#### `bank_accounts`
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `accountName` (VARCHAR(255)): e.g., "Chase Business Checking".
- `accountNumberLast4` (VARCHAR(4)).
- `bankName` (VARCHAR(128)).
- `glAccountId` (VARCHAR(36), FK -> `accounts.id`): Associated GL cash/bank asset account.
- `currency` (VARCHAR(3)).
- `openingBalance` (BIGINT, DEFAULT 0).
- `currentStatementBalance` (BIGINT, DEFAULT 0).
- `lastReconciledAt` (TIMESTAMP WITH TIME ZONE, NULLABLE).
- `createdAt` (TIMESTAMP WITH TIME ZONE).

#### `bank_transactions`
Imported bank statement feed lines.
- `id` (VARCHAR(36), PK): UUID.
- `bankAccountId` (VARCHAR(36), FK -> `bank_accounts.id`, INDEXED).
- `transactionDate` (DATE).
- `amount` (BIGINT): Positive for deposits, negative for withdrawals.
- `description` (TEXT).
- `referenceNumber` (VARCHAR(128), NULLABLE).
- `reconciliationStatus` (VARCHAR(32), DEFAULT 'UNMATCHED'): UNMATCHED, MATCHED, RECONCILED.
- `matchedJournalEntryId` (VARCHAR(36), NULLABLE, FK -> `journal_entries.id`).
- `createdAt` (TIMESTAMP WITH TIME ZONE).

---

### 2.6 Inventory & Stock

#### `inventory_items`
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `sku` (VARCHAR(64), INDEXED): Stock Keeping Unit.
- `barcode` (VARCHAR(128), NULLABLE, INDEXED): EAN, UPC, QR code string.
- `name` (VARCHAR(255)).
- `description` (TEXT, NULLABLE).
- `unitOfMeasurement` (VARCHAR(32), DEFAULT 'PCS'): PCS, KG, LTR, BOX.
- `purchasePrice` (BIGINT): Default purchase price.
- `sellingPrice` (BIGINT): Default selling price.
- `currentStockQuantity` (DECIMAL(12, 4), DEFAULT 0.0).
- `reorderThreshold` (DECIMAL(12, 4), DEFAULT 10.0).
- `cogsAccountId` (VARCHAR(36), FK -> `accounts.id`).
- `inventoryAssetAccountId` (VARCHAR(36), FK -> `accounts.id`).
- `isActive` (BOOLEAN, DEFAULT TRUE).
- `createdAt` (TIMESTAMP WITH TIME ZONE).

---

### 2.7 Audit Logs & Offline Sync

#### `audit_logs`
- `id` (VARCHAR(36), PK): UUID.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `userId` (VARCHAR(36), NULLABLE, FK -> `users.id`).
- `action` (VARCHAR(64)): e.g., "JOURNAL_POSTED", "CUSTOMER_DELETED", "INVOICE_SENT".
- `entityType` (VARCHAR(64)): e.g., "invoices", "journal_entries".
- `entityId` (VARCHAR(36)).
- `diffBefore` (JSONB, NULLABLE).
- `diffAfter` (JSONB, NULLABLE).
- `ipAddress` (VARCHAR(45)).
- `userAgent` (VARCHAR(512)).
- `timestamp` (TIMESTAMP WITH TIME ZONE).

#### `offline_sync_records`
- `id` (VARCHAR(36), PK): Client-generated UUIDv4.
- `businessId` (VARCHAR(36), FK -> `businesses.id`, INDEXED).
- `userId` (VARCHAR(36), FK -> `users.id`).
- `deviceId` (VARCHAR(128)).
- `idempotencyKey` (VARCHAR(128), UNIQUE, INDEXED).
- `payload` (JSONB).
- `status` (VARCHAR(32), DEFAULT 'PROCESSED'): PROCESSED, FAILED, CONFLICT.
- `processedAt` (TIMESTAMP WITH TIME ZONE).
