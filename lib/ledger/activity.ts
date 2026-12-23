import { Money, InvalidAmountError } from '../accounting/money';
import { legacyMoney } from './balances';

export type ActivityEntry = {
    type?: string; amount?: number | string | null; amountMinor?: string;
    reversedBy?: unknown; reversalOf?: unknown;
};

export const isUndonePair = (tx: ActivityEntry) => !!tx.reversedBy || !!tx.reversalOf;
export const isCredit = (tx: ActivityEntry) => tx.type === 'CREDIT';
export const isPayment = (tx: ActivityEntry) => tx.type === 'PAYMENT' || tx.type === 'DEBIT';

/** Restated activity excludes both halves of a correction, including across periods. */
export function activityMinor(entries: Iterable<ActivityEntry>, currency: string, strict = true) {
    let credit = 0n, payment = 0n, count = 0;
    for (const tx of entries) {
        if (isUndonePair(tx)) continue;
        if (!isCredit(tx) && !isPayment(tx)) {
            if (strict) throw new InvalidAmountError('Unknown ledger activity');
            continue;
        }
        count++;
        try {
            if (tx.amountMinor == null && tx.amount == null) throw new InvalidAmountError('Missing amount');
            const amount = tx.amountMinor == null
                ? legacyMoney(tx.amount, currency)
                : new Money(tx.amountMinor, currency);
            if (amount.amount <= 0n || (tx.amount != null && tx.amountMinor != null &&
                legacyMoney(tx.amount, currency).amount !== amount.amount)) {
                throw new InvalidAmountError('Inconsistent ledger amount');
            }
            if (isCredit(tx)) credit += amount.amount;
            else payment += amount.amount;
        } catch (error) {
            if (strict || !(error instanceof InvalidAmountError)) throw error;
        }
    }
    return { credit, payment, count };
}

export function activityTotals(entries: Iterable<ActivityEntry>, currency = 'INR', strict = false) {
    const { credit, payment, count } = activityMinor(entries, currency, strict);
    return { credit: new Money(credit, currency).toMajor(), payment: new Money(payment, currency).toMajor(), count };
}
