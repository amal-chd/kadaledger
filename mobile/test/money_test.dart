import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/money.dart';
import 'package:kada_ledger/data/models.dart';
import 'package:kada_ledger/features/customers/customer_detail_screen.dart'
    show whatsAppNumber;

void main() {
  group('Money from API', () {
    test(
      'uses amountMinor when present',
      () => expect(Money.fromApi(120, 'INR', minor: '12000').minor, 12000),
    );
    test('converts JSON numbers via exact decimal text', () {
      expect(Money.fromApi(250.5, 'INR').minor, 25050);
      expect(
        Money.fromApi(0.30000000000000004, 'INR').minor,
        30,
      ); // float drift from server sums
      expect(Money.fromApi(17658.5, 'INR').minor, 1765850);
      expect(Money.fromApi(1500, 'JPY').minor, 1500);
      expect(Money.fromApi(null, 'INR').minor, 0);
    });
    test('rounds half-even', () {
      expect(Money.fromApi('10.005', 'USD').minor, 1000);
      expect(Money.fromApi('10.015', 'USD').minor, 1002);
    });
  });

  group('Money from user input', () {
    test('accepts plain decimals', () {
      expect(Money.tryParseInput('1250', 'INR')!.minor, 125000);
      expect(Money.tryParseInput(' 99.9 ', 'INR')!.minor, 9990);
      expect(Money.tryParseInput('.5', 'INR')!.minor, 50);
    });
    test('rejects commas, signs, letters and excess precision', () {
      for (final bad in [
        '1,000',
        '-5',
        'abc',
        '1.2.3',
        '',
        '10.001',
        '₹10',
        '1e3',
      ]) {
        expect(Money.tryParseInput(bad, 'INR'), isNull, reason: bad);
      }
      expect(Money.tryParseInput('15.5', 'JPY'), isNull);
      expect(Money.tryParseInput('1.234', 'KWD')!.minor, 1234);
    });
  });

  test('exact decimal strings and arithmetic', () {
    expect(const Money(125050, 'INR').toDecimalString(), '1250.50');
    expect(const Money(-5, 'INR').toDecimalString(), '-0.05');
    expect(const Money(1500, 'JPY').toDecimalString(), '1500');
    expect(
      const Money(100, 'INR') + const Money(250, 'INR'),
      const Money(350, 'INR'),
    );
    expect(const Money(100, 'INR') > const Money(99, 'INR'), isTrue);
    expect(
      () => const Money(1, 'INR') + const Money(1, 'USD'),
      throwsArgumentError,
    );
  });

  test('formatting is locale aware and never shows float noise', () {
    expect(const Money(1765850, 'INR').format(locale: 'en_IN'), '₹17,658.50');
    expect(
      const Money(17658500, 'INR').format(locale: 'en_IN'),
      '₹1,76,585.00',
    );
    expect(const Money(-12000, 'INR').format(locale: 'en_IN'), '-₹120.00');
    expect(const Money(1500, 'JPY').format(locale: 'en_US'), '¥1,500');
  });

  test('entries with unknown types are refused, never guessed', () {
    expect(
      Entry.fromJson({'id': 'a', 'type': 'REFUND', 'amount': 5}, 'INR'),
      isNull,
    );
    final e = Entry.fromJson({
      'id': 'b',
      'type': 'DEBIT',
      'amount': 5,
      'customer': {'name': 'X'},
      'date': '2026-11-22T10:00:00Z',
    }, 'INR')!;
    expect(e.type, EntryType.payment);
    expect(e.amount.minor, 500);
  });

  test('customer over-limit and initials', () {
    final c = Customer.fromJson({
      'id': 'c',
      'name': 'Asha Nair',
      'balance': 6000,
      'creditLimit': 5000,
    }, 'INR');
    expect(c.isOverLimit, isTrue);
    expect(c.initials, 'AN');
    expect(
      Customer.fromJson({
        'id': 'd',
        'name': 'X',
        'balance': 10,
        'creditLimit': 0,
      }, 'INR').creditLimit,
      isNull,
    );
  });

  test('WhatsApp numbers get a country code exactly once', () {
    expect(whatsAppNumber('9846012345', region: 'IN'), '919846012345');
    expect(whatsAppNumber('+44 7700 900123', region: 'IN'), '447700900123');
    expect(whatsAppNumber('0501234567', region: 'AE'), '971501234567');
    expect(whatsAppNumber('919846012345', region: 'IN'), '919846012345');
  });
}
