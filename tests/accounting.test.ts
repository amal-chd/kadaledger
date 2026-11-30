import { Money } from '@/lib/accounting/money';
import {
    STANDARD_CHART_OF_ACCOUNTS,
    SYSTEM_ACCOUNT_CODES,
    getAccountNormalBalance
} from '@/lib/accounting/chart-of-accounts';
import {
    validateJournalEntry,
    createReversalJournal,
    calculateAccountBalance,
    UnbalancedJournalError,
    InvalidJournalError,
    PostedJournalEntry
} from '@/lib/accounting/journal-engine';
import {
    calculateInvoice,
    buildInvoiceIssuanceJournal,
    buildCustomerPaymentJournal
} from '@/lib/accounting/invoicing-engine';
import {
    buildSupplierBillJournal,
    buildSupplierPaymentJournal
} from '@/lib/accounting/supplier-engine';
import { matchBankTransactions, BankStatementLine } from '@/lib/accounting/banking-engine';
import { generateTrialBalance, generateProfitAndLoss, generateBalanceSheet } from '@/lib/accounting/reports';

describe('Financial & Accounting Core Engine Suites', () => {

    describe('1. Integer Money & Multi-Currency Engine', () => {
        test('creates Money from minor and major units correctly', () => {
            const m1 = new Money(1999, 'USD'); // 1999 cents = $19.99
            expect(m1.amount).toBe(1999n);
            expect(m1.toMajor()).toBe(19.99);

            const m2 = Money.fromMajor(49.50, 'USD');
            expect(m2.amount).toBe(4950n);
            expect(m2.toMajor()).toBe(49.5);
        });

        test('handles addition and subtraction without floating-point errors', () => {
            const a = new Money(10n, 'USD'); // $0.10
            const b = new Money(20n, 'USD'); // $0.20
            const sum = a.add(b);
            expect(sum.amount).toBe(30n);
            expect(sum.toMajor()).toBe(0.3);

            const diff = b.subtract(a);
            expect(diff.amount).toBe(10n);
        });

        test('throws error on currency mismatch', () => {
            const usd = new Money(100n, 'USD');
            const inr = new Money(100n, 'INR');
            expect(() => usd.add(inr)).toThrow('Currency mismatch');
        });

        test('multiplies with Banker rounding (Half-Even)', () => {
            const m = new Money(1000n, 'USD'); // $10.00
            const product = m.multiply(1.05); // 5% tax -> 1050 cents ($10.50)
            expect(product.amount).toBe(1050n);
        });

        test('allocates money without losing cents across uneven weights', () => {
            const hundred = new Money(100n, 'USD'); // $1.00 (100 cents)
            // Split 3 ways evenly: 100 / 3 = 33.333...
            const shares = hundred.allocate([1, 1, 1]);
            expect(shares.length).toBe(3);
            const total = shares.reduce((acc, s) => acc + s.amount, 0n);
            expect(total).toBe(100n); // Exact 100 cents preserved!
            expect(shares[0].amount).toBe(34n); // Remainder distributed fairly
            expect(shares[1].amount).toBe(33n);
            expect(shares[2].amount).toBe(33n);
        });
    });

    describe('2. Chart of Accounts & Normal Balances', () => {
        test('verifies all standard accounts have valid normal balance', () => {
            expect(STANDARD_CHART_OF_ACCOUNTS.length).toBeGreaterThanOrEqual(15);
            expect(getAccountNormalBalance('ASSET')).toBe('DEBIT');
            expect(getAccountNormalBalance('EXPENSE')).toBe('DEBIT');
            expect(getAccountNormalBalance('LIABILITY')).toBe('CREDIT');
            expect(getAccountNormalBalance('EQUITY')).toBe('CREDIT');
            expect(getAccountNormalBalance('REVENUE')).toBe('CREDIT');
        });
    });

    describe('3. Double-Entry Journal Engine', () => {
        test('successfully validates balanced journal entry', () => {
            const entry = {
                businessId: 'biz_1',
                entryDate: '2026-11-20',
                description: 'Cash sale of merchandise',
                lines: [
                    { accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND, debit: 50000n, credit: 0n },
                    { accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0n, credit: 50000n }
                ]
            };

            const result = validateJournalEntry(entry, 'USD');
            expect(result.totalDebit).toBe(50000n);
            expect(result.totalCredit).toBe(50000n);
            expect(result.validatedLines.length).toBe(2);
        });

        test('strictly throws UnbalancedJournalError when debits != credits', () => {
            const unbalanced = {
                businessId: 'biz_1',
                entryDate: '2026-11-20',
                description: 'Unbalanced entry',
                lines: [
                    { accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND, debit: 50000n, credit: 0n },
                    { accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE, debit: 0n, credit: 40000n }
                ]
            };

            expect(() => validateJournalEntry(unbalanced, 'USD')).toThrow(UnbalancedJournalError);
        });

        test('throws InvalidJournalError if fewer than 2 lines provided', () => {
            const singleLine = {
                businessId: 'biz_1',
                entryDate: '2026-11-20',
                description: 'Single line',
                lines: [
                    { accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND, debit: 50000n, credit: 0n }
                ]
            };

            expect(() => validateJournalEntry(singleLine, 'USD')).toThrow(InvalidJournalError);
        });

        test('creates correct inverted reversal journal entry', () => {
            const original: PostedJournalEntry = {
                id: 'je_100',
                businessId: 'biz_1',
                entryNumber: 'JE-100',
                entryDate: '2026-11-20',
                description: 'Initial entry',
                sourceType: 'MANUAL',
                status: 'POSTED',
                isReversal: false,
                totalAmount: 10000n,
                lines: [
                    {
                        id: 'line_1',
                        journalEntryId: 'je_100',
                        accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND,
                        description: 'Cash',
                        debit: 10000n,
                        credit: 0n,
                        currency: 'USD'
                    },
                    {
                        id: 'line_2',
                        journalEntryId: 'je_100',
                        accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE,
                        description: 'Sales',
                        debit: 0n,
                        credit: 10000n,
                        currency: 'USD'
                    }
                ],
                postedAt: new Date().toISOString()
            };

            const reversal = createReversalJournal(original, 'Customer returned merchandise');
            expect(reversal.isReversal).toBe(true);
            expect(reversal.lines[0].debit).toBe(0n);
            expect(reversal.lines[0].credit).toBe(10000n); // Inverted!
            expect(reversal.lines[1].debit).toBe(10000n);  // Inverted!
            expect(reversal.lines[1].credit).toBe(0n);
        });
    });

    describe('4. Invoicing Engine & Financial Line Calculation', () => {
        test('calculates line items, discounts, and taxes correctly', () => {
            const invoiceInput = {
                businessId: 'biz_1',
                customerId: 'cust_42',
                invoiceNumber: 'INV-001',
                issueDate: '2026-11-20',
                dueDate: '2026-12-05',
                currency: 'USD',
                lines: [
                    {
                        description: 'Consulting Service',
                        quantity: 10,
                        unitPrice: 10000n, // $100.00 each
                        discount: 10000n,  // $100.00 discount on line
                        taxRatePercentage: 10 // 10% tax
                    }
                ]
            };

            const calculated = calculateInvoice(invoiceInput);
            // Gross: 10 * 100 = $1,000 (100,000 cents)
            // Discount: $100 (10,000 cents)
            // Net Subtotal: $900 (90,000 cents)
            // Tax: 10% of $900 = $90 (9,000 cents)
            // Total: $990 (99,000 cents)
            expect(calculated.subtotalAmount).toBe(100000n);
            expect(calculated.discountAmount).toBe(10000n);
            expect(calculated.taxAmount).toBe(9000n);
            expect(calculated.totalAmount).toBe(99000n);
            expect(calculated.balanceDue).toBe(99000n);

            // Verify issuance journal balances
            const journal = buildInvoiceIssuanceJournal(calculated);
            const validated = validateJournalEntry(journal, 'USD');
            expect(validated.totalDebit).toBe(99000n);
            expect(validated.totalCredit).toBe(99000n);
        });

        test('builds balanced customer payment journal entry', () => {
            const pmtJournal = buildCustomerPaymentJournal(
                'biz_1',
                'cust_42',
                50000n,
                '2026-11-21',
                'RCPT-01'
            );
            const validated = validateJournalEntry(pmtJournal, 'USD');
            expect(validated.totalDebit).toBe(50000n);
            expect(validated.totalCredit).toBe(50000n);
        });
    });

    describe('5. Supplier & Accounts Payable Subledger', () => {
        test('generates balanced journal for incoming supplier bill', () => {
            const billJournal = buildSupplierBillJournal({
                businessId: 'biz_1',
                supplierId: 'sup_99',
                billNumber: 'SUP-BILL-77',
                billDate: '2026-11-20',
                amount: 75000n, // $750.00
                currency: 'USD'
            });

            const validated = validateJournalEntry(billJournal, 'USD');
            expect(validated.totalDebit).toBe(75000n);
            expect(validated.totalCredit).toBe(75000n);
        });

        test('generates balanced journal for payment made to supplier', () => {
            const payJournal = buildSupplierPaymentJournal({
                businessId: 'biz_1',
                supplierId: 'sup_99',
                paymentDate: '2026-11-22',
                amount: 75000n,
                currency: 'USD'
            });

            const validated = validateJournalEntry(payJournal, 'USD');
            expect(validated.totalDebit).toBe(75000n);
            expect(validated.totalCredit).toBe(75000n);
        });
    });

    describe('6. Banking Reconciliation Engine & Auto-Matching', () => {
        test('matches bank statement feed line against GL entry with confidence score', () => {
            const bankLines: BankStatementLine[] = [
                {
                    id: 'b_1',
                    bankAccountId: 'bank_1',
                    date: '2026-11-20',
                    amount: 25000n, // +$250.00 deposit
                    payeeOrDescription: 'Acme Corp Customer Payment',
                    status: 'UNMATCHED'
                }
            ];

            const glLines = [
                {
                    id: 'gl_1',
                    journalEntryId: 'je_1',
                    accountId: SYSTEM_ACCOUNT_CODES.BANK_CHECKING,
                    description: 'Acme Corp Customer Payment',
                    debit: 25000n, // $250.00 debit to bank
                    credit: 0n,
                    currency: 'USD'
                }
            ];

            const matchResult = matchBankTransactions(bankLines, glLines);
            expect(matchResult.suggestions.length).toBe(1);
            expect(matchResult.suggestions[0].confidenceScore).toBe(90); // 60 (amount) + 30 (desc)
            expect(matchResult.suggestions[0].suggestedJournalLine?.id).toBe('gl_1');
            expect(matchResult.totalToReview).toBe(1);
        });
    });

    describe('7. Financial Statement Derivations (Trial Balance, P&L, Balance Sheet)', () => {
        test('generates balanced trial balance and balance sheet from journal flow', () => {
            const lines = [
                // Owner invests $1,000 cash
                {
                    id: 'l1',
                    journalEntryId: 'je1',
                    accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND,
                    description: 'Capital',
                    debit: 100000n,
                    credit: 0n,
                    currency: 'USD'
                },
                {
                    id: 'l2',
                    journalEntryId: 'je1',
                    accountId: SYSTEM_ACCOUNT_CODES.OWNERS_CAPITAL,
                    description: 'Capital',
                    debit: 0n,
                    credit: 100000n,
                    currency: 'USD'
                },
                // Cash sale of $400
                {
                    id: 'l3',
                    journalEntryId: 'je2',
                    accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND,
                    description: 'Sale',
                    debit: 40000n,
                    credit: 0n,
                    currency: 'USD'
                },
                {
                    id: 'l4',
                    journalEntryId: 'je2',
                    accountId: SYSTEM_ACCOUNT_CODES.SALES_REVENUE,
                    description: 'Sale',
                    debit: 0n,
                    credit: 40000n,
                    currency: 'USD'
                },
                // Rent expense paid in cash $100
                {
                    id: 'l5',
                    journalEntryId: 'je3',
                    accountId: SYSTEM_ACCOUNT_CODES.RENT_EXPENSE,
                    description: 'Rent',
                    debit: 10000n,
                    credit: 0n,
                    currency: 'USD'
                },
                {
                    id: 'l6',
                    journalEntryId: 'je3',
                    accountId: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND,
                    description: 'Rent',
                    debit: 0n,
                    credit: 10000n,
                    currency: 'USD'
                }
            ];

            // 1. Trial Balance Check
            const tb = generateTrialBalance(STANDARD_CHART_OF_ACCOUNTS, lines);
            expect(tb.isBalanced).toBe(true);
            expect(tb.totalDebit).toBe(tb.totalCredit);
            expect(tb.difference).toBe(0n);

            // 2. Profit and Loss Check
            const pl = generateProfitAndLoss(STANDARD_CHART_OF_ACCOUNTS, lines, '2026-01-01', '2026-12-31');
            expect(pl.revenue.total).toBe(40000n); // $400
            expect(pl.expenses.total).toBe(10000n); // $100
            expect(pl.netProfit).toBe(30000n);      // $300 net profit

            // 3. Balance Sheet Check
            const bs = generateBalanceSheet(STANDARD_CHART_OF_ACCOUNTS, lines);
            expect(bs.isBalanced).toBe(true);
            expect(bs.assets.total).toBe(130000n); // Cash: $1,000 + $400 - $100 = $1,300
            expect(bs.equity.totalWithEarnings).toBe(130000n); // Capital: $1,000 + Net Profit: $300 = $1,300
            expect(bs.discrepancy).toBe(0n);
        });
    });

});
