import { validatePassword, validatePhone, validateBusinessName, phoneSearchKey, AuthInputError } from '@/lib/auth-validation';

test('passwords: length, guessable, phone-as-password', () => {
    expect(validatePassword('correct horse')).toBe('correct horse');
    for (const bad of ['short', '', 'aaaaaaaaaa', 'password', '12345678', 'x'.repeat(129), undefined]) {
        expect(() => validatePassword(bad)).toThrow(AuthInputError);
    }
    expect(() => validatePassword('9846012345', { phone: '+91 98460 12345' })).toThrow(/phone number/);
});

test('phones: digits, separators, length; search key matches legacy accounts', () => {
    expect(validatePhone('+91 98460-12345')).toEqual({ phoneNumber: '+919846012345', searchKey: '9846012345' });
    expect(validatePhone('050 123 4567').searchKey).toBe('0501234567');
    for (const bad of ['12345', 'abc1234567', '1'.repeat(16), '', null]) expect(() => validatePhone(bad)).toThrow(AuthInputError);
    expect(phoneSearchKey('919846012345')).toBe('9846012345');
});

test('business names', () => {
    expect(validateBusinessName('  Demo   Kirana  ')).toBe('Demo Kirana');
    expect(() => validateBusinessName('   ')).toThrow(AuthInputError);
    expect(() => validateBusinessName('x'.repeat(121))).toThrow(AuthInputError);
});
