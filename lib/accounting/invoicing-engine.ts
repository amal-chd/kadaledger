import { Money } from './money';
import { SYSTEM_ACCOUNT_CODES } from './chart-of-accounts';
import { JournalEntryInput, JournalLineInput } from './journal-engine';

export interface InvoiceLineItemInput {
    id?: string;
    description: string;
    quantity: number;
    unitPrice: bigint | number; // minor units
    discount: bigint | number;  // minor units
    taxRatePercentage: number;  // e.g. 18.0 for 18%
}

export interface InvoiceInput {
    id?: string;
    businessId: string;
    customerId: string;
    invoiceNumber: string;
    issueDate: string; // YYYY-MM-DD
    dueDate: string;   // YYYY-MM-DD
    currency: string;
    notes?: string;
    lines: InvoiceLineItemInput[];
}

export interface CalculatedInvoiceLine {
    id: string;
    description: string;
    quantity: number;
    unitPrice: bigint;
    discount: bigint;
    taxRatePercentage: number;
    subtotal: bigint;
    taxAmount: bigint;
    lineTotal: bigint;
}

export interface CalculatedInvoice {
    id: string;
    businessId: string;
    customerId: string;
    invoiceNumber: string;
    issueDate: string;
    dueDate: string;
    currency: string;
    notes?: string;
    lines: CalculatedInvoiceLine[];
    subtotalAmount: bigint;
    discountAmount: bigint;
    taxAmount: bigint;
    totalAmount: bigint;
    paidAmount: bigint;
    balanceDue: bigint;
    status: 'DRAFT' | 'SENT' | 'PAID' | 'PARTIALLY_PAID' | 'OVERDUE' | 'VOID';
}

/**
 * Calculates itemized line items, tax breakdown, and invoice totals using integer money arithmetic.
 */
export function calculateInvoice(input: InvoiceInput): CalculatedInvoice {
    let subtotalAmount = 0n;
    let discountAmount = 0n;
    let taxAmount = 0n;

    const calculatedLines: CalculatedInvoiceLine[] = input.lines.map((line, idx) => {
        const qty = line.quantity || 1;
        const unitPrice = typeof line.unitPrice === 'bigint' ? line.unitPrice : BigInt(Math.round(line.unitPrice || 0));
        const discount = typeof line.discount === 'bigint' ? line.discount : BigInt(Math.round(line.discount || 0));

        // Line gross = qty * unitPrice, qty exact to 3 decimals, rounded half-up
        // to the minor unit (previously truncated, losing a paisa on fractions).
        const qtyMilli = BigInt(Math.round(qty * 1000));
        const rawGross = (unitPrice * qtyMilli + 500n) / 1000n;
        // A discount can't exceed its line. Clamp it so the invoice-level
        // discount equals the sum of what each line actually deducted;
        // otherwise line totals stop adding up to the invoice total.
        const appliedDiscount = discount < rawGross ? discount : rawGross;
        const lineSubtotal = rawGross - appliedDiscount;

        // Calculate tax using scaled integer rounding
        const taxRateBasisPoints = BigInt(Math.round((line.taxRatePercentage || 0) * 100)); // 18% -> 1800 bp
        const lineTax = (lineSubtotal * taxRateBasisPoints + 5000n) / 10000n;
        const lineTotal = lineSubtotal + lineTax;

        subtotalAmount += rawGross;
        discountAmount += appliedDiscount;
        taxAmount += lineTax;

        return {
            id: line.id || `line_${idx}`,
            description: line.description,
            quantity: qty,
            unitPrice,
            discount: appliedDiscount,
            taxRatePercentage: line.taxRatePercentage || 0,
            subtotal: lineSubtotal,
            taxAmount: lineTax,
            lineTotal
        };
    });

    const netSubtotal = subtotalAmount > discountAmount ? subtotalAmount - discountAmount : 0n;
    const totalAmount = netSubtotal + taxAmount;

    return {
        id: input.id || `inv_${Date.now()}`,
        businessId: input.businessId,
        customerId: input.customerId,
        invoiceNumber: input.invoiceNumber,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        currency: input.currency || 'USD',
        notes: input.notes,
        lines: calculatedLines,
        subtotalAmount,
        discountAmount,
        taxAmount,
        totalAmount,
        paidAmount: 0n,
        balanceDue: totalAmount,
        status: 'SENT'
    };
}

/**
 * Builds a balanced Double-Entry Journal Entry when an Invoice is issued:
 * - Debit: Accounts Receivable (1200) [Amount: Total, linked to customer subledger]
 * - Credit: Sales Revenue (4010) [Amount: Net Subtotal]
 * - Credit: Tax Payable (2110) [Amount: Tax]
 */
export function buildInvoiceIssuanceJournal(invoice: CalculatedInvoice): JournalEntryInput {
    const netRevenue = invoice.subtotalAmount > invoice.discountAmount ? invoice.subtotalAmount - invoice.discountAmount : 0n;
    const lines: JournalLineInput[] = [
        {
            accountId: SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
            debit: invoice.totalAmount,
            credit: 0n,
            description: `Invoice #${invoice.invoiceNumber} AR`,
            currency: invoice.currency,
            customerId: invoice.customerId
        },
        {
            accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE,
            debit: 0n,
            credit: netRevenue,
            description: `Invoice #${invoice.invoiceNumber} Revenue`,
            currency: invoice.currency,
            customerId: invoice.customerId
        }
    ];

    if (invoice.taxAmount > 0n) {
        lines.push({
            accountId: SYSTEM_ACCOUNT_CODES.SALES_TAX_PAYABLE,
            debit: 0n,
            credit: invoice.taxAmount,
            description: `Invoice #${invoice.invoiceNumber} Tax Liability`,
            currency: invoice.currency,
            customerId: invoice.customerId
        });
    }

    return {
        id: `je_${invoice.id}`,
        businessId: invoice.businessId,
        entryNumber: `JE-INV-${invoice.invoiceNumber}`,
        entryDate: invoice.issueDate,
        description: `Customer Invoice #${invoice.invoiceNumber}`,
        sourceType: 'INVOICE',
        sourceId: invoice.id,
        lines
    };
}

/**
 * Builds a balanced Double-Entry Journal Entry when a Customer Payment is received against an Invoice:
 * - Debit: Bank Account (1050) or Cash (1010) [Amount: Received]
 * - Credit: Accounts Receivable (1200) [Amount: Received, linked to customer subledger]
 */
export function buildCustomerPaymentJournal(
    businessId: string,
    customerId: string,
    paymentAmount: bigint,
    paymentDate: string,
    receiptNumber: string,
    receivingAccountCode: string = SYSTEM_ACCOUNT_CODES.BANK_CHECKING,
    currency: string = 'USD'
): JournalEntryInput {
    return {
        id: `je_pmt_${Date.now()}`,
        businessId,
        entryNumber: `JE-RCPT-${receiptNumber}`,
        entryDate: paymentDate,
        description: `Customer Payment Received #${receiptNumber}`,
        sourceType: 'PAYMENT',
        sourceId: customerId,
        lines: [
            {
                accountId: receivingAccountCode,
                debit: paymentAmount,
                credit: 0n,
                description: `Payment received in ${receivingAccountCode}`,
                currency,
                customerId
            },
            {
                accountId: SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
                debit: 0n,
                credit: paymentAmount,
                description: `Customer credit clearance`,
                currency,
                customerId
            }
        ]
    };
}
