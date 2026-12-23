import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/money.dart';
import 'package:kada_ledger/data/models.dart';

void main() {
  test(
    'Home can use a summary without entry history in a three-decimal currency',
    () {
      final days = [
        for (var i = 1; i <= 7; i++)
          {
            'date': '2026-01-0$i',
            'credit': 0.002,
            'payment': 0.001,
            'creditMinor': '2',
            'paymentMinor': '1',
          },
      ];
      final week = Dashboard.fromJson({'week': days}, 'KWD').week!;
      expect(week.credit.minor, 14);
      expect(week.payment.minor, 7);
      expect(week.byDay[DateTime(2026, 1, 7)], (2, 1));
      expect(WeekSummary.fromApi(days.take(6).toList(), 'KWD'), isNull);
    },
  );
  Entry entry(
    String id,
    int amount, {
    bool credit = true,
    String? reversedBy,
    String? reversalOf,
  }) => Entry(
    id: id,
    customerId: 'c',
    customerName: 'Shop',
    date: DateTime(2026, 12, 1),
    amount: Money(amount, 'KWD'),
    type: credit ? EntryType.credit : EntryType.payment,
    reversedBy: reversedBy,
    reversalOf: reversalOf,
  );

  test(
    'Activity retains both correction records but excludes their amounts',
    () {
      final rows = [
        entry('a', 120, reversedBy: 'b'),
        entry('b', 120, credit: false, reversalOf: 'a'),
        entry('c', 201),
        entry('d', 1, credit: false),
      ];
      final report = Report.fromEntries(rows, 'KWD');
      expect(report.entries.length, 4);
      expect(report.count, 2);
      expect(report.credit.minor, 201);
      expect(report.payment.minor, 1);
      expect(report.net.minor, 200);
      expect(Report.fromEntries([rows.first], 'KWD').count, 0);
      expect(Report.fromEntries([rows[1]], 'KWD').count, 0);
    },
  );

  test('A retained history row never opens the deleted customer', () {
    final row = Entry.fromJson({
      'id': 'row',
      'amountMinor': '1',
      'type': 'DEBIT',
      'customerId': 'c',
      'customerRemoved': true,
      'customer': {'name': 'Old name'},
    }, 'JPY')!;
    expect(row.customerName, 'Removed customer');
    expect(row.customerId, isEmpty);
    expect(row.canUndo, isFalse);
    expect(row.amount.minor, 1);
  });
}
