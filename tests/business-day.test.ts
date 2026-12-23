import { businessTimeContext, getLocalDateKey, signupTimeZone } from '@/lib/time-context';

const req = (headers: Record<string, string> = {}) => new Request('http://t', { headers });

describe('business day', () => {
    // 21:30 UTC on 23 Dec is already 24 Dec in Dubai and 23 Dec in New York.
    const at = new Date('2026-12-23T21:30:00Z');

    it("follows the shop's time zone, not the device's", () => {
        const fromNewYorkPhone = req({ 'x-timezone': 'America/New_York' });
        expect(getLocalDateKey(at, businessTimeContext(fromNewYorkPhone, 'Asia/Dubai'))).toBe('2026-12-24');
    });
    it('falls back to the device for shops without a time zone', () => {
        expect(getLocalDateKey(at, businessTimeContext(req({ 'x-timezone': 'America/New_York' }), null))).toBe('2026-12-23');
    });
    it('ignores an invalid stored zone', () => {
        expect(getLocalDateKey(at, businessTimeContext(req({ 'x-timezone': 'Asia/Dubai' }), 'Not/AZone'))).toBe('2026-12-24');
    });
    it('accepts only real zones at sign-up', () => {
        expect(signupTimeZone({ timezone: 'Asia/Kolkata' })).toBe('Asia/Kolkata');
        expect(signupTimeZone({ timezone: 'Nowhere/City' })).toBeNull();
        expect(signupTimeZone({})).toBeNull();
        expect(signupTimeZone(null)).toBeNull();
    });
});
