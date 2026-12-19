import 'dart:convert';
import 'dart:math';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:local_auth/local_auth.dart';

/// PIN hashing: PBKDF2-HMAC-SHA256 with a random 16-byte salt.
/// The PIN itself is never stored; the hash lives in the Keychain/Keystore.
class PinHasher {
  static const iterations = 20000;

  static bool isValidPin(String pin) => RegExp(r'^\d{4,6}$').hasMatch(pin);

  static String newSalt([Random? random]) {
    final r = random ?? Random.secure();
    return base64Encode(List<int>.generate(16, (_) => r.nextInt(256)));
  }

  static String hash(String pin, String salt, {int rounds = iterations}) {
    final hmac = Hmac(sha256, utf8.encode(pin));
    final block = Uint8List.fromList([...base64Decode(salt), 0, 0, 0, 1]);
    var u = hmac.convert(block).bytes;
    final t = List<int>.from(u);
    for (var i = 1; i < rounds; i++) {
      u = hmac.convert(u).bytes;
      for (var j = 0; j < t.length; j++) {
        t[j] ^= u[j];
      }
    }
    return base64Encode(t);
  }

  /// Constant-time comparison.
  static bool verify(
    String pin,
    String salt,
    String expected, {
    int rounds = iterations,
  }) {
    final a = utf8.encode(hash(pin, salt, rounds: rounds));
    final b = utf8.encode(expected);
    if (a.length != b.length) return false;
    var diff = 0;
    for (var i = 0; i < a.length; i++) {
      diff |= a[i] ^ b[i];
    }
    return diff == 0;
  }
}

/// Wrong-PIN cooldown: the first 4 mistakes are free, the 5th waits 30 s,
/// each further mistake doubles the wait, capped at one hour.
class LockoutPolicy {
  static const freeAttempts = 4;

  static Duration cooldownAfter(int failures) {
    if (failures <= freeAttempts) return Duration.zero;
    final seconds = 30 * pow(2, failures - freeAttempts - 1);
    return Duration(seconds: min(seconds.toInt(), 3600));
  }
}

enum LockDelay {
  immediately(Duration.zero, 'Immediately'),
  oneMinute(Duration(minutes: 1), 'After 1 minute'),
  fiveMinutes(Duration(minutes: 5), 'After 5 minutes');

  const LockDelay(this.duration, this.label);
  final Duration duration;
  final String label;
}

@immutable
class LockState {
  const LockState({
    this.ready = false,
    this.enabled = false,
    this.biometric = false,
    this.biometricAvailable = false,
    this.delay = LockDelay.immediately,
    this.locked = false,
    this.failures = 0,
    this.lockedUntil,
  });

  final bool ready;
  final bool enabled;
  final bool biometric;
  final bool biometricAvailable;
  final LockDelay delay;
  final bool locked;
  final int failures;
  final DateTime? lockedUntil;

  Duration? cooldownLeft([DateTime? now]) {
    if (lockedUntil == null) return null;
    final left = lockedUntil!.difference(now ?? DateTime.now());
    return left.isNegative ? null : left;
  }

  LockState copyWith({
    bool? ready,
    bool? enabled,
    bool? biometric,
    bool? biometricAvailable,
    LockDelay? delay,
    bool? locked,
    int? failures,
    DateTime? lockedUntil,
    bool clearUntil = false,
  }) => LockState(
    ready: ready ?? this.ready,
    enabled: enabled ?? this.enabled,
    biometric: biometric ?? this.biometric,
    biometricAvailable: biometricAvailable ?? this.biometricAvailable,
    delay: delay ?? this.delay,
    locked: locked ?? this.locked,
    failures: failures ?? this.failures,
    lockedUntil: clearUntil ? null : (lockedUntil ?? this.lockedUntil),
  );
}

/// Persists lock settings and counters in the Keychain/Keystore.
class LockStore {
  LockStore([FlutterSecureStorage? s]) : _s = s ?? const FlutterSecureStorage();
  final FlutterSecureStorage _s;
  static const _hash = 'kada.lock.hash',
      _salt = 'kada.lock.salt',
      _bio = 'kada.lock.bio',
      _delay = 'kada.lock.delay';
  static const _fails = 'kada.lock.fails', _until = 'kada.lock.until';

  Future<Map<String, String?>> readAll() async => {
    'hash': await _s.read(key: _hash),
    'salt': await _s.read(key: _salt),
    'bio': await _s.read(key: _bio),
    'delay': await _s.read(key: _delay),
    'fails': await _s.read(key: _fails),
    'until': await _s.read(key: _until),
  };
  Future<void> writePin(String hash, String salt) async {
    await _s.write(key: _salt, value: salt);
    await _s.write(key: _hash, value: hash);
  }

  Future<void> writeBio(bool v) => _s.write(key: _bio, value: '$v');
  Future<void> writeDelay(LockDelay d) => _s.write(key: _delay, value: d.name);
  Future<void> writeFailures(int n, DateTime? until) async {
    await _s.write(key: _fails, value: '$n');
    if (until == null) {
      await _s.delete(key: _until);
    } else {
      await _s.write(key: _until, value: until.toIso8601String());
    }
  }

