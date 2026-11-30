import { Money } from './money';
import { AccountType, getAccountNormalBalance } from './chart-of-accounts';

export interface JournalLineInput {
    id?: string;
    accountId: string;
    accountCode?: string;
    accountName?: string;
    accountType?: AccountType;
    description?: string;
    debit: bigint | number;
    credit: bigint | number;
    currency?: string;
    customerId?: string;
    supplierId?: string;
    branchId?: string;
}

export interface JournalEntryInput {
    id?: string;
    businessId: string;
    entryNumber?: string;
    entryDate: Date | string;
    description: string;
    sourceType?: 'MANUAL' | 'INVOICE' | 'PAYMENT' | 'BILL' | 'EXPENSE' | 'REVERSAL' | 'MIGRATION';
    sourceId?: string;
    lines: JournalLineInput[];
}

export interface PostedJournalLine {
    id: string;
    journalEntryId: string;
    accountId: string;
    description: string;
    debit: bigint;
    credit: bigint;
    currency: string;
    customerId?: string;
    supplierId?: string;
    branchId?: string;
}

export interface PostedJournalEntry {
    id: string;
    businessId: string;
    entryNumber: string;
    entryDate: string; // ISO date YYYY-MM-DD
    description: string;
    sourceType: string;
    sourceId?: string;
    status: 'POSTED' | 'REVERSED';
    isReversal: boolean;
    reversalOfEntryId?: string;
    totalAmount: bigint;
    lines: PostedJournalLine[];
    postedAt: string;
}

export class UnbalancedJournalError extends Error {
    constructor(totalDebit: bigint, totalCredit: bigint, currency: string = 'USD') {
        const diff = totalDebit - totalCredit;
        super(
            `Unbalanced Journal Entry: Total Debits (${totalDebit.toString()}) do not equal Total Credits (${totalCredit.toString()}). Imbalance: ${diff.toString()}`
        );
        this.name = 'UnbalancedJournalError';
    }
}

export class InvalidJournalError extends Error {
    constructor(message: string) {
        super(message);
        this.name = 'InvalidJournalError';
    }
}

/**
 * Converts a minor-unit amount to bigint. Accepts bigint, safe-integer
 * numbers and integer strings (Firestore/JSON round-trips). Anything else —
 * fractions, NaN, unsafe integers, junk strings — is rejected.
 */
export function toMinorUnits(value: unknown, label: string): bigint {
    if (typeof value === 'bigint') return value;
    if (typeof value === 'number') {
        if (!Number.isSafeInteger(value)) {
            throw new InvalidJournalError(`${label} must be an integer amount in minor units, got ${value}.`);
        }
        return BigInt(value);
    }
    if (typeof value === 'string' && /^[+-]?\d+$/.test(value.trim())) {
        return BigInt(value.trim());
    }
    throw new InvalidJournalError(`${label} must be an integer amount in minor units.`);
}

/**
 * Validates a journal entry candidate and verifies the fundamental accounting balance invariant.
 */
