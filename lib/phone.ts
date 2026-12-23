// Zero of each run of ten digits on Indian and Arabic keyboards (०, ০, ௦, ٠ …).
const DIGIT_ZEROS = [0x0660, 0x06f0, 0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66, 0xff10];

/** Turns digits typed on Hindi, Tamil, Bengali … keyboards into 0-9. */
export function asciiDigits(input: string): string {
    let out = '';
    for (const ch of input) {
        const code = ch.codePointAt(0)!;
        const zero = DIGIT_ZEROS.find((z) => code >= z && code <= z + 9);
        out += zero === undefined ? ch : String.fromCharCode(0x30 + code - zero);
    }
    return out;
}

/**
 * The key a phone number is stored and matched under.
 *
 * Indian numbers keep the historic key, their last 10 digits, so existing
 * accounts and indexes are unchanged: "98765 43210", "+91 98765 43210",
 * "0091 98765 43210" and "098765 43210" all give "9876543210".
 *
 * A number written with another country code keeps that code: "+44 7911 123456"
 * gives "447911123456". Cutting it to 10 digits would make it collide with the
 * Indian number 79111 23456, so one of them could never register.
 */
export function normalizePhone(input: unknown): string {
    const raw = asciiDigits(String(input ?? '')).trim();
    let digits = raw.replace(/\D/g, '');
    if (!digits) return '';
    const international = raw.startsWith('+') || digits.startsWith('00');
    if (digits.startsWith('00')) digits = digits.slice(2);
    if (international) return digits.startsWith('91') && digits.length === 12 ? digits.slice(2) : digits;
    if (digits.length === 12 && digits.startsWith('91')) return digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) return digits.slice(1);
    // Anything else longer than 10 digits without a "+" is ambiguous; keep the historic key.
    return digits.length > 10 ? digits.slice(-10) : digits;
}
