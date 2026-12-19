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
