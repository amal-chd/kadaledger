/**
 * Browser-side reminder text, matching the mobile app's (mobile/lib/features/customers/reminder.dart).
 * Positive balance = the customer owes the business.
 */

export function formatMoney(amount: number, currency = 'INR', locale?: string): string {
    try {
        return new Intl.NumberFormat(locale || (typeof navigator !== 'undefined' ? navigator.language : 'en-IN'), {
            style: 'currency', currency,
        }).format(amount);
    } catch {
        return `${currency} ${amount.toFixed(2)}`;
    }
}

/** Exact decimal string for a major-unit number (display/links only). */
function decimal(amount: number, currency: string): string {
    let d = 2;
    try { d = new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits ?? 2; } catch { /* default */ }
    return Math.abs(amount).toFixed(d);
}

const DIAL: Record<string, string> = { IN: '91', AE: '971', SA: '966', QA: '974', OM: '968', KW: '965', BH: '973', GB: '44', US: '1', SG: '65', MY: '60' };

/** International number for wa.me: keeps an explicit +code, else adds the region's code once. */
export function whatsAppNumber(phone: string, region?: string): string {
    const raw = phone.trim();
    const digits = raw.replace(/\D/g, '');
    if (raw.startsWith('+')) return digits;
    const reg = (region || (typeof navigator !== 'undefined' ? navigator.language.split('-')[1] : '') || 'IN').toUpperCase();
    const code = DIAL[reg] ?? '91';
    const local = digits.startsWith('0') ? digits.slice(1) : digits;
    return local.length > 10 && local.startsWith(code) ? local : `${code}${local}`;
}

export function upiPayLink(opts: { upiId?: string | null; payee: string; balance: number; currency: string }): string | null {
    if (!opts.upiId || opts.currency !== 'INR' || !(opts.balance > 0)) return null;
    const q = { pa: opts.upiId, pn: opts.payee, am: decimal(opts.balance, 'INR'), cu: 'INR', tn: `Payment to ${opts.payee}` };
    return 'upi://pay?' + Object.entries(q).map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join('&');
}

export function buildReminder(opts: {
    business: string; customerName: string; balance: number; currency: string; dueDate?: string | null; upiId?: string | null; now?: Date;
}): string {
    const { business, customerName, balance, currency } = opts;
    if (!(balance > 0)) {
        return `Hello ${customerName}, this is ${business}. Your account is ${balance === 0 ? 'fully settled' : `in advance by ${formatMoney(-balance, currency)}`}. Thank you!`;
    }
    let dueLine = '';
    if (opts.dueDate) {
        const due = new Date(`${opts.dueDate}T00:00:00`);
        const today = opts.now ?? new Date();
        const label = due.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
        dueLine = due < new Date(today.getFullYear(), today.getMonth(), today.getDate()) ? ` It was due on ${label}.` : ` It is due on ${label}.`;
    }
    const link = upiPayLink({ upiId: opts.upiId, payee: business, balance, currency });
    return [
        `Hello ${customerName}, this is a friendly reminder from ${business}.`,
        `Your outstanding balance is ${formatMoney(balance, currency)}.${dueLine}`,
        ...(link ? [`Pay by UPI: ${link}`] : []),
        'Thank you!',
    ].join('\n');
}
