import { NextResponse } from 'next/server';
import { buildGstr1, gstr1Csv } from '@/lib/gst/gstr1';
import { serverError, vendorContext } from '@/lib/inventory/http';
import { planLimits, proRequired } from '@/lib/payments/limits';

export const dynamic = 'force-dynamic';

/**
 * GSTR-1 working summary for a month: `?month=2026-11`.
 * `&format=csv&section=b2b|b2cl|b2cs|hsn` downloads one table as CSV.
 */
export async function GET(req: Request) {
    try {
        const ctx = await vendorContext();
        if ('error' in ctx) return ctx.error;
        const url = new URL(req.url);
        const month = url.searchParams.get('month') ?? '';
        if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
            return NextResponse.json({ error: 'month must be YYYY-MM', field: 'month' }, { status: 400 });
        }
        if (planLimits(ctx.vendor.data()!).limited) return proRequired('gstr1');
        if (!ctx.vendor.get('gstin')) {
            return NextResponse.json({ error: 'Add your GSTIN in Settings to prepare GST returns', field: 'gstin' }, { status: 409 });
        }
        const snap = await ctx.vendorRef.collection('invoices')
            .where('issueDate', '>=', `${month}-01`).where('issueDate', '<=', `${month}-31`).get();
        const summary = buildGstr1(snap.docs.map((d) => d.data()), month);
        if (url.searchParams.get('format') === 'csv') {
            const section = url.searchParams.get('section') as 'b2b' | 'b2cl' | 'b2cs' | 'hsn';
            if (!['b2b', 'b2cl', 'b2cs', 'hsn'].includes(section)) {
                return NextResponse.json({ error: 'section must be b2b, b2cl, b2cs or hsn', field: 'section' }, { status: 400 });
            }
            return new NextResponse(gstr1Csv(summary, section), {
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="gstr1-${section}-${month}.csv"`,
                    'Cache-Control': 'private, no-store',
                },
            });
        }
        return NextResponse.json({ ...summary, sellerGstin: ctx.vendor.get('gstin') });
    } catch (e) {
        return serverError('GST summary', e);
    }
}
