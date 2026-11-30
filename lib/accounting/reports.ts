import { AccountDefinition, AccountType, getAccountNormalBalance } from './chart-of-accounts';
import { PostedJournalLine } from './journal-engine';

export interface TrialBalanceRow {
    accountCode: string;
    accountName: string;
    accountType: AccountType;
    totalDebit: bigint;
    totalCredit: bigint;
    netDebit: bigint;
    netCredit: bigint;
}

export interface TrialBalanceReport {
    asOfDate: string;
    rows: TrialBalanceRow[];
    totalDebit: bigint;
    totalCredit: bigint;
    isBalanced: boolean;
    difference: bigint;
}

export interface ProfitAndLossReport {
    startDate: string;
    endDate: string;
    revenue: {
        accounts: { code: string; name: string; amount: bigint }[];
        total: bigint;
    };
    cogs: {
        accounts: { code: string; name: string; amount: bigint }[];
        total: bigint;
    };
    grossProfit: bigint;
    expenses: {
        accounts: { code: string; name: string; amount: bigint }[];
        total: bigint;
    };
    operatingIncome: bigint;
    netProfit: bigint;
}

export interface BalanceSheetReport {
    asOfDate: string;
    assets: {
        accounts: { code: string; name: string; amount: bigint }[];
        total: bigint;
    };
    liabilities: {
        accounts: { code: string; name: string; amount: bigint }[];
        total: bigint;
    };
    equity: {
        accounts: { code: string; name: string; amount: bigint }[];
        total: bigint;
        currentPeriodEarnings: bigint;
        totalWithEarnings: bigint;
    };
    totalLiabilitiesAndEquity: bigint;
    isBalanced: boolean;
    discrepancy: bigint;
}

/**
 * Generates an auditable Trial Balance from posted journal lines and account definitions.
 */
export function generateTrialBalance(
    accounts: AccountDefinition[],
    lines: PostedJournalLine[],
    asOfDate: string = new Date().toISOString().split('T')[0]
): TrialBalanceReport {
    const accountMap = new Map<string, AccountDefinition>();
    for (const acc of accounts) {
        accountMap.set(acc.code, acc);
    }

    const rowMap = new Map<string, { totalDebit: bigint; totalCredit: bigint }>();

    for (const line of lines) {
        // Assume accountId or matching code
        const code = line.accountId;
        const current = rowMap.get(code) || { totalDebit: 0n, totalCredit: 0n };
        current.totalDebit += line.debit;
        current.totalCredit += line.credit;
        rowMap.set(code, current);
    }

    let grandTotalDebit = 0n;
    let grandTotalCredit = 0n;
    const rows: TrialBalanceRow[] = [];

    for (const acc of accounts) {
        const stats = rowMap.get(acc.code) || { totalDebit: 0n, totalCredit: 0n };
        if (stats.totalDebit === 0n && stats.totalCredit === 0n) continue;

        grandTotalDebit += stats.totalDebit;
        grandTotalCredit += stats.totalCredit;

        const normal = getAccountNormalBalance(acc.type);
        let netDebit = 0n;
        let netCredit = 0n;

        if (normal === 'DEBIT') {
            const net = stats.totalDebit - stats.totalCredit;
            if (net >= 0n) netDebit = net;
            else netCredit = -net;
        } else {
            const net = stats.totalCredit - stats.totalDebit;
            if (net >= 0n) netCredit = net;
            else netDebit = -net;
        }

        rows.push({
            accountCode: acc.code,
            accountName: acc.name,
            accountType: acc.type,
            totalDebit: stats.totalDebit,
            totalCredit: stats.totalCredit,
            netDebit,
            netCredit
        });
    }

    return {
        asOfDate,
        rows,
        totalDebit: grandTotalDebit,
        totalCredit: grandTotalCredit,
        isBalanced: grandTotalDebit === grandTotalCredit,
        difference: grandTotalDebit - grandTotalCredit
    };
}

/**
 * Generates GAAP Profit and Loss (Income Statement).
 */
