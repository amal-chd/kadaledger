import type { Query, DocumentData } from 'firebase-admin/firestore';
import { Money } from '../accounting/money';
import { activityMinor, type ActivityEntry } from './activity';

/** Legacy stores contain timestamps, epoch milliseconds and ISO strings with offsets. */
export function entryDate(value: unknown): Date {
    if (value instanceof Date) return value;
    if (typeof value === 'object' && value && 'toDate' in value && typeof value.toDate === 'function') return value.toDate();
    return new Date(typeof value === 'string' || typeof value === 'number' ? value : NaN);
}

export async function periodEntries(query: Query, from: Date, to: Date) {
    const day = 86400000;
    const between = (lo: Date | number | string, hi: Date | number | string) =>
        query.where('date', '>=', lo).where('date', '<', hi).get();
    // Exclusive upper bound also includes native sub-millisecond timestamps.
    const next = new Date(to.getTime() + 1);
    const snapshots = await Promise.all([
        between(from, next),
        between(from.getTime(), next.getTime()),
        between(new Date(+from - day).toISOString().slice(0, 10),
            new Date(+next + day).toISOString().slice(0, 10) + '\uf8ff'),
    ]);
    const rows: DocumentData[] = [];
    for (const snap of snapshots) {
        for (const doc of snap.docs) {
            const row = doc.data();
            const date = entryDate(row.date);
            if (date >= from && date < next) rows.push({ ...row, id: doc.id, date });
        }
    }
    return rows.sort((a, b) => +b.date - +a.date || a.id.localeCompare(b.id));
}

export function summarizeActivity(entries: ActivityEntry[], currency: string) {
    const { credit, payment, count } = activityMinor(entries, currency);
    const major = (minor: bigint) => new Money(minor, currency).toMajor();
    return {
        totalCredit: major(credit), totalPayment: major(payment), netBalance: major(credit - payment),
        totalCreditMinor: String(credit), totalPaymentMinor: String(payment), netMinor: String(credit - payment),
        count, rowCount: entries.length,
    };
}
