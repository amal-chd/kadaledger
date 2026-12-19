import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/notifications/reminder_scheduler.dart';
import 'package:kada_ledger/services/notifications/notification_gateway.dart';

DueReminder cust(String id, DateTime due, {String amount = '₹500.00'}) =>
    DueReminder(
      kind: DueKind.customer,
      id: id,
      name: 'Customer $id',
      amount: amount,
      dueDate: due,
    );

void main() {
  final now = DateTime(2026, 12, 12, 14, 30); // after 9 am

  test('a future due date fires at 9 am that day and opens the customer', () {
    final out = ReminderScheduler.compute(
      items: [cust('a', DateTime(2026, 12, 15))],
      now: now,
    );
    expect(out, hasLength(1));
    expect(out.single.when, DateTime(2026, 12, 15, 9));
    expect(out.single.payload, '/customers/a');
    expect(out.single.body, contains('₹500.00'));
  });

  test('suppliers get a "pay today" reminder that opens the supplier', () {
    final out = ReminderScheduler.compute(
      items: [
        DueReminder(
          kind: DueKind.supplier,
          id: 's',
          name: 'Ravi Traders',
          amount: '₹5,000.00',
          dueDate: DateTime(2026, 12, 20),
        ),
      ],
      now: now,
    );
    expect(out.single.title, 'Pay Ravi Traders today');
    expect(out.single.payload, '/suppliers/s');
  });

  test(
    'today after 9 am is not scheduled; overdue becomes one nudge tomorrow',
    () {
      final out = ReminderScheduler.compute(
        items: [
          cust('today', DateTime(2026, 12, 12)),
          cust('old1', DateTime(2026, 12, 1)),
          cust('old2', DateTime(2026, 11, 20)),
          cust('old3', DateTime(2026, 12, 10)),
        ],
        now: now,
      );
      expect(out, hasLength(1));
      expect(out.single.when, DateTime(2026, 12, 13, 9));
      expect(out.single.title, '3 payments are overdue');
      // Oldest first, then "and N more".
      expect(
        out.single.body,
        'Customer old2, Customer old1 and 1 more. Open Collections to follow up.',
      );
      expect(out.single.payload, '/collections');
    },
  );

  test(
    'before 9 am, today\'s dues and the overdue nudge fire this morning',
    () {
      final early = DateTime(2026, 12, 12, 7);
      final out = ReminderScheduler.compute(
        items: [
          cust('t', DateTime(2026, 12, 12)),
          cust('o', DateTime(2026, 12, 1)),
        ],
        now: early,
      );
      expect(out.map((n) => n.when), everyElement(DateTime(2026, 12, 12, 9)));
      expect(out, hasLength(2));
    },
  );

  test('keeps only the nearest 50 (iOS holds at most 64)', () {
    final out = ReminderScheduler.compute(
      items: [
        for (var i = 0; i < 80; i++) cust('c$i', DateTime(2026, 12, 13 + i)),
      ],
      now: now,
    );
    expect(out, hasLength(50));
    expect(out.first.when, DateTime(2026, 12, 13, 9));
    expect(out.last.when, DateTime(2026, 12, 13 + 49, 9));
  });

  test('ids are stable for the same reminder and change when it is edited', () {
    final a = ReminderScheduler.compute(
      items: [cust('a', DateTime(2026, 12, 15))],
      now: now,
    );
    final same = ReminderScheduler.compute(
      items: [cust('a', DateTime(2026, 12, 15))],
      now: now,
    );
    final moved = ReminderScheduler.compute(
      items: [cust('a', DateTime(2026, 12, 16))],
      now: now,
    );
    final more = ReminderScheduler.compute(
      items: [cust('a', DateTime(2026, 12, 15), amount: '₹900.00')],
      now: now,
    );
    expect(same.single.id, a.single.id);
    expect(moved.single.id, isNot(a.single.id));
    expect(more.single.id, isNot(a.single.id));
    expect(a.single.id, inInclusiveRange(0, 0x7fffffff));
  });

  group('reconcile', () {
    test('is a no-op when nothing changed', () async {
      final gw = FakeNotificationGateway();
      final desired = ReminderScheduler.compute(
        items: [
          cust('a', DateTime(2026, 12, 15)),
          cust('b', DateTime(2026, 12, 18)),
        ],
        now: now,
      );
      await reconcileNotifications(gw, desired);
      expect(gw.scheduleCalls, 2);
      await reconcileNotifications(gw, desired);
      expect(gw.scheduleCalls, 2);
      expect(gw.pending.keys.toSet(), {for (final d in desired) d.id});
    });

    test('moves an edited reminder and drops a paid one', () async {
      final gw = FakeNotificationGateway();
      await reconcileNotifications(
        gw,
        ReminderScheduler.compute(
          items: [
            cust('a', DateTime(2026, 12, 15)),
            cust('b', DateTime(2026, 12, 18)),
          ],
          now: now,
        ),
      );
      // a moved to the 20th; b paid off (no longer in the list).
      final next = ReminderScheduler.compute(
        items: [cust('a', DateTime(2026, 12, 20))],
        now: now,
      );
      await reconcileNotifications(gw, next);
      expect(gw.pending.values.map((n) => n.when), [DateTime(2026, 12, 20, 9)]);
    });

    test(
      'an empty list (reminders off or signed out) clears everything',
      () async {
        final gw = FakeNotificationGateway();
        await reconcileNotifications(
          gw,
          ReminderScheduler.compute(
            items: [cust('a', DateTime(2026, 12, 15))],
            now: now,
          ),
        );
        await reconcileNotifications(gw, const []);
        expect(gw.pending, isEmpty);
      },
    );
  });
}
