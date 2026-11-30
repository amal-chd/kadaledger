import { Money } from './money';
import { SYSTEM_ACCOUNT_CODES } from './chart-of-accounts';
import { PostedJournalLine } from './journal-engine';

export interface BankAccount {
    id: string;
    businessId: string;
    accountName: string;
    bankName: string;
    accountNumberLast4: string;
    glAccountCode: string; // e.g. "1050"
    currency: string;
    statementBalance: bigint; // minor units
    ledgerBalance: bigint;    // minor units
    unreviewedCount: number;
    lastReconciledAt?: string;
}

export interface BankStatementLine {
    id: string;
    bankAccountId: string;
    date: string; // YYYY-MM-DD
    amount: bigint; // positive = deposit, negative = withdrawal
    payeeOrDescription: string;
    referenceNumber?: string;
    status: 'UNMATCHED' | 'MATCHED' | 'RECONCILED';
    matchedJournalLineId?: string;
}

export interface ReconciliationMatchSuggestion {
    bankLine: BankStatementLine;
    suggestedJournalLine?: PostedJournalLine;
    confidenceScore: number; // 0 - 100
    matchReason: string;
}

/**
 * Evaluates bank feed lines against posted general ledger cash/bank lines
 * to generate automated reconciliation suggestions and compute the "To Review" queue.
 */
export function matchBankTransactions(
    bankLines: BankStatementLine[],
    glLines: PostedJournalLine[]
): {
    suggestions: ReconciliationMatchSuggestion[];
    totalToReview: number;
    difference: bigint;
} {
    const suggestions: ReconciliationMatchSuggestion[] = [];
    const usedGlLineIds = new Set<string>();

    for (const bLine of bankLines) {
        if (bLine.status === 'RECONCILED') continue;

        let bestMatch: PostedJournalLine | undefined;
        let highestScore = 0;
        let matchReason = 'No candidate match';

        for (const gLine of glLines) {
            if (usedGlLineIds.has(gLine.id)) continue;

            // Bank deposit corresponds to GL debit (cash increase); Bank withdrawal corresponds to GL credit
            const expectedGlAmount = bLine.amount > 0n ? gLine.debit : gLine.credit;
            const bankAbsAmount = bLine.amount > 0n ? bLine.amount : -bLine.amount;

            if (expectedGlAmount === bankAbsAmount) {
                let score = 60; // Exact amount match
                let reason = 'Exact amount match';

                // Description keyword matching
                const bDesc = (bLine.payeeOrDescription || '').toLowerCase();
                const gDesc = (gLine.description || '').toLowerCase();
                if (bDesc && gDesc && (bDesc.includes(gDesc) || gDesc.includes(bDesc))) {
                    score += 30;
                    reason += ' + description match';
                }

                if (score > highestScore) {
                    highestScore = score;
                    bestMatch = gLine;
                    matchReason = reason;
                }
            }
        }

        if (bestMatch && highestScore >= 60) {
            usedGlLineIds.add(bestMatch.id);
        }

        suggestions.push({
            bankLine: bLine,
            suggestedJournalLine: bestMatch,
            confidenceScore: highestScore,
            matchReason
        });
    }

    const unreviewed = suggestions.filter(s => s.bankLine.status !== 'RECONCILED');

    return {
        suggestions,
        totalToReview: unreviewed.length,
        difference: 0n // Computed when statement balance is compared to ledger balance
    };
}
