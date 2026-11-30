import { createHash } from 'crypto';
import { currencyDecimals, parseDecimalToMinor, minorToDecimalString } from '../accounting/money';
import { customerOpeningBalanceEntry, type PostingRequest } from './posting-rules';

/**
 * Read-only reconciliation of legacy Khata data (P0-06) and the cutover plan
 * derived from it (ADR-001). Pure: takes plain records (from a Firestore
 * export or a read-only query), returns a report. Never writes anything and
 * never "corrects" a number — differences are reported for a human.
 */

export interface LegacyCustomer {
    id: string;
    name?: string;
    balance: unknown; // float in Firestore; anything may be there
}

export interface LegacyTransaction {
    id: string;
    customerId: string;
    type: unknown;
    amount: unknown;
}

export type AnomalyKind =
    | 'BALANCE_MISMATCH'          // stored balance ≠ Σ credits − Σ payments
    | 'BALANCE_NOT_A_NUMBER'
    | 'BALANCE_EXCESS_PRECISION'  // e.g. 100.30000000000001: float drift residue
    | 'TX_UNKNOWN_TYPE'
    | 'TX_INVALID_AMOUNT'
    | 'TX_NEGATIVE_OR_ZERO'
    | 'TX_EXCESS_PRECISION'
    | 'TX_ORPHAN';                // transaction for a customer that doesn't exist

export interface Anomaly {
    kind: AnomalyKind;
    customerId: string;
    transactionId?: string;
    detail: string;
}

export interface CustomerReconciliation {
    customerId: string;
    name?: string;
    /** Stored balance rounded half-even to the currency's minor unit. */
    recordedMinor: bigint | null;
    /** Σ CREDIT − Σ PAYMENT over valid transactions. */
    computedMinor: bigint;
    differenceMinor: bigint | null; // recorded − computed
    transactionCount: number;
    ok: boolean;
}

export interface ReconciliationReport {
    businessId: string;
    currency: string;
    customers: CustomerReconciliation[];
    anomalies: Anomaly[];
    totals: { recordedMinor: bigint; computedMinor: bigint; customersWithMismatch: number };
    /** sha256 over the canonical per-customer rows; recorded on the cutover. */
    checksum: string;
}

/** Converts a stored JS number to minor units, reporting float residue. */
function storedToMinor(value: unknown, decimals: number): { minor: bigint | null; residue: boolean } {
    if (typeof value === 'string' && value.trim() !== '') value = Number(value);
    if (typeof value !== 'number' || !Number.isFinite(value)) return { minor: null, residue: false };
    try {
        const strict = parseDecimalToMinor(value, decimals, 'reject');
        return { minor: strict, residue: false };
    } catch {
        try {
            return { minor: parseDecimalToMinor(value, decimals, 'half-even'), residue: true };
        } catch {
            return { minor: null, residue: false };
        }
    }
}

export function reconcileBusiness(args: {
    businessId: string;
    currency: string;
    customers: LegacyCustomer[];
    transactions: LegacyTransaction[];
}): ReconciliationReport {
    const currency = args.currency.toUpperCase();
    const decimals = currencyDecimals(currency);
    const anomalies: Anomaly[] = [];
    const known = new Set(args.customers.map(c => c.id));
    const sums = new Map<string, { minor: bigint; count: number }>();

    for (const tx of args.transactions) {
        if (!known.has(tx.customerId)) {
            anomalies.push({ kind: 'TX_ORPHAN', customerId: tx.customerId, transactionId: tx.id, detail: 'customer not found' });
            continue;
        }
        const type = String(tx.type ?? '').toUpperCase();
        if (type !== 'CREDIT' && type !== 'PAYMENT') {
            anomalies.push({ kind: 'TX_UNKNOWN_TYPE', customerId: tx.customerId, transactionId: tx.id, detail: `type=${JSON.stringify(tx.type)}` });
            continue;
        }
        const { minor, residue } = storedToMinor(tx.amount, decimals);
        if (minor === null) {
            anomalies.push({ kind: 'TX_INVALID_AMOUNT', customerId: tx.customerId, transactionId: tx.id, detail: `amount=${JSON.stringify(tx.amount)}` });
            continue;
        }
        if (residue) {
            anomalies.push({ kind: 'TX_EXCESS_PRECISION', customerId: tx.customerId, transactionId: tx.id, detail: `amount=${tx.amount} rounded to ${minorToDecimalString(minor, decimals)}` });
        }
        if (minor <= 0n) {
            // Legacy accepted negative amounts; they still moved the stored balance, so they count.
            anomalies.push({ kind: 'TX_NEGATIVE_OR_ZERO', customerId: tx.customerId, transactionId: tx.id, detail: `amount=${tx.amount}` });
        }
        const s = sums.get(tx.customerId) ?? { minor: 0n, count: 0 };
        s.minor += type === 'CREDIT' ? minor : -minor;
        s.count += 1;
        sums.set(tx.customerId, s);
    }

    const customers: CustomerReconciliation[] = [...args.customers]
        .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
        .map(c => {
            const { minor: recorded, residue } = storedToMinor(c.balance ?? 0, decimals);
            if (recorded === null) {
                anomalies.push({ kind: 'BALANCE_NOT_A_NUMBER', customerId: c.id, detail: `balance=${JSON.stringify(c.balance)}` });
            } else if (residue) {
                anomalies.push({ kind: 'BALANCE_EXCESS_PRECISION', customerId: c.id, detail: `balance=${c.balance}` });
            }
            const s = sums.get(c.id) ?? { minor: 0n, count: 0 };
            const diff = recorded === null ? null : recorded - s.minor;
            if (diff !== null && diff !== 0n) {
                anomalies.push({
                    kind: 'BALANCE_MISMATCH', customerId: c.id,
                    detail: `recorded ${minorToDecimalString(recorded!, decimals)} vs transactions ${minorToDecimalString(s.minor, decimals)} (diff ${minorToDecimalString(diff, decimals)})`,
                });
            }
            return {
                customerId: c.id,
                name: c.name,
                recordedMinor: recorded,
                computedMinor: s.minor,
                differenceMinor: diff,
                transactionCount: s.count,
                ok: diff === 0n,
            };
        });

    const checksum = createHash('sha256')
        .update(JSON.stringify([args.businessId, currency, customers.map(c => [c.customerId, String(c.recordedMinor), String(c.computedMinor), c.transactionCount])]))
        .digest('hex');

    return {
        businessId: args.businessId,
        currency,
        customers,
        anomalies,
        totals: {
            recordedMinor: customers.reduce((s, c) => s + (c.recordedMinor ?? 0n), 0n),
            computedMinor: customers.reduce((s, c) => s + c.computedMinor, 0n),
            customersWithMismatch: customers.filter(c => !c.ok).length,
        },
        checksum,
    };
}

