/**
 * Chart of Accounts (COA) Hierarchy & System Accounts
 * Defines standard GAAP/IFRS account structures and normal balance rules.
 */

export type AccountType = 'ASSET' | 'LIABILITY' | 'EQUITY' | 'REVENUE' | 'EXPENSE';

export interface AccountDefinition {
    code: string;
    name: string;
    type: AccountType;
    subType: string;
    normalBalance: 'DEBIT' | 'CREDIT';
    description: string;
    isSystemAccount: boolean;
}

export const SYSTEM_ACCOUNT_CODES = {
    CASH_ON_HAND: '1010',
    PETTY_CASH: '1020',
    BANK_CHECKING: '1050',
    UNDEPOSITED_FUNDS: '1060',
    ACCOUNTS_RECEIVABLE: '1200',
    ALLOWANCE_DOUBTFUL_ACCOUNTS: '1210',
    INVENTORY_ASSET: '1310',
    ACCOUNTS_PAYABLE: '2010',
    SALES_TAX_PAYABLE: '2110',
    GST_CGST_PAYABLE: '2120',
    GST_SGST_PAYABLE: '2122',
    GST_IGST_PAYABLE: '2124',
    OWNERS_CAPITAL: '3010',
    RETAINED_EARNINGS: '3100',
    OPENING_BALANCE_EQUITY: '3200',
    SALES_REVENUE: '4010',
    SERVICE_REVENUE: '4020',
    SALES_DISCOUNTS: '4090',
    COST_OF_GOODS_SOLD: '5010',
    PURCHASE_DISCOUNTS: '5090',
    ADVERTISING_EXPENSE: '6010',
    BANK_FEES_EXPENSE: '6020',
    OFFICE_SUPPLIES_EXPENSE: '6050',
    RENT_EXPENSE: '6100',
    UTILITIES_EXPENSE: '6150',
    MISC_EXPENSE: '6900'
} as const;

