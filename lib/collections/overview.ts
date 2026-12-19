import { InvalidAmountError, Money } from '@/lib/accounting/money';

const dayMs = 86_400_000;
export const followUpNoteLimit = 300;
const agingLabels = ['Due today or later', '1–30 days overdue', '31–60 days overdue', '61+ days overdue', 'No due date'];

export function validCollectionDate(value: unknown): value is string {
    if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
    const date = new Date(`${value}T00:00:00Z`);
    return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export type FollowUp = { nextDate: string | null; note: string; revision: string };

export type CollectionCustomer = {
    id: string;
    name: string;
    balanceMinor: string;
    dueDate: string | null;
    daysOverdue: number;
    followUp: FollowUp | null;
};

type Total = { amountMinor: string; count: number };
export type CollectionsOverview = {
    currency: string;
    today: string;
    isPro: boolean;
    outstanding: Total;
    overdue: Total;
    followUpsDue: number;
    aging: (Total & { label: string })[] | null;
    customers: CollectionCustomer[];
};

export function readFollowUp(data: unknown): FollowUp | null {
    if (!data || typeof data !== 'object') return null;
    const { nextDate, note, revision } = data as Partial<FollowUp>;
    if (typeof revision !== 'string') return null;
    return {
        nextDate: validCollectionDate(nextDate) ? nextDate : null,
        note: typeof note === 'string' ? note.slice(0, followUpNoteLimit) : '',
        revision,
    };
}

export function customerBalanceMinor(balance: unknown, currency: string): bigint {
    if (typeof balance !== 'number' && typeof balance !== 'string') return 0n;
    try {
        return Money.fromMajor(balance, currency).amount;
    } catch (error) {
        if (error instanceof InvalidAmountError) return 0n;
        throw error;
    }
}

type CustomerRecord = { id: string; name?: unknown; balance?: unknown; currentBalance?: unknown; dueDate?: unknown; collectionFollowUp?: unknown };

export function collectionsOverview(records: CustomerRecord[], currency: string, today: string, isPro: boolean): CollectionsOverview {
    const customers = [];
    let outstanding = 0n;
    let overdue = 0n;
    let overdueCount = 0;
    let followUpsDue = 0;
    const aging = agingLabels.map(label => ({ label, minor: 0n, count: 0 }));
    const todayTime = Date.parse(today);

    for (const record of records) {
        const minor = customerBalanceMinor(record.balance ?? record.currentBalance, currency);
        if (minor <= 0n) continue;
        const dueDate = validCollectionDate(record.dueDate) ? record.dueDate : null;
        const daysOverdue = dueDate ? Math.max(0, (todayTime - Date.parse(dueDate)) / dayMs) : 0;
        const followUp = readFollowUp(record.collectionFollowUp);
        const needsFollowUp = Boolean(followUp?.nextDate && followUp.nextDate <= today);

        outstanding += minor;
        if (daysOverdue > 0) {
            overdue += minor;
            overdueCount++;
        }
        if (isPro && needsFollowUp) followUpsDue++;
        if (isPro) {
            const bucket = aging[!dueDate ? 4 : !daysOverdue ? 0 : daysOverdue <= 30 ? 1 : daysOverdue <= 60 ? 2 : 3];
            bucket.minor += minor;
            bucket.count++;
        }
        const row: CollectionCustomer = {
            id: record.id, name: typeof record.name === 'string' && record.name.trim() ? record.name : 'Customer',
            balanceMinor: minor.toString(), dueDate, daysOverdue, followUp,
        };
        customers.push({ row, minor, needsFollowUp });
    }

    customers.sort((a, b) => {
        if (isPro && a.needsFollowUp !== b.needsFollowUp) return a.needsFollowUp ? -1 : 1;
        if (a.row.daysOverdue !== b.row.daysOverdue) return b.row.daysOverdue - a.row.daysOverdue;
        if (a.minor !== b.minor) return a.minor > b.minor ? -1 : 1;
        return a.row.id.localeCompare(b.row.id);
    });

    return {
        currency, today, isPro,
        outstanding: { amountMinor: outstanding.toString(), count: customers.length },
        overdue: { amountMinor: overdue.toString(), count: overdueCount },
        followUpsDue,
        aging: isPro ? aging.map(({ label, minor, count }) => ({ label, amountMinor: minor.toString(), count })) : null,
        customers: customers.map(({ row }) => row),
    };
}
