/// Pure scheduling math for payment reminders: no plugins, no IO, no clock.
/// Everything here is derived from the ledger the server returns, so the
/// phone's pending notifications are only ever a cache of this output.
library;

enum DueKind { customer, supplier }

/// One balance with a due date, as the ledger reports it.
class DueReminder {
  const DueReminder({
    required this.kind,
    required this.id,
    required this.name,
    required this.amount,
    required this.dueDate,
  });

  final DueKind kind;
  final String id;
  final String name;

  /// Already formatted for display, e.g. "₹1,200.00".
  final String amount;

  /// Calendar date only; the time of day is ignored.
  final DateTime dueDate;
}

/// A notification the phone should be holding.
class ScheduledNotification {
  const ScheduledNotification({
    required this.id,
    required this.when,
    required this.title,
    required this.body,
    required this.payload,
  });

  final int id;

  /// Local wall-clock time; the gateway resolves it in the device time zone.
  final DateTime when;
  final String title;
  final String body;

  /// App route opened when the notification is tapped.
  final String payload;

  @override
  String toString() => 'ScheduledNotification($id, $when, $title)';
}

class ReminderScheduler {
  const ReminderScheduler._();

  /// Reminders go out at 9 am local time.
  static const hour = 9;

  /// iOS silently drops anything past 64 pending; keep headroom.
  static const budget = 50;

  static List<ScheduledNotification> compute({
    required List<DueReminder> items,
    required DateTime now,
    int budget = ReminderScheduler.budget,
  }) {
    final today = DateTime(now.year, now.month, now.day);
    final out = <ScheduledNotification>[];

    for (final r in items) {
      final day = DateTime(r.dueDate.year, r.dueDate.month, r.dueDate.day);
      final when = DateTime(day.year, day.month, day.day, hour);
      if (!when.isAfter(now)) continue;
      final customer = r.kind == DueKind.customer;
      out.add(
        _make(
          key: '${r.kind.name}:${r.id}',
          when: when,
          title: customer
              ? 'Payment due today: ${r.name}'
              : 'Pay ${r.name} today',
          body: customer
              ? '${r.amount} to collect. Tap to send a reminder.'
              : '${r.amount} due to this supplier.',
          payload: customer ? '/customers/${r.id}' : '/suppliers/${r.id}',
        ),
      );
    }

    // One nudge at the next 9 am for customers already past due.
    final overdue =
        items
            .where(
              (r) => r.kind == DueKind.customer && r.dueDate.isBefore(today),
            )
            .toList()
          ..sort((a, b) => a.dueDate.compareTo(b.dueDate));
    if (overdue.isNotEmpty) {
      var when = DateTime(today.year, today.month, today.day, hour);
      if (!when.isAfter(now)) {
        when = DateTime(today.year, today.month, today.day + 1, hour);
      }
      final names = overdue.take(2).map((r) => r.name).join(', ');
      final more = overdue.length > 2 ? ' and ${overdue.length - 2} more' : '';
      out.add(
        _make(
          key: 'overdue',
          when: when,
          title: overdue.length == 1
              ? '1 payment is overdue'
              : '${overdue.length} payments are overdue',
          body: '$names$more. Open Collections to follow up.',
          payload: '/collections',
        ),
      );
    }

    out.sort((a, b) => a.when.compareTo(b.when));
    return out.take(budget).toList();
  }

  static ScheduledNotification _make({
    required String key,
    required DateTime when,
    required String title,
    required String body,
    required String payload,
  }) => ScheduledNotification(
    id: notificationId('$key|${when.toIso8601String()}|$title|$body'),
    when: when,
    title: title,
    body: body,
    payload: payload,
  );

  /// Stable 31-bit id: the same reminder at the same time with the same text
  /// keeps its id, while any edit (new date, amount or name) gets a new one,
  /// so the reconcile cancels the old notification and schedules the new.
  static int notificationId(String s) {
    var h = 0x811c9dc5;
    for (final c in s.codeUnits) {
      h ^= c;
      h = (h * 0x01000193) & 0xffffffff;
    }
    return h & 0x7fffffff;
  }
}
