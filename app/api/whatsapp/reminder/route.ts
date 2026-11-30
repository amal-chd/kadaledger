import { NextResponse } from 'next/server';
import { getJwtPayload } from '@/lib/auth';

export const dynamic = 'force-dynamic';

/**
 * Automatic WhatsApp reminders are NOT implemented: there is no WhatsApp
 * Business API integration yet. This endpoint used to log a template and
 * answer `success: true, "Reminder sent (mock)"`, so any client calling it
 * told the merchant a reminder had gone out when nothing was sent (SEC-12).
 *
 * It now says so plainly. Clients should keep using a `wa.me` link from the
 * merchant's own WhatsApp (as the web dashboard does) until the integration
 * exists.
 */
export async function POST() {
    const user = await getJwtPayload();
    if (!user) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    return NextResponse.json(
        {
            success: false,
            delivered: false,
            error: 'Automatic WhatsApp reminders are not available yet. Please send the reminder from your own WhatsApp.',
        },
        { status: 501 }
    );
}