  Future<void> clear() async {
    for (final k in [_hash, _salt, _bio, _delay, _fails, _until]) {
      await _s.delete(key: k);
    }
  }
}

final lockStoreProvider = Provider<LockStore>((ref) => LockStore());
final localAuthProvider = Provider<LocalAuthentication>(
  (ref) => LocalAuthentication(),
);

enum UnlockResult { ok, wrong, coolingDown }

class AppLockController extends Notifier<LockState> {
  String? _hash, _salt;

  @override
  LockState build() {
    _load();
    return const LockState();
  }

  LockStore get _store => ref.read(lockStoreProvider);

  Future<void> _load() async {
    final m = await _store.readAll();
    if (!ref.mounted) return;
    _hash = m['hash'];
    _salt = m['salt'];
    final enabled = _hash != null && _salt != null;
    state = LockState(
      ready: true,
      enabled: enabled,
      biometric: enabled && m['bio'] == 'true',
      delay:
          LockDelay.values.where((d) => d.name == m['delay']).firstOrNull ??
          LockDelay.immediately,
      locked: enabled, // cold start: locked until unlocked
      failures: int.tryParse(m['fails'] ?? '') ?? 0,
      lockedUntil: DateTime.tryParse(m['until'] ?? ''),
    );
    // Optional hardware discovery must not hold the entire UI behind its
    // startup cover. Authentication itself still checks the device's result.
    var bioAvailable = false;
    try {
      final auth = ref.read(localAuthProvider);
      bioAvailable =
          await auth.isDeviceSupported() &&
          (await auth.getAvailableBiometrics()).isNotEmpty;
    } catch (_) {}
    if (ref.mounted) {
      state = state.copyWith(
        biometric: state.biometric && bioAvailable,
        biometricAvailable: bioAvailable,
      );
    }
  }

  /// Turn the lock on (or change the PIN).
  Future<void> setPin(String pin) async {
    if (!PinHasher.isValidPin(pin)) {
      throw ArgumentError('PIN must be 4 to 6 digits');
    }
    final salt = PinHasher.newSalt();
    final hash = await compute(_hashIsolate, [pin, salt]);
    await _store.writePin(hash, salt);
    await _store.writeFailures(0, null);
    _hash = hash;
    _salt = salt;
    state = state.copyWith(
      enabled: true,
      locked: false,
      failures: 0,
      clearUntil: true,
    );
  }

  Future<bool> checkPin(String pin) async =>
      _hash != null &&
      _salt != null &&
      await compute(_verifyIsolate, [pin, _salt!, _hash!]);

  Future<UnlockResult> unlockWithPin(String pin) async {
    if (state.cooldownLeft() != null) return UnlockResult.coolingDown;
    if (await checkPin(pin)) {
      await _store.writeFailures(0, null);
      state = state.copyWith(locked: false, failures: 0, clearUntil: true);
      return UnlockResult.ok;
    }
    final failures = state.failures + 1;
    final wait = LockoutPolicy.cooldownAfter(failures);
    final until = wait == Duration.zero ? null : DateTime.now().add(wait);
    await _store.writeFailures(failures, until);
    state = state.copyWith(
      failures: failures,
      lockedUntil: until,
      clearUntil: until == null,
    );
    return until == null ? UnlockResult.wrong : UnlockResult.coolingDown;
  }

  Future<bool> unlockWithBiometrics() async {
    if (!state.biometric || state.cooldownLeft() != null) return false;
    try {
      final ok = await ref
          .read(localAuthProvider)
          .authenticate(
            localizedReason: 'Unlock Kada Ledger',
            biometricOnly: true,
            persistAcrossBackgrounding: true,
          );
      if (ok) {
        await _store.writeFailures(0, null);
        state = state.copyWith(locked: false, failures: 0, clearUntil: true);
      }
      return ok;
    } catch (_) {
      return false;
    }
  }

  Future<void> setBiometric(bool on) async {
    if (on && !state.biometricAvailable) return;
    await _store.writeBio(on);
    state = state.copyWith(biometric: on);
  }

  Future<void> setDelay(LockDelay d) async {
    await _store.writeDelay(d);
    state = state.copyWith(delay: d);
  }

  /// Turn the lock off — requires the current PIN.
  Future<bool> disable(String pin) async {
    if (!await checkPin(pin)) return false;
    await reset();
    return true;
  }

  /// Clears the lock entirely (also used on sign-out / "forgot PIN").
  Future<void> reset() async {
    await _store.clear();
    _hash = null;
    _salt = null;
    state = state.copyWith(
      enabled: false,
      biometric: false,
      locked: false,
      failures: 0,
      clearUntil: true,
      delay: LockDelay.immediately,
    );
  }

  void lock() {
    if (state.enabled) state = state.copyWith(locked: true);
  }
}

String _hashIsolate(List<String> a) => PinHasher.hash(a[0], a[1]);
bool _verifyIsolate(List<String> a) => PinHasher.verify(a[0], a[1], a[2]);

final appLockProvider = NotifierProvider<AppLockController, LockState>(
  AppLockController.new,
);
