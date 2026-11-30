# PRODUCT REQUIREMENTS DOCUMENT (PRD): KADA LEDGER SAAS

**Document Version:** 2.0.0 (Global Transformation)  
**Product:** Kada Ledger  
**Company:** KadaVerse  
**Author:** Chief Product Officer & Product Architecture Board  
**Target Release:** 2026-2027 International Expansion

---

## 1. Product Vision & Principles

### 1.1 Vision Statement
Transform Kada Ledger from a local digital credit ledger (*Khata*) into an international-grade, mobile-first financial management platform that combines the radical simplicity of a digital notebook with the rigor of an enterprise double-entry accounting engine.

### 1.2 Core Product Principles
1. **Radical Simplicity at the Surface, Absolute Rigor at the Core:** A shop owner or freelance consultant can record a payment in 2 taps; under the hood, the system creates balanced, immutable, GAAP/IFRS-compliant double-entry journal entries.
2. **Offline-First Resilience:** The mobile application must function seamlessly in environments with zero or intermittent internet connectivity, caching mutations locally and synchronizing deterministically upon reconnection.
3. **Zero Financial Drift:** Never use floating-point numbers for money. Balances are derived or strictly reconciled from immutable ledger entries.
4. **Universal Multi-Jurisdiction:** Built from Day 1 for international operation with multi-currency arithmetic, localized tax calculation engines, multi-language support (English, Hindi, Malayalam, Arabic, French, Spanish), and RTL compatibility.
5. **Aesthetic Excellence:** Adhere to the approved luxury consumer financial visual design system (Warm Terracotta / Coral Luxe and OLED Obsidian Dark Mode).

---

## 2. User Personas & Target Segments

| Persona | Role | Primary Needs | Key Pain Points in Competitors |
|---|---|---|---|
| **Ramesh (Retail Merchant)** | General Store Owner (India) | Fast customer credit recording, quick barcode billing, automated WhatsApp payment reminders. | Tally is too complex and desktop-bound; Khatabook lacks inventory and supplier bills. |
| **Amina (Boutique Founder)** | Apparel & Home Decor (UAE) | Bilingual Arabic/English invoices, ZATCA VAT compliance, Card/Apple Pay payment links. | International tools (QuickBooks) have poor Arabic/RTL support and expensive local addons. |
| **David (Freelance Consultant)** | Creative Agency Lead (UK/US) | Client invoicing, milestone payments, expense tracking with receipt photos, multi-currency receipts. | FreshBooks is expensive per client; QuickBooks mobile app is slow and cluttered. |
| **Fatima (Wholesale Distributor)** | FMCG Distributor (Southeast Asia) | Multi-warehouse stock tracking, supplier payment terms, accounts payable aging, staff permissions. | Enterprise ERPs (SAP/NetSuite) are prohibitively expensive and require consultants. |
| **Suresh (Chartered Accountant)** | Certified Tax Advisor & Bookkeeper | Balanced Trial Balance, General Ledger export, adjustment journals, audit trails. | Hate manual bookkeeping spreadsheets and untrustworthy single-entry records from clients. |

---

## 3. Product Functional Requirements (Modules A through T)

### MODULE A: FINANCIAL DASHBOARD
- Real-time financial metrics: Total Revenue, Total Expenses, Net Profit, Operating Cash Position, Accounts Receivable (AR), Accounts Payable (AP).
- Quick Action Carousel: 4 circular action pills (`[ ↙ Receive ] [ ↗ Send ] [ ⇄ Transfer ] [ + Add Transaction ]`).
- Interactive Visualizations: Category expense donut chart with thin pointers, Overdue vs Due invoice progress bars, and Bank reconciliation status pills ("120 To Review").
- Filters: Date range picker (Today, This Week, Month-to-date, Year-to-date, Custom), multi-currency toggle, business and branch switcher.

### MODULE B: CUSTOMER MANAGEMENT (ACCOUNTS RECEIVABLE)
- Customer directory with search, filtering by risk level, and sorting by outstanding balance.
- Customer profiles: Contact info, tax ID/GSTIN, billing/shipping addresses, credit limits, payment terms.
- Subledger tracking: Opening balance, debit/credit transactions, payment allocations, transaction receipts.
- Risk management: Automated flags for credit limit breaches and overdue balances.
- Collections: WhatsApp, SMS, and email payment reminders with personalized customer portal links.

### MODULE C: SUPPLIER MANAGEMENT (ACCOUNTS PAYABLE)
- Comprehensive supplier directory and profile management.
- Supplier bill recording with line-item detail, tax breakdown, and payment due dates.
- Payment scheduling, partial settlements, debit notes for returns, and supplier statement generation.
- Accounts Payable aging report (Current, 1-30 days, 31-60 days, 60+ days overdue).

### MODULE D: PROFESSIONAL DOUBLE-ENTRY ACCOUNTING ENGINE
- **Chart of Accounts (COA):** Standard hierarchical COA covering 5 primary account types (Assets, Liabilities, Equity, Revenue, Expenses).
- **General Ledger & Journal Entries:** Immutable journal entries containing balanced debit and credit lines (`Σ debits === Σ credits`).
- **Atomic Posting:** Every operational event (sale, bill, payment, expense) generates an atomic journal entry.
- **Audit Immutability:** Posted records cannot be updated or deleted in place; corrections require signed reversal journals or authorized adjustments.
- **Financial Statements:** Instant derivation of Trial Balance, Profit & Loss (Income Statement), Balance Sheet, and Cash Flow Statement.
- **Monetary Precision:** All amounts stored as integers in the currency's minor units (e.g., cents, paise) with currency-aware precision scaling.

