# LEGACY DATA PRESERVATION & MIGRATION STRATEGY

**Author:** Database Architect & Migration Lead  
**Product:** Kada Ledger (KadaVerse)  
**Priority:** Highest Priority after Financial Correctness  
**Date:** November 2026

---

## 1. Migration Mandate & Guarantees

1. **Zero Data Loss Guarantee:** Not a single vendor, customer, transaction, note, or historical balance may be dropped, truncated, or modified without an explicit, verifiable audit log.
2. **Deterministic Double-Entry Reconciliation:** Every historical customer balance in the legacy single-entry system must reconcile exactly with the opening journal entry posted into the new general ledger.
3. **Read-Only Fallback & Rollback Plan:** The legacy datastore remains frozen in a read-only state throughout the validation window. If balance discrepancies are discovered, rollback to legacy takes fewer than 5 minutes.
4. **Approval Gate:** Production migration requires explicit sign-off following automated checksum and balance reconciliation checks.

---

## 2. Legacy-to-Target Schema Mapping

```
+-----------------------------------+          +--------------------------------------------+
| LEGACY FIRESTORE SCHEMA           |          | TARGET DOUBLE-ENTRY ARCHITECTURE           |
+-----------------------------------+          +--------------------------------------------+
| /vendors/{vendorId}               | -------> | `businesses` & `users` & `memberships`     |
|   - id, businessName, phoneNumber |          |   - Maps to business entity & owner user   |
|   - plan, planStatus              |          |   - Maps to `subscription_plans` link      |
|   - totalPending (counter)        |          |   - Verified against Accounts Receivable GL|
+-----------------------------------+          +--------------------------------------------+
| /vendors/{vendorId}/customers/{id}| -------> | `customers`                                |
|   - id, name, phoneNumber         |          |   - Preserved with exact UUID / IDs        |
|   - balance (mutable counter)     |          |   - Reconciled against Opening Balance JE  |
|   - creditLimit, createdAt        |          |   - Scaled to integer minor units (cents)  |
+-----------------------------------+          +--------------------------------------------+
| /vendors/{vendorId}/transactions  | -------> | `journal_entries` & `journal_lines`        |
|   - id, type (CREDIT/PAYMENT)     |          |   - Converted into balanced debit/credit JE|
|   - amount (float)                |          |   - CREDIT: Dr AR (1200) / Cr Opening Eq   |
|   - date, description             |          |   - PAYMENT: Dr Cash (1010) / Cr AR (1200) |
|   - customerId                    |          |   - Subledger customerId preserved         |
+-----------------------------------+          +--------------------------------------------+
```

---

## 3. Financial Conversion Rules & Balancing Mechanics

In the legacy single-entry system:
- A `CREDIT` transaction of ₹500 represented credit extended to a customer (increasing customer debt).
- A `PAYMENT` transaction of ₹500 represented payment received from a customer (reducing customer debt).

To migrate historical data into the double-entry general ledger without manufacturing false revenue or artificial expenses:
1. **Opening Balance Equity Account (`3200`):** Used as the balancing offset for historical opening entries.
2. **Historical Transaction Journalization:**
   - For every historical `CREDIT` entry:
     - **Debit:** Accounts Receivable (`1200`), Subledger: `customerId`, Amount: `amount * 100` (paise).
     - **Credit:** Opening Balance Equity (`3200`), Amount: `amount * 100` (paise).
   - For every historical `PAYMENT` entry:
     - **Debit:** Cash on Hand (`1010`) or Bank Account (`1050`), Amount: `amount * 100`.
     - **Credit:** Accounts Receivable (`1200`), Subledger: `customerId`, Amount: `amount * 100`.
3. **Reconciliation Invariant Check:**
   $$\text{Legacy Customer Balance} \equiv \sum \text{Historical Debits} - \sum \text{Historical Credits}$$
   If any variance $\Delta \neq 0$ is detected between the legacy stored counter and the sum of transactions, an explicit `HISTORICAL_BALANCE_ADJUSTMENT` journal entry is flagged for merchant review.

---

## 4. Multi-Stage Migration Protocol

```mermaid
flowchart LR
    S1[Stage 1: Pre-Migration Snapshot & Backup] --> S2[Stage 2: Staging Schema Provisioning]
    S2 --> S3[Stage 3: Extract & Transform via Script]
    S3 --> S4[Stage 4: Automated Balance Reconciliation]
    S4 --> S5{Discrepancies > 0?}
    S5 -- Yes --> S6[Generate Discrepancy Report & Halt]
    S5 -- No --> S7[Stage 5: Verification & Go/No-Go Approval]
    S7 --> S8[Stage 6: Cutover & Enable Production Read/Write]
```

### Phase 1: Pre-Migration Snapshot
- Execute full Firestore export to Google Cloud Storage bucket (`gs://kada-backups/pre-migration-YYYYMMDD/`).
- Compute SHA-256 hash checksums of all customer and transaction documents.

### Phase 2: Staging Migration Run
- Run `scripts/migrate-to-double-entry.ts` against a dedicated staging database.
- Process all vendors in batches of 100.

### Phase 3: Automated Balance Audit Script
- For every migrated business, the script runs:
  ```typescript
  const legacyBalance = legacyDoc.totalPending;
  const migratedArBalance = await getGLAccountBalance(bizId, '1200');
  assert(legacyBalance * 100 === migratedArBalance, `Mismatch in vendor ${bizId}`);
  ```

### Phase 4: Production Cutover & Rollback Protocol
- If reconciliation passes 100% of assertion checks, switch production API traffic to v2 endpoints.
- In case of critical issue during the 48-hour transition window, flip DNS / proxy routing back to legacy v1 read-only fallback mode.