export function validateJournalEntry(entry: JournalEntryInput, defaultCurrency: string = 'USD'): {
    totalDebit: bigint;
    totalCredit: bigint;
    validatedLines: PostedJournalLine[];
} {
    if (!entry.lines || entry.lines.length < 2) {
        throw new InvalidJournalError('A valid journal entry must contain at least two journal lines.');
    }

    let totalDebit = 0n;
    let totalCredit = 0n;
    let entryCurrency: string | null = null;
    const validatedLines: PostedJournalLine[] = [];
    const entryId = entry.id || `je_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;

    for (let i = 0; i < entry.lines.length; i++) {
        const line = entry.lines[i];
        if (!line.accountId) {
            throw new InvalidJournalError(`Line ${i + 1} is missing a valid account ID.`);
        }

        // Previously negatives were silently clamped to 0 and fractions rounded,
        // which hid bad input. Amounts are minor units and must be exact.
        const debit = toMinorUnits(line.debit ?? 0, `Line ${i + 1} debit`);
        const credit = toMinorUnits(line.credit ?? 0, `Line ${i + 1} credit`);

        const lineCurrency = (line.currency || defaultCurrency).toUpperCase();
        if (entryCurrency === null) {
            entryCurrency = lineCurrency;
        } else if (lineCurrency !== entryCurrency) {
            // Summing minor units of different currencies is meaningless; a
            // multi-currency entry needs FX conversion to a base currency first.
            throw new InvalidJournalError(
                `Line ${i + 1} is in ${lineCurrency} but the entry is in ${entryCurrency}. All lines of a journal entry must share one currency.`
            );
        }

        if (debit < 0n || credit < 0n) {
            throw new InvalidJournalError(`Line ${i + 1} contains negative amounts which are prohibited in double-entry bookkeeping.`);
        }

        if (debit === 0n && credit === 0n) {
            throw new InvalidJournalError(`Line ${i + 1} has both zero debit and zero credit.`);
        }

        if (debit > 0n && credit > 0n) {
            throw new InvalidJournalError(`Line ${i + 1} cannot have both non-zero debit and non-zero credit simultaneously.`);
        }

        totalDebit += debit;
        totalCredit += credit;

        validatedLines.push({
            id: line.id || `jl_${entryId}_${i}`,
            journalEntryId: entryId,
            accountId: line.accountId,
            description: line.description || entry.description,
            debit,
            credit,
            currency: lineCurrency,
            customerId: line.customerId,
            supplierId: line.supplierId,
            branchId: line.branchId
        });
    }

    if (totalDebit === 0n) {
        throw new InvalidJournalError('A journal entry must move a non-zero amount.');
    }

    // Mathematical balance invariant check
    if (totalDebit !== totalCredit) {
        throw new UnbalancedJournalError(totalDebit, totalCredit, defaultCurrency);
    }

    return { totalDebit, totalCredit, validatedLines };
}

/**
 * Creates an authorized reversal of an existing posted journal entry.
 */
export function createReversalJournal(
    originalEntry: PostedJournalEntry,
    reversalReason: string,
    reversalDate: Date = new Date()
): PostedJournalEntry {
    if (originalEntry.status === 'REVERSED') {
        throw new InvalidJournalError(`Journal entry ${originalEntry.entryNumber} has already been reversed.`);
    }

    const reversalId = `rev_${originalEntry.id}_${Date.now()}`;
    const entryDateStr = reversalDate.toISOString().split('T')[0];

    // Invert debits and credits
    const reversalLines: PostedJournalLine[] = originalEntry.lines.map((line, idx) => ({
        id: `jl_${reversalId}_${idx}`,
        journalEntryId: reversalId,
        accountId: line.accountId,
        description: `Reversal of [${originalEntry.entryNumber}]: ${reversalReason}`,
        debit: line.credit, // Debit becomes Credit
        credit: line.debit, // Credit becomes Debit
        currency: line.currency,
        customerId: line.customerId,
        supplierId: line.supplierId,
        branchId: line.branchId
    }));

    return {
        id: reversalId,
        businessId: originalEntry.businessId,
        entryNumber: `REV-${originalEntry.entryNumber}`,
        entryDate: entryDateStr,
        description: `Reversal of ${originalEntry.entryNumber} - ${reversalReason}`,
        sourceType: 'REVERSAL',
        sourceId: originalEntry.id,
        status: 'POSTED',
        isReversal: true,
        reversalOfEntryId: originalEntry.id,
        totalAmount: originalEntry.totalAmount,
        lines: reversalLines,
        postedAt: new Date().toISOString()
    };
}

/**
 * Calculates current account balance from raw journal lines based on normal balance rule.
 */
export function calculateAccountBalance(
    lines: { debit: bigint; credit: bigint }[],
    accountType: AccountType
): bigint {
    let totalDebit = 0n;
    let totalCredit = 0n;

    for (const line of lines) {
        totalDebit += line.debit;
        totalCredit += line.credit;
    }

    const normal = getAccountNormalBalance(accountType);
    return normal === 'DEBIT' ? (totalDebit - totalCredit) : (totalCredit - totalDebit);
}
