import {
    BACKUP_FORMAT, BACKUP_VERSION, BackupV2, csvCell, customersCsv, decodeValue, encodeValue,
    legacyCsvToImport, parseCsv, sanitizeVendor, transactionsCsv,
} from '@/lib/backup/format';
import { LiveState, planRestoreLegacy, planRestoreV2, RestorePlan } from '@/lib/backup/restore-plan';

const D = (s: string) => new Date(s);

function live(partial: Partial<LiveState> = {}): LiveState {
    return { customers: new Map(), customerTx: new Map(), vendorTxIds: new Set(), topLevel: new Map(), ...partial };
}

const tx = (id: string, customerId: string, type: string, amount: number, date: string, description = '') =>
    ({ id, data: { id, customerId, type, amount, date: D(date), description } });

function backup(collections: BackupV2['collections']): BackupV2 {
    return { format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: '', vendor: { id: 'v', data: {} }, collections, counts: {} };
}

const paths = (p: RestorePlan) => p.groups.flatMap((g) => g.writes.map((w) => w.path));
const balanceOf = (p: RestorePlan, cid: string) => p.groups.reduce((s, g) => s + (g.balance?.customerId === cid ? g.balance.delta : 0), 0);

describe('codec', () => {
    test('dates round-trip through JSON', () => {
        const v = { a: new Date('2024-01-02T03:04:05.000Z'), list: [new Date(0)], n: 5, s: 'x', nil: null };
        const back = decodeValue(JSON.parse(JSON.stringify(encodeValue(v)))) as any;
        expect(back.a).toEqual(v.a);
        expect(back.list[0]).toEqual(new Date(0));
        expect(back).toMatchObject({ n: 5, s: 'x', nil: null });
    });
    test('vendor credentials are never exported', () => {
        expect(sanitizeVendor({ businessName: 'Shop', password: 'hash', resetOtp: '1', fcmToken: 't', phoneNumber: '9' }))
            .toEqual({ businessName: 'Shop', phoneNumber: '9' });
    });
});

