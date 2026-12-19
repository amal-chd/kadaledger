import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Keeps the session token in the iOS Keychain / Android Keystore.
class SessionStore {
  SessionStore([FlutterSecureStorage? storage])
    : _storage = storage ?? const FlutterSecureStorage();

  final FlutterSecureStorage _storage;
  static const _tokenKey = 'kada.session.token';
  static const _themeKey = 'kada.pref.theme';
  static const _remindersKey = 'kada.pref.reminders';
  static const _hideAmountsKey = 'kada.pref.hide_amounts';
  static const _returningKey = 'kada.pref.returning';
  static const _askedNotifyKey = 'kada.pref.notify_asked';
  static String _onboardingKey(String id) => 'kada.onboarding.$id';

  Future<String?> readToken() => _storage.read(key: _tokenKey);
  Future<void> writeToken(String token) =>
      _storage.write(key: _tokenKey, value: token);
  Future<void> clearToken() => _storage.delete(key: _tokenKey);

  Future<bool> needsOnboarding(String id) async =>
      await _storage.read(key: _onboardingKey(id)) == 'pending';
  Future<void> startOnboarding(String id) =>
      _storage.write(key: _onboardingKey(id), value: 'pending');
  Future<void> finishOnboarding(String id) =>
      _storage.delete(key: _onboardingKey(id));

  /// Whether anyone has signed in on this phone, so a signed-out shopkeeper
  /// lands on sign-in instead of the introduction.
  Future<bool> hasSignedInBefore() async =>
      await _storage.read(key: _returningKey) == '1';
  Future<void> markSignedInBefore() =>
      _storage.write(key: _returningKey, value: '1');

  Future<String?> readTheme() => _storage.read(key: _themeKey);
  Future<void> writeTheme(String mode) =>
      _storage.write(key: _themeKey, value: mode);

  /// Payment reminders are on unless the user turned them off.
  Future<bool> readReminders() async =>
      await _storage.read(key: _remindersKey) != 'off';
  Future<void> writeReminders(bool on) =>
      _storage.write(key: _remindersKey, value: on ? 'on' : 'off');

  /// Balances on Home are shown unless the user masked them.
  Future<bool> readHideAmounts() async =>
      await _storage.read(key: _hideAmountsKey) == 'on';
  Future<void> writeHideAmounts(bool on) =>
      _storage.write(key: _hideAmountsKey, value: on ? 'on' : 'off');

  /// Whether the notification permission prompt has been shown.
  Future<bool> askedNotificationPermission() async =>
      await _storage.read(key: _askedNotifyKey) == '1';
  Future<void> markNotificationPermissionAsked() =>
      _storage.write(key: _askedNotifyKey, value: '1');
}
