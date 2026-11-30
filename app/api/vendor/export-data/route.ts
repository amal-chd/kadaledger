import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';
import { firebaseAdmin } from '@/lib/firebase-admin';
import { exportVendorBackup } from '@/lib/backup/firestore-backup';
import { customersCsv, decodeValue, transactionsCsv } from '@/lib/backup/format';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/**
 * GET /api/vendor/export-data
 *   ?format=json              (default) full restorable backup of every record, ids kept
 *   ?format=customers-csv     customers with balances, for Excel
 *   ?format=transactions-csv  every Khata entry, for Excel (also restorable)
 */
export async function GET(req: Request) {
    try {
        const user = await getJwtPayload();
        if (!user) {
            return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
        }
        const format = new URL(req.url).searchParams.get('format') || 'json';
        if (!['json', 'customers-csv', 'transactions-csv'].includes(format)) {
            return NextResponse.json({ error: 'Unknown format' }, { status: 400 });
        }

        const backup = await exportVendorBackup(firebaseAdmin.firestore(), user.sub);
        if (!backup) {
            return NextResponse.json({ error: 'Vendor not found' }, { status: 404 });
        }

        const day = backup.exportedAt.slice(0, 10);
        const headers = (type: string, name: string) => ({
            'Content-Type': type,
            'Content-Disposition': `attachment; filename="${name}"`,
            'Cache-Control': 'no-store',
        });

        if (format === 'json') {
            return new NextResponse(JSON.stringify(backup), { headers: headers('application/json', `KadaLedger_Backup_${day}.json`) });
        }

        const plain = (docs: { id: string; data: Record<string, unknown> }[] = []) =>
            docs.map((d) => ({ id: d.id, data: decodeValue(d.data) as Record<string, any> }));
        const customers = plain(backup.collections.customers);

        if (format === 'customers-csv') {
            return new NextResponse(customersCsv(customers), { headers: headers('text/csv; charset=utf-8', `KadaLedger_Customers_${day}.csv`) });
        }

        // Every entry: the vendor-wide copies, plus any that only exist under a customer.
        const entries = new Map<string, { id: string; data: Record<string, any> }>();
        for (const c of backup.collections.customers ?? []) {
            for (const t of plain(c.collections?.transactions)) entries.set(t.id, { id: t.id, data: { customerId: c.id, ...t.data } });
        }
        for (const t of plain(backup.collections.transactions)) entries.set(t.id, t);
        const csv = transactionsCsv([...entries.values()], new Map(customers.map((c) => [c.id, c.data])));
        return new NextResponse(csv, { headers: headers('text/csv; charset=utf-8', `KadaLedger_Transactions_${day}.csv`) });
    } catch (error) {
        console.error('Export data error:', error);
        return NextResponse.json({ error: 'Failed to export data' }, { status: 500 });
    }
}