describe('CSV', () => {
    test('quotes, commas, newlines and unicode survive a round trip', () => {
        const rows = parseCsv('﻿a,b\r\n"x, ""y""","multi\nline"\r\nരാമു,₹\r\n');
        expect(rows).toEqual([['a', 'b'], ['x, "y"', 'multi\nline'], ['രാമു', '₹']]);
    });
    test('formula injection is neutralised but negative numbers are kept', () => {
        expect(csvCell('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
        expect(csvCell(-250)).toBe('-250');
        expect(csvCell('-cmd')).toBe("'-cmd");
    });
    test('transactions CSV keeps every entry with its customer and is restorable', () => {
        const csv = transactionsCsv(
            [tx('t1', 'c1', 'CREDIT', 100, '2024-01-01T10:00:00Z', 'rice, 5kg'), tx('t2', 'c1', 'PAYMENT', 40, '2024-01-02T10:00:00Z')],
            new Map([['c1', { name: 'Ramu', phoneNumber: '9876543210' }]])
        );
        const parsed = legacyCsvToImport(csv);
        expect(parsed.rows).toHaveLength(2);
        expect(parsed.rows[1]).toMatchObject({ customerName: 'Ramu', type: 'CREDIT', amount: 100, description: 'rice, 5kg', transactionId: 't1', customerId: 'c1' });
    });
    test('customers CSV includes balances', () => {
        const csv = customersCsv([{ id: 'c1', data: { name: 'Ramu', phoneNumber: '1', balance: 60 } }]);
        expect(csv).toContain('c1,Ramu,1,60,You will get');
    });
});

describe('planRestoreV2 — never loses or duplicates data', () => {
    const b = backup({
        customers: [
            { id: 'c1', data: { id: 'c1', name: 'Ramu', phoneNumber: '9876543210', balance: 60 }, collections: { transactions: [tx('t1', 'c1', 'CREDIT', 100, '2024-01-01'), tx('t2', 'c1', 'PAYMENT', 40, '2024-01-02')] } },
            { id: 'c2', data: { id: 'c2', name: 'Sita', phoneNumber: '9000000000', balance: 500 }, collections: { transactions: [tx('t3', 'c2', 'CREDIT', 300, '2024-01-03')] } },
        ],
        transactions: [tx('t1', 'c1', 'CREDIT', 100, '2024-01-01'), tx('t2', 'c1', 'PAYMENT', 40, '2024-01-02'), tx('t3', 'c2', 'CREDIT', 300, '2024-01-03')],
        suppliers: [{ id: 's1', data: { name: 'Wholesaler' }, collections: { entries: [{ id: 'e1', data: { amount: 10 } }] } }],
        items: [{ id: 'i1', data: { name: 'Rice' } }],
    });

    test('into an empty account: everything comes back with the backup balances', () => {
        const p = planRestoreV2(b, live(), 'v');
        expect(p.summary).toMatchObject({ customersAdded: 2, entriesAdded: 3, otherAdded: { suppliers: 1, items: 1 } });
        expect(p.summary.balanceChange).toBe(560);
        // c2's backup balance (500) is more than its entries (300): the difference is kept on the document.
        const c2 = p.groups.find((g) => g.writes[0].path === 'customers/c2')!;
        expect((c2.writes[0].data as any).balance + balanceOf(p, 'c2')).toBe(500);
        expect(paths(p)).toEqual(expect.arrayContaining(['suppliers/s1', 'suppliers/s1/entries/e1', 'transactions/t3', 'customers/c1/transactions/t2']));
    });

    test('into the same account: nothing changes', () => {
        const p = planRestoreV2(b, live({
            customers: new Map([['c1', { name: 'Ramu', phoneNumber: '9876543210', balance: 60 }], ['c2', { phoneNumber: '9000000000', balance: 500 }]]),
            customerTx: new Map([
                ['c1', new Map([['t1', tx('t1', 'c1', 'CREDIT', 100, '2024-01-01').data], ['t2', tx('t2', 'c1', 'PAYMENT', 40, '2024-01-02').data]])],
                ['c2', new Map([['t3', tx('t3', 'c2', 'CREDIT', 300, '2024-01-03').data]])],
            ]),
            vendorTxIds: new Set(['t1', 't2', 't3']),
            topLevel: new Map([['suppliers', new Set(['s1'])], ['items', new Set(['i1'])]]),
        }), 'v');
        expect(p.groups).toHaveLength(0);
        expect(p.summary).toMatchObject({ customersAdded: 0, entriesAdded: 0, entriesAlreadyPresent: 3, balanceChange: 0 });
    });

    test('existing customer keeps its newer entries; only missing ones are added', () => {
        const p = planRestoreV2(b, live({
            customers: new Map([['c1', { phoneNumber: '9876543210', balance: 160 }], ['c2', { phoneNumber: '9000000000', balance: 500 }]]),
            customerTx: new Map([
                ['c1', new Map([['t1', tx('t1', 'c1', 'CREDIT', 100, '2024-01-01').data], ['new', tx('new', 'c1', 'CREDIT', 100, '2024-02-01').data]])],
                ['c2', new Map([['t3', tx('t3', 'c2', 'CREDIT', 300, '2024-01-03').data]])],
            ]),
            vendorTxIds: new Set(['t1', 'new', 't3']),
        }), 'v');
        expect(paths(p).filter((x) => x.startsWith('customers') || x.startsWith('transactions'))).toEqual(['customers/c1/transactions/t2', 'transactions/t2']);
        expect(balanceOf(p, 'c1')).toBe(-40);
        expect(p.groups.every((g) => g.writes.every((w) => !w.path.endsWith('/c1') && !w.path.endsWith('/c2')))).toBe(true);
    });

    test('a customer re-added by hand (new id, same phone) is merged, not duplicated', () => {
        const p = planRestoreV2(b, live({
            customers: new Map([['NEWID', { phoneNumber: '+91 98765 43210', balance: 0 }], ['c2', { phoneNumber: '9000000000' }]]),
            customerTx: new Map([['c2', new Map([['t3', tx('t3', 'c2', 'CREDIT', 300, '2024-01-03').data]])]]),
            vendorTxIds: new Set(['t3']),
        }), 'v');
        expect(p.summary.customersAdded).toBe(0);
        expect(paths(p)).toContain('customers/NEWID/transactions/t1');
        expect((p.groups.find((g) => g.writes[0].path === 'customers/NEWID/transactions/t1')!.writes[0].data as any).customerId).toBe('NEWID');
        expect(balanceOf(p, 'NEWID')).toBe(60);
    });

    test('restored documents belong to the restoring account', () => {
        const p = planRestoreV2(backup({ customers: [{ id: 'c9', data: { id: 'c9', vendorId: 'OLD', balance: 0 } }] }), live(), 'NEW');
        expect(p.groups[0].writes[0].data.vendorId).toBe('NEW');
    });
});

describe('planRestoreLegacy — old CSV backups', () => {
    const csv = [
        'Date,CustomerName,CustomerPhone,Type,Amount,Description',
        '2024-01-02T00:00:00.000Z,Ramu,9876543210,PAYMENT,40,',
        '2024-01-01T00:00:00.000Z,Ramu,9876543210,CREDIT,100,rice',
        '2024-01-01T00:00:00.000Z,Ramu,9876543210,CREDIT,100,rice', // genuinely two identical entries
        '2024-01-05T00:00:00.000Z,Newbie,,CREDIT,10,',
    ].join('\n');

    test('matches existing customers by phone and skips entries already present', () => {
        const p = planRestoreLegacy(legacyCsvToImport(csv), live({
            customers: new Map([['c1', { name: 'Ramu', phoneNumber: '9876543210', balance: 100 }]]),
            customerTx: new Map([['c1', new Map([['real', { type: 'CREDIT', amount: 100, date: D('2024-01-01T00:00:00.000Z'), description: 'rice' }]])]]),
        }), 'v', new Date());
        expect(p.summary).toMatchObject({ customersMatched: 1, customersAdded: 1, entriesAdded: 3, entriesAlreadyPresent: 1 });
        expect(balanceOf(p, 'c1')).toBe(60); // +100 (second rice) −40
    });

    test('importing the same CSV twice adds nothing the second time', () => {
        const first = planRestoreLegacy(legacyCsvToImport(csv), live(), 'v', new Date());
        // Build the live state the first import produced.
        const l = live();
        for (const g of first.groups) for (const w of g.writes) {
            const parts = w.path.split('/');
            if (parts.length === 2 && parts[0] === 'customers') l.customers.set(parts[1], w.data as any);
            if (parts.length === 4) {
                if (!l.customerTx.has(parts[1])) l.customerTx.set(parts[1], new Map());
                l.customerTx.get(parts[1])!.set(parts[3], w.data as any);
            }
            if (parts[0] === 'transactions') l.vendorTxIds.add(parts[1]);
        }
        const second = planRestoreLegacy(legacyCsvToImport(csv), l, 'v', new Date());
        expect(second.groups).toHaveLength(0);
        expect(second.summary.entriesAlreadyPresent).toBe(4);
    });

    test('rejects files that are not Kada Ledger backups', () => {
        expect(() => legacyCsvToImport('name,amount\nx,1')).toThrow(/not a Kada Ledger CSV/);
        expect(() => legacyCsvToImport('Date,CustomerName,CustomerPhone,Type,Amount\nnope,x,1,CREDIT,1')).toThrow(/invalid date/);
    });
});

describe('Restore currency and correction guards', () => {
    test('a KWD opening balance survives a partial restore down to the last fils', () => {
        const record = tx('a', 'c', 'CREDIT', 0.007, '2026-01-01');
        const source = backup({ customers: [{ id: 'c', data: { balance: 0.01, balanceMinor: '10' }, collections: { transactions: [record] } }] });
        const plan = planRestoreV2(source, live(), 'v', 'KWD');
        expect(plan.groups[0].writes[0].data.balanceMinor).toBe('3');
        expect(plan.summary.balanceChange).toBe(0.01);
        expect(balanceOf(plan, 'c')).toBe(0.007);
    });

    test('an inconsistent entry cannot become an opening balance adjustment', () => {
        const record = tx('a', 'c', 'CREDIT', 10, '2026-01-01');
        Object.assign(record.data, { amountMinor: '1' });
        const source = backup({ customers: [{ id: 'c', data: { balance: 10 }, collections: { transactions: [record] } }] });
        expect(() => planRestoreV2(source, live(), 'v')).toThrow(/inconsistent/);
    });
});

test('spreadsheet text remains inert after whitespace before a formula', () => {
    expect(csvCell('  =1+1')).toBe("'  =1+1");
    expect(csvCell('  @name')).toBe("'  @name");
    expect(csvCell(-0.01)).toBe('-0.01');
});
