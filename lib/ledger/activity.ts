/**
 * Activity totals ("credit given", "payments received") for khata entries.
 *
 * An undone entry and the reversal that undid it cancel out, so neither is
 * activity: counting both would show the same mistake as credit *and* payment.
 * Sums run in paise so floating-point drift never reaches a total.
 */
export type ActivityEntry = { type?: string; amount?: number | string | null; reversedBy?: unknown; reversalOf?: unknown };

export const isUndonePair = (tx: ActivityEntry) => !!tx.reversedBy || !!tx.reversalOf;
export const isCredit = (tx: ActivityEntry) => tx.type === 'CREDIT';
export const isPayment = (tx: ActivityEntry) => tx.type === 'PAYMENT' || tx.type === 'DEBIT';

const cents = (x: unknown) => Math.round(Number(x ?? 0) * 100) || 0;

export function activityTotals(entries: Iterable<ActivityEntry>) {
    let credit = 0;
    let payment = 0;
    let count = 0;
    for (const tx of entries) {
        if (isUndonePair(tx)) continue;
        if (isCredit(tx)) credit += cents(tx.amount);
        else if (isPayment(tx)) payment += cents(tx.amount);
        else continue;
        count++;
    }
    return { credit: credit / 100, payment: payment / 100, count };
}
