import '../../core/notifications/reminder_scheduler.dart';

/// The only way app code touches the phone's notification system.
abstract class NotificationGateway {
  Future<void> schedule(ScheduledNotification n);
  Future<void> cancel(int id);
  Future<void> cancelAll();

  /// Ids of the notifications the phone is holding.
  Future<Set<int>> pendingIds();

  /// Asks the user once (iOS, Android 13+). True if allowed.
  Future<bool> requestPermission();
}

/// Makes the phone's pending set match [desired]: cancels what is no longer
/// wanted, schedules what is missing, leaves unchanged reminders alone.
Future<void> reconcileNotifications(
  NotificationGateway gw,
  List<ScheduledNotification> desired,
) async {
  final current = await gw.pendingIds();
  final wanted = {for (final d in desired) d.id};
  for (final id in current) {
    if (!wanted.contains(id)) await gw.cancel(id);
  }
  for (final d in desired) {
    if (!current.contains(d.id)) await gw.schedule(d);
  }
}

/// In-memory gateway for tests.
class FakeNotificationGateway implements NotificationGateway {
  final Map<int, ScheduledNotification> pending = {};
  int scheduleCalls = 0;
  bool permission = true;

  @override
  Future<void> schedule(ScheduledNotification n) async {
    scheduleCalls++;
    pending[n.id] = n;
  }

  @override
  Future<void> cancel(int id) async => pending.remove(id);

  @override
  Future<void> cancelAll() async => pending.clear();

  @override
  Future<Set<int>> pendingIds() async => pending.keys.toSet();

  @override
  Future<bool> requestPermission() async => permission;
}
