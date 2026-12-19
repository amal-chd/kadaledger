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

/** The last 10 digits of a phone number, as stored and matched everywhere. */
export function normalizePhone(input: unknown): string {
    const digits = asciiDigits(String(input ?? '')).replace(/\D/g, '');
    if (!digits) return '';
    return digits.length > 10 ? digits.slice(-10) : digits;
}
