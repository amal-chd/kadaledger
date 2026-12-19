import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/money.dart';
import 'package:kada_ledger/data/models.dart';
import 'package:kada_ledger/features/customers/reminder.dart';
import 'package:kada_ledger/features/statements/statement.dart';
import 'package:kada_ledger/features/statements/statement_pdf.dart';

Entry e(
  String id,
  EntryType t,
  int minor,
  DateTime d, {
  String? reversalOf,
  String? reversedBy,
}) => Entry(
  id: id,
  customerId: 'c1',
  customerName: 'Asha',
  type: t,
  amount: Money(minor, 'INR'),
  date: d,
  reversalOf: reversalOf,
  reversedBy: reversedBy,
);

void main() {
  group('statement', () {
    final entries = [
      e('a', EntryType.credit, 100000, DateTime(2026, 10, 5)), // before period
      e('b', EntryType.payment, 40000, DateTime(2026, 10, 20)), // before period
      e(
        'c',
        EntryType.credit,
        25050,
        DateTime(2026, 11, 1, 9),
      ), // first day of period
      e('d', EntryType.credit, 5000, DateTime(2026, 11, 10), reversedBy: 'r'),
      e(
        'r',
        EntryType.payment,
        5000,
        DateTime(2026, 11, 10, 1),
        reversalOf: 'd',
      ),
      e(
        'f',
        EntryType.payment,
        10000,
        DateTime(2026, 11, 30, 23, 59),
      ), // last day of period
      e('g', EntryType.credit, 99900, DateTime(2026, 12, 1)), // after period
    ];

    test(
      'opening carries earlier entries; running balance; reversal nets out; period edges inclusive',
      () {
        final s = Statement.compute(
          entries,
          from: DateTime(2026, 11, 1),
          to: DateTime(2026, 11, 30),
          currency: 'INR',
        );
        expect(s.opening.minor, 60000);
        expect(s.rows.map((r) => r.entry.id), ['c', 'd', 'r', 'f']);
        expect(s.rows.map((r) => r.balanceAfter.minor), [
          85050,
          90050,
          85050,
          75050,
        ]);
        expect(s.totalUp.minor, 30050);
        expect(s.totalDown.minor, 15000);
        expect(s.closing.minor, 75050);
      },
    );

    test('full history has zero opening and ends at the current balance', () {
      final s = Statement.compute(
        entries,
        to: DateTime(2026, 12, 31),
        currency: 'INR',
      );
      expect(s.opening.minor, 0);
      expect(s.closing.minor, 174950); // credits 229950 − payments 55000
      expect(s.rows.last.balanceAfter, s.closing);
    });

    test('PDF builds (with reversal markers and an empty period)', () async {
      final s = Statement.compute(
        entries,
        from: DateTime(2026, 11, 1),
        to: DateTime(2026, 11, 30),
        currency: 'INR',
      );
      final bytes = await buildStatementPdf(
        businessName: 'Demo Kirana Store',
        kind: PartyKind.customer,
        partyName: 'Asha',
        statement: s,
      );
      expect(String.fromCharCodes(bytes.take(5)), '%PDF-');
      final empty = Statement.compute(
        const [],
        to: DateTime(2026, 11, 30),
        currency: 'INR',
      );
      expect(
        (await buildStatementPdf(
          businessName: 'B',
          kind: PartyKind.supplier,
          partyName: 'S',
          statement: empty,
        )).length,
        greaterThan(500),
      );
    });
  });

  test('PDF text never relies on glyphs missing from built-in fonts', () {
    expect(
      pdfSafe('Reversal of “Payment made” — it’s ₹10…'),
      'Reversal of "Payment made" - it\'s INR 10...',
    );
  });

  group('reminders', () {
    final c = Customer(
      id: 'c',
      name: 'Ravi Kumar',
      balance: const Money(328000, 'INR'),
      dueDate: DateTime(2026, 11, 15),
    );

    test('includes balance, due date and an exact UPI link', () {
      final text = buildReminder(
        business: 'Demo Kirana',
        customer: c,
        upiId: 'demo@okaxis',
        now: DateTime(2026, 11, 22),
      );
      expect(text, contains('Ravi Kumar'));
      expect(text, contains('It was due on'));
      expect(
        text,
        contains(
          'upi://pay?pa=demo%40okaxis&pn=Demo%20Kirana&am=3280.00&cu=INR',
        ),
      );
    });

    test('no UPI link without an ID, for non-INR, or when nothing is owed', () {
      expect(upiPayLink(upiId: null, payeeName: 'X', customer: c), isNull);
      expect(
        upiPayLink(
          upiId: 'a@b',
          payeeName: 'X',
          customer: Customer(
            id: 'u',
            name: 'U',
            balance: const Money(100, 'AED'),
          ),
        ),
        isNull,
      );
      expect(
        upiPayLink(
          upiId: 'a@b',
          payeeName: 'X',
          customer: const Customer(
            id: 'z',
            name: 'Z',
            balance: Money(0, 'INR'),
          ),
        ),
        isNull,
      );
      expect(
        buildReminder(business: 'B', customer: c, now: DateTime(2026, 11, 1)),
        contains('It is due on'),
      );
    });
  });

  test('due status labels', () {
    final now = DateTime(2026, 11, 22, 18);
    expect(DueStatus.of(DateTime(2026, 11, 22), now: now)!.label, 'Due today');
    expect(
      DueStatus.of(DateTime(2026, 11, 23), now: now)!.label,
      'Due in 1 day',
    );
    expect(
      DueStatus.of(DateTime(2026, 11, 20), now: now)!.label,
      'Overdue 2 days',
    );
    expect(DueStatus.of(DateTime(2026, 11, 20), now: now)!.overdue, isTrue);
    // Settled customers are never "overdue".
    expect(
      Customer(
        id: 'x',
        name: 'X',
        balance: const Money(0, 'INR'),
        dueDate: DateTime(2020),
      ).due,
      isNull,
    );
  });

  test(
    'supplier entries map to the you-owe direction and keep reversal links',
    () {
      final p = Entry.fromSupplierJson(
        {
          'id': 'p1',
          'supplierId': 's1',
          'type': 'PURCHASE',
          'amount': 5000.5,
          'amountMinor': '500050',
        },
        'INR',
        supplierName: 'W',
      )!;
      expect(p.type, EntryType.credit);
      expect(p.typeLabel, 'Purchase on credit');
      expect(p.amount.minor, 500050);
      final r = Entry.fromSupplierJson(
        {
          'id': 'r',
          'supplierId': 's1',
          'type': 'PAYMENT',
          'amount': 1,
          'reversalOf': 'p1',
        },
        'INR',
        supplierName: 'W',
      )!;
      expect(r.isReversal, isTrue);
      expect(r.canUndo, isFalse);
      expect(
        Entry.fromSupplierJson(
          {'id': 'x', 'type': 'CREDIT', 'amount': 1},
          'INR',
          supplierName: 'W',
        ),
        isNull,
      );
    },
  );
}