### MODULE E: INVOICING AND BILLING
- Document Types: Estimates/Quotations, Proforma Invoices, Tax Invoices, Credit Notes, Debit Notes.
- Line items with product/service catalog selection, SKU, quantity, unit price, discounts, and jurisdictional taxes.
- PDF Generation: High-fidelity, beautifully formatted invoices with company logo, payment QR code, and localized terms.
- Distribution: 1-click delivery via WhatsApp, email, or downloadable link.

### MODULE F: PAYMENTS AND COLLECTIONS
- Multi-rail payment support: Cash, Bank Transfer, UPI, Credit/Debit Cards, Digital Wallets.
- Provider-agnostic payment gateway adapter architecture (Razorpay, Stripe, PayPal).
- Dynamic payment links embedded in invoices and WhatsApp reminders.
- Split payment allocation: Distribute a single lump-sum customer payment across multiple open invoices.

### MODULE G: BANKING AND RECONCILIATION
- Bank and credit card account tracking.
- Statement import via standard formats (OFX, QIF, CSV).
- Rule-based transaction matching with confidence scoring.
- Visual reconciliation queue matching bank statement lines against ledger transactions with 1-tap confirmation.

### MODULE H: EXPENSE MANAGEMENT
- Rapid expense recording with category tagging and payment account selection.
- Mobile receipt capture with on-device OCR extraction (vendor, date, total, tax).
- Staff expense claims with multi-step manager/admin approval workflows.
- Tax deductible categorization and recurring subscription expense tracking.

### MODULE I: PURCHASE MANAGEMENT
- Purchase orders (PO) with supplier confirmation workflows.
- Goods Received Notes (GRN) matching against POs and supplier bills (3-way matching).
- Purchase return tracking with automated debit note generation.

### MODULE J: INVENTORY AND STOCK CONTROL
- Product catalog: SKUs, barcodes, variants (color, size), units of measurement (UOM).
- Real-time stock levels across multiple warehouses or store branches.
- Automated Cost of Goods Sold (COGS) journal postings upon sale using FIFO or Weighted Average Costing.
- Low-stock alerts and automated reorder purchase order generation.

### MODULE K: PROJECT AND SERVICE MANAGEMENT
- Project setup with client association, estimated budgets, and milestone deadlines.
- Time tracking and billable hours logging per staff member.
- Project profitability analysis (Billable Revenue vs Labor & Direct Expenses).

### MODULE L: AI BUSINESS ASSISTANT (GUARDRAILED)
- Natural language query interface ("What are my top 3 expenses this month?").
- Predictive cash-flow forecasting based on historical payment patterns.
- Automated anomaly detection (e.g., duplicate bills, unusual supplier price increases).
- **Security Boundary:** AI assistant operates strictly in read-only analysis mode; any transaction drafting requires human confirmation before ledger posting.

### MODULE M: MULTI-BUSINESS AND BRANCH MANAGEMENT
- Multi-tenancy: Single user account can own or join multiple independent businesses.
- Multi-branch support: Branch-level staff assignment, local stock tracking, and inter-branch stock transfers.
- Consolidated multi-entity financial reporting with currency translation.

### MODULE N: STAFF AND ROLE-BASED ACCESS CONTROL (RBAC)
- Standard Roles: Business Owner, Administrator, Accountant, Manager, Cashier, Auditor.
- Granular permission matrix across modules: View, Create, Edit, Approve, Post, Reverse, Export.
- Mandatory approval thresholds for financial adjustments or refunds above configured limits.

### MODULE O: REPORTING AND BUSINESS INTELLIGENCE
- Core Financial Reports: General Ledger, Trial Balance, Profit & Loss, Balance Sheet, Cash Flow.
- Operational Reports: AR/AP Aging, Customer Statements, Stock Valuation, Tax Summary.
- Export formats: High-resolution PDF, structured CSV, Excel (.xlsx), and Tally-compatible XML.

### MODULE P: AUTOMATION ENGINE
- Configurable rules: "If invoice is overdue by 7 days, send WhatsApp reminder with payment link".
- Recurring invoices and automated subscription billing cycles.
- Automated daily/weekly financial summary alerts via email or push notifications.

### MODULE Q: CUSTOMER PORTAL
- Public, token-authenticated, mobile-optimized web portal for customers (`/c/[id]`).
- Features: View outstanding balance, review transaction timeline, download PDF invoices/statements, initiate payment via integrated checkout, confirm account balance, or flag disputes.

### MODULE R: SUBSCRIPTION AND SAAS MANAGEMENT
- Tiered packaging: Free, Starter, Growth, Professional, Enterprise.
- Centralized entitlement checking based on active plan limits (users, branches, invoices, storage).
- Automated renewal, upgrade, downgrade, and grace period enforcement.

### MODULE S: NOTIFICATION ENGINE
- Multi-channel delivery: Push notifications (FCM), Email (SendGrid/SES), SMS, WhatsApp Cloud API.
- Reusable localized message templates with variable substitution.
- Delivery audit logs and automatic retry with exponential backoff.

### MODULE T: GLOBAL ADMINISTRATION
- KadaVerse internal admin portal for tenant oversight, support impersonation (with audited consent), system health monitoring, and feature flag management.

---

## 4. Non-Functional Requirements

- **Performance:** Sub-100ms API response time for ledger queries; 60-120fps smooth animations in Flutter mobile app.
- **Availability:** 99.95% uptime SLA with automated multi-region backup.
- **Security:** TLS 1.3 in transit, AES-256 at rest, strict tenant data isolation, zero plaintext credentials.
- **Compliance:** GDPR data portability, India Digital Personal Data Protection (DPDP) Act, SOC 2 Type II readiness.
