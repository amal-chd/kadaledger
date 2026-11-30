# SCREEN-BY-SCREEN FUNCTIONAL & UI REQUIREMENTS

**Author:** UI/UX Design Director & Senior Mobile Architect  
**Product:** Kada Ledger (Mobile & Web)  
**Date:** November 2026

---

## 1. Mobile Screen Catalog

### Screen 1: Executive Financial Dashboard (Home)
- **Visual Design:** Full implementation of **Reference Image 1** (Terracotta Header + Alabaster Sheet) and **Reference Image 2** (OLED Dark Mode).
- **Header Section:**
  - Business avatar and active organization name with quick-switch dropdown.
  - Large Hero Total Balance display (`\$23,867` / `₹2,38,670`).
  - Branch ID pill with 1-tap copy button.
  - **4 Circular Quick Actions (48dp):**
    1. `[ ↙ Receive ]`: Opens Rapid Payment Received modal.
    2. `[ ↗ Send ]`: Opens Rapid Supplier Payment modal.
    3. `[ ⇄ Transfer ]`: Opens Inter-Account Transfer modal.
    4. `[ + Add ]`: Opens Create Invoice / Customer bottom sheet.
- **Body Sheet Section (Curved 32dp Top Radius):**
  - Segmented Pill Tab Bar: `[ My Assets / Accounts ]  [ Recent Transactions ]`.
  - **My Assets View:** Lists Bank Accounts, Cash on Hand, and Accounts Receivable with current balances and 24h percentage change.
  - **Recent Transactions View:** Scrollable list of recent journaled transactions with party name, timestamp, and green/red debit/credit tags.
  - **Analytics Cards:** Donut expense breakdown and Overdue Invoice segmented progress bar.
- **States:** Loading skeleton, offline status pill, pull-to-refresh.

---

### Screen 2: Rapid Transaction Entry & Numeric Pad (Modal Flow)
- **Visual Design:** Directly matching **Reference Image 1 (Right Screen: "Withdraw / Record Money")**.
- **Layout:**
  - Top navigation with back arrow, flow title ("Record Transaction"), and favorite star.
  - Counterparty selector pill ("Select Customer or Supplier").
  - Account selector pill ("Deposit to: Cash Drawer" / "Bank Account").
  - **Hero Amount Display:** 44pt bold typography (e.g. `\$19,29.00`).
  - **Dedicated Numeric Keypad:** Custom 3x4 grid with large round keys (1–9, 0, decimal, backspace).
  - Optional note / attachment icon pill.
  - **Signature Interactive Action:** Full-width `[ → Swipe to Record ]` slider with haptic confirmation.

---

### Screen 3: Customer Directory & Accounts Receivable (Ledger Tab)
- **Header:** Global search bar (fuzzy matches name, phone number, GSTIN), filter pills (`All`, `Overdue`, `High Risk`, `Zero Balance`).
- **Summary Header:** Total Outstanding AR (`\$48,200`), Overdue (`\$12,400`), Average Collection Days (18 days).
- **Customer Row Cards:**
  - Customer name, phone number, and risk tag (`Safe`, `Caution`, `Over Limit`).
  - Current balance: Bold green if customer has advance credit, bold coral red if customer owes money.
  - Quick action icons on swipe: WhatsApp payment reminder, Call customer, Add transaction.

---

### Screen 4: Customer Profile & Subledger Statement
- **Header:** Customer name, phone, billing address, tax ID, credit limit progress bar.
- **Ledger Timeline:** Chronological list of all sales, payments, and credit notes.
- **Bottom Bar Action Buttons:**
  - `[ Send WhatsApp Reminder ]`: Sends localized template with tokenized customer portal link.
  - `[ Download Statement PDF ]`: Generates signed date-filtered ledger statement.
  - `[ Settle Balance ]`: Launches rapid payment entry.

---

### Screen 5: Supplier Management & Accounts Payable
- **Summary:** Total Payables (`\$18,500`), Bills Due This Week (`\$4,200`).
- **Supplier Rows:** Supplier company, contact person, outstanding balance, pending bills count.
- **Bill Entry Sheet:** Supplier bill number, bill date, due date, line items, tax breakdown, attachment photo of vendor bill.

---

### Screen 6: Invoice Creator & Billing Engine
- **Step 1:** Customer selection & invoice number (auto-generated sequential ID).
- **Step 2:** Itemized rows with barcode scan button, item picker, quantity, unit price, discounts, and tax rate selector.
- **Step 3:** Real-time summary: Subtotal, Jurisdictional Tax (CGST+SGST / VAT / Sales Tax), Shipping, Total.
- **Step 4:** Actions: `[ Save as Draft ]`, `[ Issue & Post to Ledger ]`, `[ Share PDF via WhatsApp / Email ]`.

---

### Screen 7: Banking & Interactive Reconciliation
- **Visual Design:** Directly matching **Reference Image 2 (Lower Card: Bank Account)**.
- **Top Card:** Connected bank feed, statement balance vs ledger balance, difference indicator.
- **The "120 To Review" Pill:** Circular highlighted pill displaying count of unmatched bank feed lines.
- **Swipe Reconciliation Queue:** Card stack displaying bank transaction (date, payee, amount) matched against proposed ledger entries with confidence percentage (98% match). User swipes right to Confirm & Post, swipes left to Create New Journal Entry.

---

### Screen 8: Expense Tracking & OCR Camera Capture
- Quick camera capture for physical receipts.
- On-device ML kit OCR extracts: Store Name, Transaction Date, Total Amount, Tax.
- Pre-fills expense category and asks user for 1-tap confirmation before posting.

---

### Screen 9: Inventory & Stock Control
- Item catalog with SKU, barcode, current stock quantity, and valuation.
- In-app camera barcode scanner for instant lookups during point-of-sale billing or stock intake.
- Stock adjustment sheet (Damage, Shrinkage, Audit Count) generating adjusting journal lines.

---

### Screen 10: Financial Statements & Reports
- **Trial Balance:** Interactive table showing balanced debit and credit columns.
- **Profit & Loss:** Revenue, Cost of Goods Sold, Gross Profit, Operating Expenses, Net Profit with comparative periods.
- **Balance Sheet:** Assets = Liabilities + Equity with drill-down into account lines.
- **Export Formats:** High-resolution PDF with official company header, CSV, Excel.

---

### Screen 11: Customer Self-Service Portal (`/c/[token]`)
- Web-responsive, mobile-first public portal accessible via unique HMAC token.
- Displays: Merchant branding, total amount due, transaction timeline, dispute button.
- **Pay Now Button:** Integrates with Razorpay / Stripe to enable the end-customer to clear dues via UPI, Cards, or NetBanking directly from their browser.