export class CutoverBlockedError extends Error {
    constructor(message: string, readonly blockers: Anomaly[]) {
        super(message);
        this.name = 'CutoverBlockedError';
    }
}

export interface CutoverPlan {
    businessId: string;
    currency: string;
    cutoverDate: string;
    entries: PostingRequest[];
    totalReceivableMinor: bigint;
    customersMigrated: number;
    reportChecksum: string;
}

/**
 * Opening entries from the RECORDED balance — the number the vendor and the
 * customer have been seeing. Refuses while any balance is unreadable, and
 * while any mismatch exists unless the owner has reviewed the report and
 * explicitly accepted the recorded balances.
 */
export function planCutover(report: ReconciliationReport, opts: { cutoverDate: string; acceptRecordedBalances?: boolean }): CutoverPlan {
    const unreadable = report.anomalies.filter(a => a.kind === 'BALANCE_NOT_A_NUMBER');
    if (unreadable.length) {
        throw new CutoverBlockedError(`${unreadable.length} customer balance(s) are not numbers`, unreadable);
    }
    const mismatches = report.anomalies.filter(a => a.kind === 'BALANCE_MISMATCH');
    if (mismatches.length && !opts.acceptRecordedBalances) {
        throw new CutoverBlockedError(
            `${mismatches.length} customer(s) have a stored balance that differs from their transactions; review the report and re-run with acceptRecordedBalances`,
            mismatches
        );
    }
    const entries: PostingRequest[] = [];
    for (const c of report.customers) {
        const e = customerOpeningBalanceEntry({
            businessId: report.businessId,
            customerId: c.customerId,
            balanceMinor: c.recordedMinor!,
            currency: report.currency,
            cutoverDate: opts.cutoverDate,
        });
        if (e) entries.push(e);
    }
    return {
        businessId: report.businessId,
        currency: report.currency,
        cutoverDate: opts.cutoverDate,
        entries,
        totalReceivableMinor: report.totals.recordedMinor,
        customersMigrated: report.customers.length,
        reportChecksum: report.checksum,
    };
}

/** Report → CSV for the vendor/accountant to review. Amounts as exact decimals. */
export function reconciliationCsv(report: ReconciliationReport): string {
    const d = currencyDecimals(report.currency);
    const fmt = (v: bigint | null) => (v === null ? '' : minorToDecimalString(v, d));
    const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
    const rows = [['customer_id', 'name', 'recorded_balance', 'sum_of_transactions', 'difference', 'transactions', 'ok']];
    for (const c of report.customers) {
        // Neutralise spreadsheet formula injection in free text (=, +, -, @, tab, CR).
        const name = (c.name ?? '').replace(/^([=+\-@\t\r])/, "'$1");
        rows.push([c.customerId, name, fmt(c.recordedMinor), fmt(c.computedMinor), fmt(c.differenceMinor), String(c.transactionCount), c.ok ? 'yes' : 'NO']);
    }
    return rows.map(r => r.map(x => esc(String(x))).join(',')).join('\n') + '\n';
}
