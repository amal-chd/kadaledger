import 'dart:io' show Platform;

import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:flutter_timezone/flutter_timezone.dart';
import 'package:timezone/data/latest_all.dart' as tzdata;
import 'package:timezone/timezone.dart' as tz;

import '../../core/notifications/reminder_scheduler.dart';
import 'notification_gateway.dart';

/// The single file that talks to flutter_local_notifications.
class FlnNotificationGateway implements NotificationGateway {
  FlnNotificationGateway();

  final _plugin = FlutterLocalNotificationsPlugin();
  Future<void>? _ready;

  static const _channel = AndroidNotificationDetails(
    'payment_reminders',
    'Payment reminders',
    channelDescription: 'Customers and suppliers with payments due',
    importance: Importance.high,
    priority: Priority.high,
  );
  static const _details = NotificationDetails(
    android: _channel,
    iOS: DarwinNotificationDetails(),
  );

  /// Sets up time zones and tap handling. [onTap] gets the route to open;
  /// it is also called once if a reminder launched the app.
  Future<void> init(void Function(String route) onTap) =>
      _ready ??= _init(onTap);

  Future<void> _init(void Function(String route) onTap) async {
    tzdata.initializeTimeZones();
    try {
      final zone = await FlutterTimezone.getLocalTimezone();
      tz.setLocalLocation(tz.getLocation(zone.identifier));
    } catch (_) {
      // Unknown zone name: keep UTC rather than fail; times drift but fire.
    }
    await _plugin.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
        // Permission is asked later, only once there is something to remind.
        iOS: DarwinInitializationSettings(
          requestAlertPermission: false,
          requestBadgePermission: false,
          requestSoundPermission: false,
        ),
      ),
      onDidReceiveNotificationResponse: (r) {
        final route = r.payload;
        if (route != null && route.startsWith('/')) onTap(route);
      },
    );
    final launch = await _plugin.getNotificationAppLaunchDetails();
    final route = launch?.notificationResponse?.payload;
    if (launch?.didNotificationLaunchApp == true &&
        route != null &&
        route.startsWith('/')) {
      onTap(route);
    }
  }

  @override
  Future<void> schedule(ScheduledNotification n) async {
    await _ready;
    final w = n.when;
    await _plugin.zonedSchedule(
      id: n.id,
      // Built from wall-clock parts in the device zone, so 9 am stays 9 am.
      scheduledDate: tz.TZDateTime(
        tz.local,
        w.year,
        w.month,
        w.day,
        w.hour,
        w.minute,
      ),
      notificationDetails: _details,
      // Inexact needs no special permission and still fires in Doze.
      androidScheduleMode: AndroidScheduleMode.inexactAllowWhileIdle,
      title: n.title,
      body: n.body,
      payload: n.payload,
    );
  }

  @override
  Future<void> cancel(int id) async {
    await _ready;
    await _plugin.cancel(id: id);
  }

  @override
  Future<void> cancelAll() async {
    await _ready;
    await _plugin.cancelAll();
  }

  @override
  Future<Set<int>> pendingIds() async {
    await _ready;
    final list = await _plugin.pendingNotificationRequests();
    return {for (final p in list) p.id};
  }

  @override
  Future<bool> requestPermission() async {
    await _ready;
    if (Platform.isIOS) {
      final ios = _plugin
          .resolvePlatformSpecificImplementation<
            IOSFlutterLocalNotificationsPlugin
          >();
      return await ios?.requestPermissions(
            alert: true,
            badge: false,
            sound: true,
          ) ??
          false;
    }
    if (Platform.isAndroid) {
      final android = _plugin
          .resolvePlatformSpecificImplementation<
            AndroidFlutterLocalNotificationsPlugin
          >();
      return await android?.requestNotificationsPermission() ?? false;
    }
    return false;
  }
}
