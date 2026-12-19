import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/app_lock.dart';
import 'pin_pad.dart';

/// Sits above the whole app (MaterialApp.router builder):
/// - locks on cold start and when the app returns from the background after the chosen delay;
/// - hides the screen while the app is inactive, so balances don't show in the app switcher;
/// - clears the lock when the user signs out.
class AppLockGate extends ConsumerStatefulWidget {
  const AppLockGate({super.key, required this.child});
  final Widget child;

  @override
  ConsumerState<AppLockGate> createState() => _AppLockGateState();
}

class _AppLockGateState extends ConsumerState<AppLockGate>
    with WidgetsBindingObserver {
  DateTime? _backgroundedAt;
  bool _obscured = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState s) {
    final lock = ref.read(appLockProvider);
    switch (s) {
      case AppLifecycleState.inactive:
      case AppLifecycleState.hidden:
        if (lock.enabled) setState(() => _obscured = true);
      case AppLifecycleState.paused:
        _backgroundedAt ??= DateTime.now();
      case AppLifecycleState.resumed:
        final since = _backgroundedAt;
        _backgroundedAt = null;
        if (since != null &&
            DateTime.now().difference(since) >= lock.delay.duration) {
          ref.read(appLockProvider.notifier).lock();
        }
        setState(() => _obscured = false);
      case AppLifecycleState.detached:
        break;
    }
  }

  @override
  Widget build(BuildContext context) {
    ref.listen(authProvider, (prev, next) {
      if (prev?.value != null && next.hasValue && next.value == null) {
        ref.read(appLockProvider.notifier).reset();
      }
    });
    final signedIn = ref.watch(authProvider).value != null;
    final lock = ref.watch(appLockProvider);
    final showLock = signedIn && lock.ready && lock.enabled && lock.locked;
    final cover =
        signedIn && (!lock.ready || (_obscured && lock.enabled && !showLock));
    return Stack(
      children: [
        widget.child,
        if (cover)
          Positioned.fill(
            child: ColoredBox(
              color: Theme.of(context).colorScheme.surface,
              child: const _Brand(),
            ),
          ),
        if (showLock) const Positioned.fill(child: LockScreen()),
      ],
    );
  }
}

class _Brand extends StatelessWidget {
  const _Brand();
  @override
  Widget build(BuildContext context) => Center(
    child: ClipRRect(
      borderRadius: BorderRadius.circular(18),
      child: Image.asset('assets/brand/logo.png', width: 72, height: 72),
    ),
  );
}

/// Full-screen lock: PIN pad, Face ID / fingerprint, cooldown after repeated mistakes,
/// and "Forgot PIN?" which signs out (the password is the recovery).
class LockScreen extends ConsumerStatefulWidget {
  const LockScreen({super.key});
  @override
  ConsumerState<LockScreen> createState() => _LockScreenState();
}

class _LockScreenState extends ConsumerState<LockScreen> {
  Timer? _tick;
  bool _confirmSignOut = false;

  @override
  void initState() {
    super.initState();
    _tick = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && ref.read(appLockProvider).lockedUntil != null) {
        setState(() {});
      }
    });
    WidgetsBinding.instance.addPostFrameCallback((_) => _tryBiometric());
  }

  @override
  void dispose() {
    _tick?.cancel();
    super.dispose();
  }

  Future<void> _tryBiometric() async {
    if (ref.read(appLockProvider).biometric) {
      await ref.read(appLockProvider.notifier).unlockWithBiometrics();
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final lock = ref.watch(appLockProvider);
    final wait = lock.cooldownLeft();
    final business = ref.watch(authProvider).value?.businessName;
    return Material(
      color: t.colorScheme.surface,
      child: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(Space.xl),
            child: PinPad(
              key: const Key('lock.pad'),
              enabled: wait == null,
              leading: Padding(
                padding: const EdgeInsets.only(bottom: Space.l),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(16),
                  child: Image.asset(
                    'assets/brand/logo.png',
                    width: 60,
                    height: 60,
                  ),
                ),
              ),
              title: 'Enter your PIN',
              subtitle: wait != null
                  ? 'Too many wrong PINs. Try again in ${_fmt(wait)}.'
                  : business,
              onSubmit: (pin) async {
                final r = await ref
                    .read(appLockProvider.notifier)
                    .unlockWithPin(pin);
                return switch (r) {
                  UnlockResult.ok => null,
                  UnlockResult.wrong =>
                    'Wrong PIN — ${LockoutPolicy.freeAttempts + 1 - ref.read(appLockProvider).failures} tries before a short wait',
                  UnlockResult.coolingDown => 'Wrong PIN',
                };
              },
              footer: Padding(
                padding: const EdgeInsets.only(top: Space.l),
                child: Column(
                  children: [
                    if (lock.biometric && wait == null)
                      TextButton.icon(
                        key: const Key('lock.biometric'),
                        onPressed: _tryBiometric,
                        icon: const Icon(Icons.face_retouching_natural_rounded),
                        label: const Text('Use Face ID / fingerprint'),
                      ),
                    if (!_confirmSignOut)
                      TextButton(
                        key: const Key('lock.forgot'),
                        onPressed: () => setState(() => _confirmSignOut = true),
                        child: const Text('Forgot PIN?'),
                      )
                    else ...[
                      Text(
                        'Sign out and sign back in with your password. Your records stay safe on the server.',
                        textAlign: TextAlign.center,
                        style: t.textTheme.bodySmall?.copyWith(
                          color: t.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      const SizedBox(height: Space.s),
                      Row(
                        mainAxisAlignment: MainAxisAlignment.center,
                        children: [
                          TextButton(
                            onPressed: () =>
                                setState(() => _confirmSignOut = false),
                            child: const Text('Cancel'),
                          ),
                          FilledButton.tonal(
                            key: const Key('lock.signout'),
                            // The theme makes filled buttons full-width; in a
                            // Row that overflows the screen.
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(120, 48),
                            ),
                            onPressed: () async {
                              await ref.read(appLockProvider.notifier).reset();
                              await ref.read(authProvider.notifier).signOut();
                            },
                            child: const Text('Sign out'),
                          ),
                        ],
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }

  static String _fmt(Duration d) => d.inMinutes >= 1
      ? '${d.inMinutes} min ${d.inSeconds % 60} s'
      : '${d.inSeconds} s';
}
