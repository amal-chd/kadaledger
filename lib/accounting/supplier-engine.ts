import { Money } from './money';
import { SYSTEM_ACCOUNT_CODES } from './chart-of-accounts';
import { JournalEntryInput, validateJournalEntry, PostedJournalEntry } from './journal-engine';

export interface Supplier {
    id: string;
    businessId: string;
    name: string;
    contactPerson?: string;
    phoneNumber?: string;
    email?: string;
    taxId?: string; // GSTIN / VAT
    address?: string;
    currentPayable: bigint; // Minor units
    currency: string;
    createdAt: string;
    updatedAt: string;
}

export interface SupplierBillInput {
    id?: string;
    businessId: string;
    supplierId: string;
    billNumber: string;
    billDate: string; // YYYY-MM-DD
    dueDate?: string;
    description?: string;
    amount: bigint | number;
    expenseOrAssetAccountCode?: string; // Default: Merchandise Inventory (1310)
    currency?: string;
}

export interface SupplierPaymentInput {
    id?: string;
    businessId: string;
    supplierId: string;
    paymentDate: string; // YYYY-MM-DD
    amount: bigint | number;
    paymentAccountCode?: string; // Default: Operating Bank (1050) or Cash (1010)
    referenceNumber?: string;
    currency?: string;
}

/**
 * Builds a balanced Double-Entry Journal Entry for an incoming Supplier Bill:
 * - Debit: Inventory Asset (1310) or Operating Expense (6xxx)
 * - Credit: Accounts Payable (2010) [Linked to supplierId subledger]
 */
export function buildSupplierBillJournal(bill: SupplierBillInput): JournalEntryInput {
    const rawAmount = typeof bill.amount === 'bigint' ? bill.amount : BigInt(Math.round(bill.amount));
    const expenseOrAssetAccount = bill.expenseOrAssetAccountCode || SYSTEM_ACCOUNT_CODES.INVENTORY_ASSET;
    const currency = bill.currency || 'USD';

    return {
        id: bill.id || `bill_${Date.now()}`,
        businessId: bill.businessId,
        entryNumber: `BILL-${bill.billNumber}`,
        entryDate: bill.billDate,
        description: bill.description || `Supplier Bill #${bill.billNumber}`,
        sourceType: 'BILL',
        sourceId: bill.supplierId,
        lines: [
            {
                accountId: expenseOrAssetAccount,
                debit: rawAmount,
                credit: 0n,
                description: `Bill ${bill.billNumber} Inventory/Expense`,
                currency,
                supplierId: bill.supplierId
            },
            {
                accountId: SYSTEM_ACCOUNT_CODES.ACCOUNTS_PAYABLE,
                debit: 0n,
                credit: rawAmount,
                description: `Accounts Payable for Bill ${bill.billNumber}`,
                currency,
                supplierId: bill.supplierId
            }
        ]
    };
}

/**
 * Builds a balanced Double-Entry Journal Entry for a Payment made to a Supplier:
 * - Debit: Accounts Payable (2010) [Reduces supplier debt]
 * - Credit: Operating Bank Account (1050) or Cash (1010) [Reduces funds]
 */
export function buildSupplierPaymentJournal(payment: SupplierPaymentInput): JournalEntryInput {
    const rawAmount = typeof payment.amount === 'bigint' ? payment.amount : BigInt(Math.round(payment.amount));
    const paymentAccount = payment.paymentAccountCode || SYSTEM_ACCOUNT_CODES.BANK_CHECKING;
    const currency = payment.currency || 'USD';

    return {
        id: payment.id || `spmt_${Date.now()}`,
        businessId: payment.businessId,
        entryNumber: `SPAY-${payment.referenceNumber || Date.now().toString().slice(-6)}`,
        entryDate: payment.paymentDate,
        description: `Supplier payment ref: ${payment.referenceNumber || 'Cash/Transfer'}`,
        sourceType: 'PAYMENT',
        sourceId: payment.supplierId,
        lines: [
            {
                accountId: SYSTEM_ACCOUNT_CODES.ACCOUNTS_PAYABLE,
                debit: rawAmount,
                credit: 0n,
                description: `Settlement of Accounts Payable`,
                currency,
                supplierId: payment.supplierId
            },
            {
                accountId: paymentAccount,
                debit: 0n,
                credit: rawAmount,
                description: `Payment disbursed via ${paymentAccount}`,
                currency,
                supplierId: payment.supplierId
            }
        ]
    };
}