export function generateProfitAndLoss(
    accounts: AccountDefinition[],
    lines: PostedJournalLine[],
    startDate: string,
    endDate: string
): ProfitAndLossReport {
    const accountMap = new Map<string, AccountDefinition>();
    for (const acc of accounts) {
        accountMap.set(acc.code, acc);
    }

    const accountBalances = new Map<string, bigint>();
    for (const line of lines) {
        const code = line.accountId;
        const acc = accountMap.get(code);
        if (!acc) continue;

        const current = accountBalances.get(code) || 0n;
        // Revenue normal is CREDIT, Expense normal is DEBIT
        if (acc.type === 'REVENUE') {
            accountBalances.set(code, current + (line.credit - line.debit));
        } else if (acc.type === 'EXPENSE') {
            accountBalances.set(code, current + (line.debit - line.credit));
        }
    }

    const revenueAccounts: { code: string; name: string; amount: bigint }[] = [];
    const cogsAccounts: { code: string; name: string; amount: bigint }[] = [];
    const expenseAccounts: { code: string; name: string; amount: bigint }[] = [];

    let totalRevenue = 0n;
    let totalCogs = 0n;
    let totalExpenses = 0n;

    for (const acc of accounts) {
        const amount = accountBalances.get(acc.code) || 0n;
        if (amount === 0n) continue;

        if (acc.type === 'REVENUE') {
            revenueAccounts.push({ code: acc.code, name: acc.name, amount });
            totalRevenue += amount;
        } else if (acc.type === 'EXPENSE') {
            if (acc.subType === 'COGS') {
                cogsAccounts.push({ code: acc.code, name: acc.name, amount });
                totalCogs += amount;
            } else {
                expenseAccounts.push({ code: acc.code, name: acc.name, amount });
                totalExpenses += amount;
            }
        }
    }

    const grossProfit = totalRevenue - totalCogs;
    const operatingIncome = grossProfit - totalExpenses;
    const netProfit = operatingIncome;

    return {
        startDate,
        endDate,
        revenue: { accounts: revenueAccounts, total: totalRevenue },
        cogs: { accounts: cogsAccounts, total: totalCogs },
        grossProfit,
        expenses: { accounts: expenseAccounts, total: totalExpenses },
        operatingIncome,
        netProfit
    };
}

/**
 * Generates Balance Sheet as of a specific date.
 */
export function generateBalanceSheet(
    accounts: AccountDefinition[],
    lines: PostedJournalLine[],
    asOfDate: string = new Date().toISOString().split('T')[0]
): BalanceSheetReport {
    const accountMap = new Map<string, AccountDefinition>();
    for (const acc of accounts) {
        accountMap.set(acc.code, acc);
    }

    const assetAccounts: { code: string; name: string; amount: bigint }[] = [];
    const liabilityAccounts: { code: string; name: string; amount: bigint }[] = [];
    const equityAccounts: { code: string; name: string; amount: bigint }[] = [];

    let totalAssets = 0n;
    let totalLiabilities = 0n;
    let totalEquity = 0n;

    let periodRevenue = 0n;
    let periodExpense = 0n;

    for (const acc of accounts) {
        const relevantLines = lines.filter(l => l.accountId === acc.code);
        let totalDebit = 0n;
        let totalCredit = 0n;
        for (const l of relevantLines) {
            totalDebit += l.debit;
            totalCredit += l.credit;
        }

        if (totalDebit === 0n && totalCredit === 0n) continue;

        if (acc.type === 'ASSET') {
            const balance = totalDebit - totalCredit;
            assetAccounts.push({ code: acc.code, name: acc.name, amount: balance });
            totalAssets += balance;
        } else if (acc.type === 'LIABILITY') {
            const balance = totalCredit - totalDebit;
            liabilityAccounts.push({ code: acc.code, name: acc.name, amount: balance });
            totalLiabilities += balance;
        } else if (acc.type === 'EQUITY') {
            const balance = totalCredit - totalDebit;
            equityAccounts.push({ code: acc.code, name: acc.name, amount: balance });
            totalEquity += balance;
        } else if (acc.type === 'REVENUE') {
            periodRevenue += (totalCredit - totalDebit);
        } else if (acc.type === 'EXPENSE') {
            periodExpense += (totalDebit - totalCredit);
        }
    }

    const currentPeriodEarnings = periodRevenue - periodExpense;
    const totalEquityWithEarnings = totalEquity + currentPeriodEarnings;
    const totalLiabilitiesAndEquity = totalLiabilities + totalEquityWithEarnings;
    const isBalanced = totalAssets === totalLiabilitiesAndEquity;

    return {
        asOfDate,
        assets: { accounts: assetAccounts, total: totalAssets },
        liabilities: { accounts: liabilityAccounts, total: totalLiabilities },
        equity: {
            accounts: equityAccounts,
            total: totalEquity,
            currentPeriodEarnings,
            totalWithEarnings: totalEquityWithEarnings
        },
        totalLiabilitiesAndEquity,
        isBalanced,
        discrepancy: totalAssets - totalLiabilitiesAndEquity
    };
}
