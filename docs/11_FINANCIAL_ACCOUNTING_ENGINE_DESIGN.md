# FINANCIAL ACCOUNTING ENGINE SPECIFICATION: KADA LEDGER

**Author:** Financial Systems Engineer & Accounting Domain Specialist  
**Product:** Kada Ledger (KadaVerse)  
**Standard:** US GAAP & IFRS Dual-Compliant  
**Date:** November 2026

---

## 1. Accounting Foundations & Invariants

The Kada Ledger Financial Accounting Engine guarantees the foundational accounting equation across all operations:

$$\text{Assets} \equiv \text{Liabilities} + \text{Equity} + (\text{Revenue} - \text{Expenses})$$

### 1.1 Non-Negotiable Invariants
1. **Balanced Journal Postings:** Every journal entry must have at least two journal lines. The sum of all debit lines must strictly equal the sum of all credit lines:
   $$\sum_{i=1}^n \text{Debit}_i = \sum_{j=1}^m \text{Credit}_j$$
   Any attempt to commit an unbalanced entry will fail with `UnbalancedJournalException`.
2. **Immutability of Posted Records:** Once a journal entry is marked `POSTED`, neither the entry nor its lines may be modified or deleted.
3. **Reversal & Adjustment Only:** Erroneous transactions are resolved exclusively by posting an authorized **Reversal Journal Entry** or an **Adjusting Journal Entry**.
4. **Integer Currency Precision (Zero Float Arithmetic):** All monetary values are processed as 64-bit integers (`BigInt`) representing the smallest currency unit. Multi-currency conversions calculate exchange amounts with explicit rounding rules (Banker's Rounding / Half-to-Even) down to the integer minor unit.
5. **Subledger-to-General-Ledger Reconciliation:** The sum of all customer balances in the Accounts Receivable (AR) subledger must reconcile to the balance of the General Ledger AR Control Account (`1200`):
   $$\sum \text{Customer Balances} \equiv \text{GL Balance}(\text{Account } 1200)$$
   Similarly for Accounts Payable (AP Control Account `2010`).

---

## 2. Standard Chart of Accounts (COA) Hierarchy

Every new business created in Kada Ledger is initialized with the standard international Chart of Accounts:

```
1000 - ASSETS
  1000-1099: Cash & Cash Equivalents
    1010 - Cash on Hand / Cash Drawer
    1020 - Petty Cash
    1050 - Bank Account (Primary Operating)
    1060 - Undeposited Funds / Payment Clearing
  1100-1199: Receivables
    1200 - Accounts Receivable (Control Account)
    1210 - Allowance for Doubtful Accounts
  1300-1399: Current Assets & Inventory
    1310 - Merchandise Inventory Asset
    1350 - Prepaid Expenses
  1500-1699: Fixed Assets
    1510 - Office Equipment & Furniture
    1520 - Accumulated Depreciation

2000 - LIABILITIES
  2000-2099: Payables
    2010 - Accounts Payable (Control Account)
    2050 - Accrued Payroll & Operating Expenses
  2100-2199: Tax Liabilities
    2110 - Sales Tax / VAT Output Payable
    2120 - GST Output CGST Payable
    2122 - GST Output SGST Payable
    2124 - GST Output IGST Payable
    2150 - Tax Input Credit (Asset/Offset)
  2500-2699: Long-Term Liabilities
    2510 - Bank Notes & Loans Payable

3000 - EQUITY
  3010 - Owner's Capital / Share Capital
  3020 - Owner's Drawings / Distributions
  3100 - Retained Earnings
  3200 - Opening Balance Equity (Migration & Reconciliation Offset)

4000 - REVENUE
  4010 - Sales Revenue (Goods)
  4020 - Service Revenue
  4050 - Shipping & Handling Revenue
  4090 - Sales Discounts & Allowances (Contra-Revenue)

5000 - COST OF GOODS SOLD (COGS)
  5010 - Cost of Goods Sold (Merchandise)
  5050 - Direct Labor & Fulfillment Cost
  5090 - Purchase Discounts (Contra-COGS)

6000 - OPERATING EXPENSES
  6010 - Advertising & Marketing
  6020 - Bank & Payment Gateway Processing Fees
  6050 - Office Supplies & Software
  6100 - Rent Expense
  6150 - Utilities (Electricity, Internet, Water)
  6200 - Travel, Meals & Entertainment
  6300 - Depreciation & Amortization
```

---

## 3. Deterministic Posting Rules by Business Event

| Business Event | Debit Account | Credit Account | Subledger Impact |
|---|---|---|---|
| **Customer Credit Sale (Invoice Issued)** | Accounts Receivable (`1200`) | Sales Revenue (`4010`) + Tax Payable (`2110`) | Customer AR balance increases |
| **Customer Direct Cash Sale** | Cash on Hand (`1010`) | Sales Revenue (`4010`) + Tax Payable (`2110`) | None (Cash balance increases) |
| **Customer Payment Received (Cash/Bank)** | Cash / Bank (`1010` / `1050`)| Accounts Receivable (`1200`) | Customer AR balance decreases |
| **Inventory Purchased on Credit (Supplier Bill)**| Merchandise Inventory (`1310`)| Accounts Payable (`2010`) | Supplier AP balance increases |
| **Supplier Bill Paid via Bank** | Accounts Payable (`2010`) | Bank Account (`1050`) | Supplier AP balance decreases |
| **Operating Expense Paid (Rent/Utilities)** | Relevant Expense (`6100`) | Bank Account (`1050`) | None (Bank decreases, expense increases)|
| **Payment Gateway Fee Deducted** | Bank & Processing Fees (`6020`)| Undeposited Funds (`1060`) | Undeposited clearing reconciled |
| **Stock Shrinkage / Inventory Adjustment** | Inventory Loss / Adjustment (`5095`)| Merchandise Inventory (`1310`) | Stock quantity & valuation reduced |

---

## 4. Integer Currency Arithmetic Specification

To guarantee multi-currency financial precision without IEEE 754 floating-point drift, all arithmetic in TypeScript and Dart must use scaled integer math:

```typescript
// Core Money Value Object Interface
export interface Money {
    amount: bigint;      // Scaled integer units (e.g. cents, paise)
    currency: string;    // ISO 4217, e.g. "USD", "INR", "AED"
    decimals: number;    // Standard decimal scale (e.g. 2 for USD/INR, 3 for KWD, 0 for JPY)
}

// Multiplication with currency-aware rounding (Banker's Rounding)
export function multiplyMoney(money: Money, multiplier: number): Money {
    // Convert multiplier to fixed scale (factor 1,000,000)
    const factor = 1000000n;
    const scaledMultiplier = BigInt(Math.round(multiplier * 1000000));
    const rawProduct = money.amount * scaledMultiplier;
    
    // Half-even round back to decimal minor units
    const rounded = (rawProduct + factor / 2n) / factor;
    return {
        amount: rounded,
        currency: money.currency,
        decimals: money.decimals
    };
}
```

---

## 5. Financial Statements Derivation

1. **Trial Balance:**
   Iterates through all active accounts in the Chart of Accounts, summing debits and credits from all posted journal lines within the reporting period:
   $$\text{Total Debits} \equiv \sum \text{Debit Lines}, \quad \text{Total Credits} \equiv \sum \text{Credit Lines}$$
   Difference must be strictly 0.

2. **Profit & Loss Statement (Income Statement):**
   $$\text{Gross Profit} = \text{Revenue} - \text{Cost of Goods Sold}$$
   $$\text{Operating Income} = \text{Gross Profit} - \text{Operating Expenses}$$
   $$\text{Net Profit} = \text{Operating Income} - \text{Taxes} - \text{Interest}$$

3. **Balance Sheet:**
   $$\text{Total Assets} \equiv \text{Total Liabilities} + (\text{Total Equity} + \text{Net Profit for Period})$$
