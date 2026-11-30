# ENTITY RELATIONSHIP DIAGRAMS (ERD): KADA LEDGER SAAS

**Author:** Database Architect & Systems Engineering Team  
**Product:** Kada Ledger (KadaVerse)  
**Date:** November 2026

---

## 1. Complete System Entity Relationship Diagram

```mermaid
erDiagram
    USERS ||--o{ BUSINESS_MEMBERSHIPS : holds
    BUSINESSES ||--o{ BUSINESS_MEMBERSHIPS : has
    BUSINESSES ||--o{ BRANCHES : operates
    BUSINESSES ||--o{ ACCOUNTS : defines
    BUSINESSES ||--o{ JOURNAL_ENTRIES : records
    BUSINESSES ||--o{ CUSTOMERS : serves
    BUSINESSES ||--o{ SUPPLIERS : purchases_from
    BUSINESSES ||--o{ INVENTORIES : stocks
    BUSINESSES ||--o{ BANK_ACCOUNTS : maintains
    BUSINESSES ||--o{ SUBSCRIPTIONS : subscribes

    JOURNAL_ENTRIES ||--|{ JOURNAL_LINES : contains
    ACCOUNTS ||--o{ JOURNAL_LINES : debited_or_credited

    CUSTOMERS ||--o{ INVOICES : billed_to
    CUSTOMERS ||--o{ JOURNAL_LINES : subledger_ar
    INVOICES ||--|{ INVOICE_ITEMS : has
    INVOICES ||--o| JOURNAL_ENTRIES : posts_to
    INVOICES ||--o{ PAYMENTS : settled_by

    SUPPLIERS ||--o{ SUPPLIER_BILLS : issues
    SUPPLIERS ||--o{ JOURNAL_LINES : subledger_ap
    SUPPLIER_BILLS ||--o| JOURNAL_ENTRIES : posts_to

    BANK_ACCOUNTS ||--o{ BANK_TRANSACTIONS : imports
    BANK_ACCOUNTS ||--|| ACCOUNTS : linked_gl
    BANK_TRANSACTIONS ||--o| JOURNAL_ENTRIES : matched_to

    INVENTORIES ||--o{ INVOICE_ITEMS : referenced_in
    INVENTORIES ||--|| ACCOUNTS : asset_account
    INVENTORIES ||--|| ACCOUNTS : cogs_account

    USERS {
        string id PK
        string email
        string phoneNumber
        string passwordHash
        boolean isMfaEnabled
        timestamp createdAt
    }

    BUSINESSES {
        string id PK
        string legalName
        string tradeName
        string taxId
        string baseCurrency
        string timeZone
        string subscriptionStatus
    }

    BUSINESS_MEMBERSHIPS {
        string id PK
        string businessId FK
        string userId FK
        string role "OWNER|ADMIN|ACCOUNTANT|MANAGER|CASHIER|AUDITOR"
        jsonb permissions
    }

    ACCOUNTS {
        string id PK
        string businessId FK
        string code
        string name
        string type "ASSET|LIABILITY|EQUITY|REVENUE|EXPENSE"
        string subType
        string currency
        boolean isSystemAccount
    }

    JOURNAL_ENTRIES {
        string id PK
        string businessId FK
        string entryNumber
        date entryDate
        string sourceType
        string status "POSTED|REVERSED"
        boolean isReversal
        timestamp postedAt
    }

    JOURNAL_LINES {
        string id PK
        string journalEntryId FK
        string accountId FK
        string customerId FK
        string supplierId FK
        bigint debit
        bigint credit
        string currency
        bigint baseDebit
        bigint baseCredit
    }

    CUSTOMERS {
        string id PK
        string businessId FK
        string name
        string phoneNumber
        string taxId
        bigint creditLimit
        bigint currentBalance
    }

    INVOICES {
        string id PK
        string businessId FK
        string customerId FK
        string invoiceNumber
        date issueDate
        date dueDate
        bigint subtotalAmount
        bigint taxAmount
        bigint totalAmount
        bigint paidAmount
        string status "DRAFT|SENT|PAID|OVERDUE|VOID"
    }

    INVOICE_ITEMS {
        string id PK
        string invoiceId FK
        string itemId FK
        string description
        decimal quantity
        bigint unitPrice
        bigint taxAmount
        bigint lineTotal
    }

    SUPPLIERS {
        string id PK
        string businessId FK
        string name
        string phoneNumber
        bigint currentPayable
    }

    SUPPLIER_BILLS {
        string id PK
        string businessId FK
        string supplierId FK
        string billNumber
        date billDate
        date dueDate
        bigint totalAmount
        bigint paidAmount
        string status "PENDING|PAID|OVERDUE"
    }

    BANK_ACCOUNTS {
        string id PK
        string businessId FK
        string glAccountId FK
        string accountName
        string bankName
        bigint openingBalance
        bigint currentStatementBalance
    }

    BANK_TRANSACTIONS {
        string id PK
        string bankAccountId FK
        string matchedJournalEntryId FK
        date transactionDate
        bigint amount
        string description
        string reconciliationStatus "UNMATCHED|MATCHED|RECONCILED"
    }

    INVENTORIES {
        string id PK
        string businessId FK
        string cogsAccountId FK
        string inventoryAssetAccountId FK
        string sku
        string barcode
        string name
        bigint purchasePrice
        bigint sellingPrice
        decimal currentStockQuantity
    }
```

---

## 2. Double-Entry Posting Lifecycle & Subledger Reconciliation

```mermaid
flowchart TD
    subgraph OperationalLayer["Operational Business Action"]
        A1[Customer Invoiced $500]
        A2[Customer Pays $500 Cash]
        A3[Supplier Bill $300 Received]
        A4[Supplier Paid $300 via Bank]
    end

    subgraph AccountingEngine["Atomic Posting & Validation"]
        B1["Validate Debit == Credit\nVerify Period Open\nCheck Idempotency"]
    end

    subgraph GeneralLedger["Immutable General Ledger"]
        direction TB
        JE1["Journal Entry: INV-001\nDebit: Accounts Receivable $500\nCredit: Sales Revenue $500"]
        JE2["Journal Entry: PMT-001\nDebit: Cash on Hand $500\nCredit: Accounts Receivable $500"]
        JE3["Journal Entry: BILL-001\nDebit: Inventory Asset $300\nCredit: Accounts Payable $300"]
        JE4["Journal Entry: SUP-001\nDebit: Accounts Payable $300\nCredit: Bank Account $300"]
    end

    subgraph Subledgers["Subsidiary Ledgers"]
        C1["Customer Subledger:\nBalance = $0"]
        C2["Supplier Subledger:\nPayable = $0"]
        C3["Bank Ledger:\nNet Change = -$300"]
    end

    A1 --> B1
    A2 --> B1
    A3 --> B1
    A4 --> B1

    B1 --> JE1
    B1 --> JE2
    B1 --> JE3
    B1 --> JE4

    JE1 --> C1
    JE2 --> C1
    JE3 --> C2
    JE4 --> C2
    JE4 --> C3
```
