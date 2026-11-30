/**
 * Automated Legacy Data Preservation & Double-Entry Migration Script
 * Reads legacy Firestore vendors, customers, and single-entry transactions,
 * transforms them into balanced double-entry General Ledger journal entries,
 * and performs strict reconciliation auditing to guarantee ZERO data loss.
 *
 * Usage:
 *   npx ts-node scripts/migrate-to-double-entry.ts --audit-only
 *   npx ts-node scripts/migrate-to-double-entry.ts --dry-run
 *   npx ts-node scripts/migrate-to-double-entry.ts --commit
 */

import { firebaseAdmin } from '../lib/firebase-admin';
import { SYSTEM_ACCOUNT_CODES, STANDARD_CHART_OF_ACCOUNTS } from '../lib/accounting/chart-of-accounts';
import { validateJournalEntry, JournalEntryInput, PostedJournalEntry } from '../lib/accounting/journal-engine';
import { Money } from '../lib/accounting/money';

export interface MigrationAuditResult {
    vendorId: string;
    businessName: string;
    legacyCustomerCount: number;
    legacyTransactionCount: number;
    legacyTotalOutstandingMinor: bigint;
    migratedJournalEntriesCount: number;
    migratedArBalanceMinor: bigint;
    discrepancyMinor: bigint;
    status: 'PASS' | 'DISCREPANCY_DETECTED' | 'ERROR';
    notes: string[];
}

export async function auditAndMigrateVendor(
    vendorId: string,
    isCommit: boolean = false
): Promise<MigrationAuditResult> {
    const db = firebaseAdmin.firestore();
    const vendorDoc = await db.collection('vendors').doc(vendorId).get();

    if (!vendorDoc.exists) {
        throw new Error(`Vendor ${vendorId} not found in Firestore`);
    }

    const vendorData = vendorDoc.data() || {};
    const businessName = vendorData.businessName || 'Merchant Store';
    const currency = vendorData.currency || 'INR';

    // 1. Fetch all legacy customers
    const customersSnap = await db
        .collection('vendors')
        .doc(vendorId)
        .collection('customers')
        .get();

    const legacyCustomers = customersSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // 2. Fetch all legacy transactions
    const txSnap = await db
        .collection('vendors')
        .doc(vendorId)
        .collection('transactions')
        .get();

    const legacyTransactions = txSnap.docs.map(doc => ({ id: doc.id, ...doc.data() }));

    // 3. Compute legacy total outstanding
    let legacyTotalOutstandingMinor = 0n;
    for (const c of legacyCustomers) {
        const bal = typeof c.balance === 'number' ? c.balance : parseFloat(c.balance || 0);
        // Convert to minor units (e.g. INR paise or USD cents)
        const minor = BigInt(Math.round(bal * 100));
        legacyTotalOutstandingMinor += minor;
    }

    const journalEntriesToCommit: JournalEntryInput[] = [];
    const notes: string[] = [];

    // 4. Transform transactions into double-entry journal entries
    for (const tx of legacyTransactions) {
        const rawAmount = typeof tx.amount === 'number' ? tx.amount : parseFloat(tx.amount || 0);
        const amountMinor = BigInt(Math.round(rawAmount * 100));
        if (amountMinor <= 0n) continue;

        const txDate = tx.date?.toDate ? tx.date.toDate() : new Date(tx.date || tx.createdAt || Date.now());
        const dateStr = txDate.toISOString().split('T')[0];

        if (tx.type === 'CREDIT') {
            // Customer credit extended (AR increases, Opening Equity / Sales Revenue offsets)
            journalEntriesToCommit.push({
                id: `je_${tx.id}`,
                businessId: vendorId,
                entryNumber: `HIST-CR-${tx.id.slice(-6)}`,
                entryDate: dateStr,
                description: tx.description || 'Historical Customer Credit',
                sourceType: 'MIGRATION',
                sourceId: tx.id,
                lines: [
                    {
                        accountId: SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
                        debit: amountMinor,
                        credit: 0n,
                        description: `Customer credit line`,
                        currency,
                        customerId: tx.customerId
                    },
                    {
                        accountId: SYSTEM_ACCOUNT_CODES.OPENING_BALANCE_EQUITY,
                        debit: 0n,
                        credit: amountMinor,
                        description: `Opening Equity offset for credit entry`,
                        currency,
                        customerId: tx.customerId
                    }
                ]
            });
        } else if (tx.type === 'PAYMENT' || tx.type === 'DEBIT') {
            // Customer payment received (Cash increases, AR decreases)
            journalEntriesToCommit.push({
                id: `je_${tx.id}`,
                businessId: vendorId,
                entryNumber: `HIST-PMT-${tx.id.slice(-6)}`,
                entryDate: dateStr,
                description: tx.description || 'Historical Customer Payment',
                sourceType: 'MIGRATION',
                sourceId: tx.id,
                lines: [
                    {
                        accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND,
                        debit: amountMinor,
                        credit: 0n,
                        description: `Payment received in cash`,
                        currency,
                        customerId: tx.customerId
                    },
                    {
                        accountId: SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
                        debit: 0n,
                        credit: amountMinor,
                        description: `AR clearance`,
                        currency,
                        customerId: tx.customerId
                    }
                ]
            });
        }
    }

    // 5. Verify all candidate journal entries balance mathematically
    let totalMigratedArDebits = 0n;
    let totalMigratedArCredits = 0n;

    for (const je of journalEntriesToCommit) {
        const { totalDebit, totalCredit } = validateJournalEntry(je, currency);
        if (totalDebit !== totalCredit) {
            notes.push(`Unbalanced entry generated for tx ${je.id}`);
        }
        for (const line of je.lines) {
            if (line.accountId === SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE) {
                totalMigratedArDebits += BigInt(line.debit);
                totalMigratedArCredits += BigInt(line.credit);
            }
        }
    }

    const calculatedArBalanceMinor = totalMigratedArDebits - totalMigratedArCredits;
    const discrepancy = legacyTotalOutstandingMinor - calculatedArBalanceMinor;

    let status: 'PASS' | 'DISCREPANCY_DETECTED' | 'ERROR' = 'PASS';
    if (discrepancy !== 0n) {
        status = 'DISCREPANCY_DETECTED';
        notes.push(
            `Discrepancy of ${discrepancy.toString()} minor units between legacy customer balance sum and migrated transactions.`
        );
    }

    // 6. Commit to Firestore if --commit is passed and no unhandled error
    if (isCommit && status === 'PASS') {
        const batch = db.batch();
        // Seed Standard Chart of Accounts
        for (const acc of STANDARD_CHART_OF_ACCOUNTS) {
            const accRef = db.collection('vendors').doc(vendorId).collection('accounts').doc(acc.code);
            batch.set(accRef, { ...acc, businessId: vendorId, updatedAt: new Date() }, { merge: true });
        }

        // Write Journal Entries
        for (const je of journalEntriesToCommit) {
            const jeRef = db.collection('vendors').doc(vendorId).collection('journal_entries').doc(je.id || 'je');
            batch.set(jeRef, { ...je, status: 'POSTED', postedAt: new Date() }, { merge: true });
        }

        await batch.commit();
        notes.push('Successfully committed standard COA and journal entries to Firestore.');
    }

    return {
        vendorId,
        businessName,
        legacyCustomerCount: legacyCustomers.length,
        legacyTransactionCount: legacyTransactions.length,
        legacyTotalOutstandingMinor,
        migratedJournalEntriesCount: journalEntriesToCommit.length,
        migratedArBalanceMinor: calculatedArBalanceMinor,
        discrepancyMinor: discrepancy,
        status,
        notes
    };
}
