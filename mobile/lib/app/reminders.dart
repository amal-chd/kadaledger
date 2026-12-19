import 'dart:async';

import 'package:clock/clock.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/app_lock.dart';
import '../core/notifications/reminder_scheduler.dart';
import '../services/notifications/fln_notification_gateway.dart';
import '../services/notifications/notification_gateway.dart';
import 'providers.dart';
import 'router.dart';

final notificationGatewayProvider = Provider<NotificationGateway>(
  (ref) => FlnNotificationGateway(),
);

/// The Settings switch. Defaults to on.
class RemindersEnabled extends Notifier<bool> {
  @override
  bool build() {
    ref.read(sessionStoreProvider).readReminders().then((v) => state = v);
    return true;
  }

  Future<void> set(bool on) async {
    state = on;
    await ref.read(sessionStoreProvider).writeReminders(on);
    if (on) {
      // Turning it on is the clearest moment to ask for permission.
      await ref.read(sessionStoreProvider).markNotificationPermissionAsked();
      await ref.read(notificationGatewayProvider).requestPermission();
    }
    await ref.read(reminderSyncProvider).sync();
  }

  /// The shopkeeper said "Not now" to reminders: off, without a sync.
  Future<void> declined() async {
    state = false;
    await ref.read(sessionStoreProvider).writeReminders(false);
  }
}

final remindersEnabledProvider = NotifierProvider<RemindersEnabled, bool>(
  RemindersEnabled.new,
);

/// Keeps the phone's scheduled reminders in step with the ledger. The server
/// is the source of truth; every change goes through [sync].
class ReminderSync {
  ReminderSync(this._ref);
  final Ref _ref;
  Future<void>? _running;
  bool _again = false;
  Timer? _debounce;
  bool _started = false;

  /// Sets up tap handling (once) and runs a first sync.
  Future<void> start() async {
    if (!_started) {
      _started = true;
      // The permission prompt waits for the PIN screen to go away.
      _ref.listen(
        appLockProvider.select((l) => l.ready && l.enabled && l.locked),
        (was, locked) {
          if (was == true && !locked) schedule();
        },
      );
      final gw = _ref.read(notificationGatewayProvider);
      if (gw is FlnNotificationGateway) {
        try {
          await gw.init((route) => _ref.read(routerProvider).push(route));
        } catch (_) {
          return; // no plugin (tests, unsupported platform)
        }
      }
    }
    await sync();
  }

  /// Batches the burst of writes that follow one user action.
  void schedule() {
    _debounce?.cancel();
    _debounce = Timer(const Duration(seconds: 2), () => sync());
  }

  /// Runs one reconcile at a time; a call made mid-run triggers one more.
  Future<void> sync() {
    if (_running != null) {
      _again = true;
      return _running!;
    }
    return _running = _run().whenComplete(() {
      _running = null;
      if (_again) {
        _again = false;
        sync();
      }
    });
  }

  Future<void> _run() async {
    final gw = _ref.read(notificationGatewayProvider);
    try {
      final store = _ref.read(sessionStoreProvider);
      final signedIn = _ref.read(authProvider).value != null;
      if (!signedIn || !await store.readReminders()) {
        await reconcileNotifications(gw, const []);
        return;
      }
      final repo = _ref.read(repositoryProvider);
      final (customers, suppliers) = await (
        repo.customers(),
        repo.suppliers(),
      ).wait;
      final items = [
        for (final c in customers)
          if (c.balance.isPositive && c.dueDate != null)
            DueReminder(
              kind: DueKind.customer,
              id: c.id,
              name: c.name,
              amount: c.balance.format(),
              dueDate: c.dueDate!,
            ),
        for (final s in suppliers)
          if (s.payable.isPositive && s.dueDate != null)
            DueReminder(
              kind: DueKind.supplier,
              id: s.id,
              name: s.name,
              amount: s.payable.format(),
              dueDate: s.dueDate!,
            ),
      ];
      final desired = ReminderScheduler.compute(items: items, now: clock.now());
      final lock = _ref.read(appLockProvider);
      final behindPin = !lock.ready || (lock.enabled && lock.locked);
      if (desired.isNotEmpty &&
          !behindPin &&
          !await store.askedNotificationPermission()) {
        await store.markNotificationPermissionAsked();
        if (await _explain()) {
          await gw.requestPermission();
        } else {
          // "Not now" turns reminders off; the Settings switch asks again.
          await _ref.read(remindersEnabledProvider.notifier).declined();
          await reconcileNotifications(gw, const []);
          return;
        }
      }
      await reconcileNotifications(gw, desired);
    } catch (_) {
      // Offline or no plugin: keep what is scheduled; the next sync retries.
    }
  }

  /// Says what the notifications are for before the system prompt, which
  /// cannot explain itself. True when the shopkeeper wants them.
  Future<bool> _explain() async {
    final context = _ref
        .read(routerProvider)
        .routerDelegate
        .navigatorKey
        .currentContext;
    if (context == null || !context.mounted) return true;
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        key: const Key('reminders.explain'),
        icon: const Icon(Icons.notifications_active_outlined),
        title: const Text('Get payment reminders?'),
        content: const Text(
          'Kada Ledger can remind you on the morning a customer or supplier '
          'payment is due, and once a day about overdue customers.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Not now'),
          ),
          FilledButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Turn on'),
          ),
        ],
      ),
    );
    return yes ?? false;
  }

  /// On sign-out: nothing about this shop should keep popping up.
  Future<void> clear() async {
    _debounce?.cancel();
    try {
      await _ref.read(notificationGatewayProvider).cancelAll();
    } catch (_) {}
  }
}

final reminderSyncProvider = Provider<ReminderSync>((ref) => ReminderSync(ref));
