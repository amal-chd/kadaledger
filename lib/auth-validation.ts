/**
 * Account rules shared by register, change-password and the clients.
 */

export class AuthInputError extends Error {
    constructor(message: string, readonly field?: string) {
        super(message);
        this.name = 'AuthInputError';
    }
}

/** Digits-only search key, compatible with existing accounts (last 10 digits). */
export function phoneSearchKey(input: string): string {
    const digits = String(input ?? '').replace(/\D/g, '');
    return digits.length > 10 ? digits.slice(-10) : digits;
}

export function validatePhone(input: unknown): { phoneNumber: string; searchKey: string } {
    const raw = typeof input === 'string' ? input.trim() : '';
    const digits = raw.replace(/\D/g, '');
    if (digits.length < 6 || digits.length > 15 || !/^[+\d\s()-]+$/.test(raw)) {
        throw new AuthInputError('Enter a valid phone number', 'phoneNumber');
    }
    return { phoneNumber: raw.replace(/[\s()-]/g, ''), searchKey: phoneSearchKey(raw) };
}

export const PASSWORD_MIN = 8;

export function validatePassword(password: unknown, opts: { phone?: string } = {}): string {
    if (typeof password !== 'string' || password.length < PASSWORD_MIN) {
        throw new AuthInputError(`Use a password of at least ${PASSWORD_MIN} characters`, 'password');
    }
    if (password.length > 128) throw new AuthInputError('Password is too long (max 128 characters)', 'password');
    if (opts.phone && /^[\d+\s-]+$/.test(password)) {
        // Compare with the full number and the local part (with or without country code).
        const pw = password.replace(/\D/g, '');
        const full = opts.phone.replace(/\D/g, '');
        if (pw === full || pw === phoneSearchKey(full) || (pw.length >= 6 && full.endsWith(pw))) {
            throw new AuthInputError("Don't use your phone number as your password", 'password');
        }
    }
    if (/^(.)\1+$/.test(password) || ['password', '12345678', '123456789', 'qwertyui'].includes(password.toLowerCase())) {
        throw new AuthInputError('That password is too easy to guess', 'password');
    }
    return password;
}

export function validateBusinessName(input: unknown): string {
    const name = typeof input === 'string' ? input.trim().replace(/\s+/g, ' ') : '';
    if (!name) throw new AuthInputError('Enter your business name', 'businessName');
    if (name.length > 120) throw new AuthInputError('Business name must be at most 120 characters', 'businessName');
    return name;
}
