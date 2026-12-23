import { Money, InvalidAmountError } from '../accounting/money';

export function validPositiveAmount(text: string, currency: string): boolean {
    try {
        return Money.parse(text.trim(), currency).isPositive();
    } catch {
        return false;
    }
}

type Party = {
    balance?: unknown; currentBalance?: unknown; balanceMinor?: unknown;
    currentPayable?: unknown; currentPayableMinor?: unknown;
};

/** Accept rounding residue from historic Firestore increments, never guess a corrupt balance. */
export function legacyMoney(value: unknown, currency: string): Money {
    if (value == null) return Money.zero(currency);
    if (typeof value !== 'number' && typeof value !== 'string') throw new InvalidAmountError('Invalid stored balance');
    if (typeof value === 'number' && Math.abs(value) < 1e-7) return Money.zero(currency);
    return Money.fromMajor(value, currency);
}

/** Convert once, after adding integer minor units in the same currency. */
export function sumMoney(values: Iterable<unknown>, currency: string, positiveOnly = false): number {
    let total = 0n;
    for (const value of values) {
        const { amount } = legacyMoney(value, currency);
        if (!positiveOnly || amount > 0n) total += amount;
    }
    return new Money(total, currency).toMajor();
}

export function partyMoney(data: Party, currency: string, supplier = false): Money {
    const minor = supplier ? data.currentPayableMinor : data.balanceMinor;
    const legacy = supplier ? data.currentPayable : data.balance ?? data.currentBalance;
    if (minor == null) return legacyMoney(legacy, currency);
    if (typeof minor !== 'string') throw new InvalidAmountError('Invalid minor balance');
    const amount = new Money(minor, currency);
    if (legacy != null && legacyMoney(legacy, currency).amount !== amount.amount) {
        throw new InvalidAmountError('Balance needs reconciliation');
    }
    return amount;
}

/** Caller holds the party read lock. Number fields are only for pre-existing readers. */
export function moveBalance(data: Party, currency: string, delta: bigint, supplier = false) {
    const next = partyMoney(data, currency, supplier).add(new Money(delta, currency));
    const major = next.toMajor();
    if (Money.parse(major, currency).amount !== next.amount) {
        throw new InvalidAmountError('Balance exceeds the supported display range');
    }
    return supplier
        ? { currentPayable: major, currentPayableMinor: next.amount.toString() }
        : { balance: major, balanceMinor: next.amount.toString() };
}

export function sameEntry(prior: Record<string, unknown>, input: {
    type: string; amountMinor: bigint; description: string | null; date: Date;
}, currency: string, explicitDate: unknown) {
    if (prior.source || prior.reversalOf || prior.billId || prior.type !== input.type) return false;
    const minor = prior.amountMinor ?? legacyMoney(prior.amount, currency).amount.toString();
    if (minor !== input.amountMinor.toString()) return false;
    // Older clients omit optional notes on a retry. A supplied note must still agree.
    if (input.description !== null && (prior.description ?? null) !== input.description) return false;
    if (!explicitDate) return true;
    const date = prior.date as { toMillis?: () => number };
    return (date?.toMillis?.() ?? new Date(String(date)).getTime()) === input.date.getTime();
}
