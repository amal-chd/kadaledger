import { asciiDigits, normalizePhone } from '@/lib/phone';

describe('phone normalization', () => {
    it('reads digits typed on Indian keyboards', () => {
        expect(asciiDigits('९०००००००००१')).toBe('90000000001');
        expect(normalizePhone('+91 ९००००-००००१')).toBe('9000000001');
        expect(normalizePhone('௯௮௭௬௫௪௩௨௧௦')).toBe('9876543210');
    });
    it('keeps the old behaviour for ASCII input', () => {
        expect(normalizePhone('+91 98765 43210')).toBe('9876543210');
        expect(normalizePhone('')).toBe('');
        expect(normalizePhone(undefined)).toBe('');
    });
});

describe('international numbers', () => {
    it('keeps every Indian spelling on the historic 10-digit key', () => {
        for (const p of ['9876543210', '+91 98765 43210', '919876543210', '0091 98765 43210', '098765 43210', '+91-98765-43210']) {
            expect(normalizePhone(p)).toBe('9876543210');
        }
    });
    it('keeps the country code for other countries so numbers never collide with Indian ones', () => {
        expect(normalizePhone('+44 7911 123456')).toBe('447911123456');
        expect(normalizePhone('0044 7911 123456')).toBe('447911123456');
        expect(normalizePhone('79111 23456')).toBe('7911123456');
        expect(normalizePhone('+44 7911 123456')).not.toBe(normalizePhone('79111 23456'));
        expect(normalizePhone('+971 50 123 4567')).toBe('971501234567');
        expect(normalizePhone('+1 (415) 555-0100')).toBe('14155550100');
    });
});
