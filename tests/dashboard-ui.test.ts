import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DayBars, EntryRow, Hero, LoadError } from '@/components/dashboard/ui';

test('the financial headline and both figures are present without ellipsis', () => {
    const html = renderToStaticMarkup(createElement(Hero, {
        label: 'Credit less collections', value: 'KWD 123,456.789',
        figures: [{ label: 'Credit given', value: 'KWD 999,999.001' }, { label: 'Collected', value: 'KWD 876,542.212' }],
    }));
    expect(html).toContain('KWD 999,999.001');
    expect(html).toContain('KWD 876,542.212');
    expect(html).not.toContain('truncate');
});

test('history disables navigation for removed customers and distinguishes corrections', () => {
    const html = renderToStaticMarkup(createElement(EntryRow, {
        entry: { id: 'rev_a', type: 'PAYMENT', date: '2026-01-01', amount: 1, customerRemoved: true, reversalOf: 'a', customerId: 'a' },
        onOpen: jest.fn(), money: String, when: '12 pm',
    }));
    expect(html).toContain('disabled=""');
    expect(html).toContain('Removed customer');
    expect(html).toContain('Reversal');
    expect(html).not.toContain('+1');
});

test('a hidden chart has a keyboard target and never exposes the values as text or titles', () => {
    const html = renderToStaticMarkup(createElement(DayBars, {
        days: [{ key: '1', title: 'Today', label: 'Wed', credit: 1234.56, payment: 324.54 }],
        money: () => '••••',
    }));
    expect(html).toMatch(/tabindex="0"/i);
    expect(html).toContain('Today: •••• given, •••• collected');
    expect(html).not.toMatch(/1234\.56|324\.54/);
    const error = renderToStaticMarkup(createElement(LoadError, { message: 'Unavailable', onRetry: jest.fn() }));
    expect(error).toContain('role="alert"');
    expect(error).toContain('Try again');
});