export const STANDARD_CHART_OF_ACCOUNTS: AccountDefinition[] = [
    // 1000 - ASSETS (Normal Balance: DEBIT)
    {
        code: SYSTEM_ACCOUNT_CODES.CASH_ON_HAND,
        name: 'Cash on Hand',
        type: 'ASSET',
        subType: 'CASH',
        normalBalance: 'DEBIT',
        description: 'Physical cash drawer or register balance',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.BANK_CHECKING,
        name: 'Operating Bank Account',
        type: 'ASSET',
        subType: 'BANK',
        normalBalance: 'DEBIT',
        description: 'Primary business checking or current account',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.UNDEPOSITED_FUNDS,
        name: 'Undeposited Funds',
        type: 'ASSET',
        subType: 'CLEARING',
        normalBalance: 'DEBIT',
        description: 'Payments received awaiting bank clearing',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.ACCOUNTS_RECEIVABLE,
        name: 'Accounts Receivable (Control Account)',
        type: 'ASSET',
        subType: 'RECEIVABLE',
        normalBalance: 'DEBIT',
        description: 'Total outstanding customer credit balances',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.INVENTORY_ASSET,
        name: 'Merchandise Inventory',
        type: 'ASSET',
        subType: 'INVENTORY',
        normalBalance: 'DEBIT',
        description: 'Valuation of physical stock held for sale',
        isSystemAccount: true
    },

    // 2000 - LIABILITIES (Normal Balance: CREDIT)
    {
        code: SYSTEM_ACCOUNT_CODES.ACCOUNTS_PAYABLE,
        name: 'Accounts Payable (Control Account)',
        type: 'LIABILITY',
        subType: 'PAYABLE',
        normalBalance: 'CREDIT',
        description: 'Total outstanding balances owed to suppliers',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.SALES_TAX_PAYABLE,
        name: 'Sales Tax / VAT Output Payable',
        type: 'LIABILITY',
        subType: 'TAX_PAYABLE',
        normalBalance: 'CREDIT',
        description: 'Collected sales tax owed to tax authority',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.GST_CGST_PAYABLE,
        name: 'GST - CGST Output Payable',
        type: 'LIABILITY',
        subType: 'TAX_PAYABLE',
        normalBalance: 'CREDIT',
        description: 'Central GST collected on intra-state sales',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.GST_SGST_PAYABLE,
        name: 'GST - SGST Output Payable',
        type: 'LIABILITY',
        subType: 'TAX_PAYABLE',
        normalBalance: 'CREDIT',
        description: 'State GST collected on intra-state sales',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.GST_IGST_PAYABLE,
        name: 'GST - IGST Output Payable',
        type: 'LIABILITY',
        subType: 'TAX_PAYABLE',
        normalBalance: 'CREDIT',
        description: 'Integrated GST collected on inter-state sales',
        isSystemAccount: true
    },

    // 3000 - EQUITY (Normal Balance: CREDIT)
    {
        code: SYSTEM_ACCOUNT_CODES.OWNERS_CAPITAL,
        name: "Owner's Equity / Capital",
        type: 'EQUITY',
        subType: 'CAPITAL',
        normalBalance: 'CREDIT',
        description: 'Cumulative capital invested by business owner',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.RETAINED_EARNINGS,
        name: 'Retained Earnings',
        type: 'EQUITY',
        subType: 'RETAINED_EARNINGS',
        normalBalance: 'CREDIT',
        description: 'Accumulated net income retained in the business',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.OPENING_BALANCE_EQUITY,
        name: 'Opening Balance Equity',
        type: 'EQUITY',
        subType: 'OPENING_EQUITY',
        normalBalance: 'CREDIT',
        description: 'Offsetting equity account for historical ledger migrations',
        isSystemAccount: true
    },

    // 4000 - REVENUE (Normal Balance: CREDIT)
    {
        code: SYSTEM_ACCOUNT_CODES.SALES_REVENUE,
        name: 'Sales Revenue',
        type: 'REVENUE',
        subType: 'OPERATING_REVENUE',
        normalBalance: 'CREDIT',
        description: 'Gross income from the sale of merchandise',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.SERVICE_REVENUE,
        name: 'Service Revenue',
        type: 'REVENUE',
        subType: 'OPERATING_REVENUE',
        normalBalance: 'CREDIT',
        description: 'Income from services rendered',
        isSystemAccount: true
    },

    // 5000 - COST OF GOODS SOLD (Normal Balance: DEBIT)
    {
        code: SYSTEM_ACCOUNT_CODES.COST_OF_GOODS_SOLD,
        name: 'Cost of Goods Sold (COGS)',
        type: 'EXPENSE',
        subType: 'COGS',
        normalBalance: 'DEBIT',
        description: 'Direct cost of merchandise sold to customers',
        isSystemAccount: true
    },

    // 6000 - OPERATING EXPENSES (Normal Balance: DEBIT)
    {
        code: SYSTEM_ACCOUNT_CODES.ADVERTISING_EXPENSE,
        name: 'Advertising & Marketing',
        type: 'EXPENSE',
        subType: 'OPERATING_EXPENSE',
        normalBalance: 'DEBIT',
        description: 'Promotional, advertising, and marketing costs',
        isSystemAccount: false
    },
    {
        code: SYSTEM_ACCOUNT_CODES.BANK_FEES_EXPENSE,
        name: 'Bank & Payment Gateway Processing Fees',
        type: 'EXPENSE',
        subType: 'FINANCIAL_EXPENSE',
        normalBalance: 'DEBIT',
        description: 'Payment gateway commissions and banking charges',
        isSystemAccount: true
    },
    {
        code: SYSTEM_ACCOUNT_CODES.OFFICE_SUPPLIES_EXPENSE,
        name: 'Office Supplies & Software',
        type: 'EXPENSE',
        subType: 'OPERATING_EXPENSE',
        normalBalance: 'DEBIT',
        description: 'Consumables, stationeries, and SaaS tools',
        isSystemAccount: false
    },
    {
        code: SYSTEM_ACCOUNT_CODES.RENT_EXPENSE,
        name: 'Rent & Lease Expense',
        type: 'EXPENSE',
        subType: 'OPERATING_EXPENSE',
        normalBalance: 'DEBIT',
        description: 'Commercial store and warehouse lease costs',
        isSystemAccount: false
    },
    {
        code: SYSTEM_ACCOUNT_CODES.UTILITIES_EXPENSE,
        name: 'Utilities (Electricity, Internet, Water)',
        type: 'EXPENSE',
        subType: 'OPERATING_EXPENSE',
        normalBalance: 'DEBIT',
        description: 'Monthly utility bills',
        isSystemAccount: false
    },
    {
        code: SYSTEM_ACCOUNT_CODES.MISC_EXPENSE,
        name: 'Miscellaneous Expense',
        type: 'EXPENSE',
        subType: 'OTHER_EXPENSE',
        normalBalance: 'DEBIT',
        description: 'Other non-categorized operating expenses',
        isSystemAccount: false
    }
];

export function getAccountNormalBalance(type: AccountType): 'DEBIT' | 'CREDIT' {
    switch (type) {
        case 'ASSET':
        case 'EXPENSE':
            return 'DEBIT';
        case 'LIABILITY':
        case 'EQUITY':
        case 'REVENUE':
            return 'CREDIT';
    }
}
