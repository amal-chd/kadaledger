import { buildReminder, upiPayLink, whatsAppNumber } from '@/lib/client/reminder';

test('reminder says the customer OWES when the balance is positive (the old web text said "advance")', () => {
    const t = buildReminder({ business: 'Demo Kirana', customerName: 'Ravi', balance: 3280, currency: 'INR', dueDate: '2026-11-15', upiId: 'demo@okaxis', now: new Date('2026-11-22') });
    expect(t).toMatch(/outstanding balance is/);
    expect(t).not.toMatch(/advance/);
    expect(t).toMatch(/It was due on/);
    expect(t).toContain('upi://pay?pa=demo%40okaxis&pn=Demo%20Kirana&am=3280.00&cu=INR');
});

test('advance and settled accounts get an accurate message, no pay link', () => {
    expect(buildReminder({ business: 'B', customerName: 'M', balance: -200, currency: 'INR' })).toMatch(/in advance by/);
    expect(buildReminder({ business: 'B', customerName: 'M', balance: 0, currency: 'INR' })).toMatch(/fully settled/);
    expect(upiPayLink({ upiId: 'a@b', payee: 'B', balance: 10, currency: 'AED' })).toBeNull();
});

test('wa.me numbers get the country code once', () => {
    expect(whatsAppNumber('9846012345', 'IN')).toBe('919846012345');
    expect(whatsAppNumber('+44 7700 900123', 'IN')).toBe('447700900123');
    expect(whatsAppNumber('919846012345', 'IN')).toBe('919846012345');
});
