import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../core/widgets/premium.dart';
import '../../app/theme.dart';
import '../../core/app_lock.dart';
import '../../core/widgets/states.dart';
import 'pin_pad.dart';

/// Settings › Security: app lock on/off, Face ID / fingerprint, lock delay, change PIN.
class AppLockSettingsSection extends ConsumerWidget {
  const AppLockSettingsSection({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final lock = ref.watch(appLockProvider);
    final ctrl = ref.read(appLockProvider.notifier);
    if (!lock.ready) return const SizedBox.shrink();
    return Column(
      children: [
        SwitchListTile(
          key: const Key('settings.lock'),
          secondary: const IconTile(Icons.lock_outline_rounded),
          title: const Text('App lock'),
          subtitle: Text(
            lock.enabled
                ? 'PIN required to open the app'
                : 'Ask for a PIN when the app opens',
          ),
          value: lock.enabled,
          onChanged: (on) async {
            if (on) {
              final ok = await Navigator.of(context).push<bool>(
                MaterialPageRoute(builder: (_) => const PinSetupPage()),
              );
              if (ok == true && context.mounted) {
                showSnack(context, 'App lock is on');
              }
            } else {
              final pin = await askCurrentPin(
                context,
                ref,
                title: 'Enter your PIN to turn off app lock',
              );
              if (pin != null && await ctrl.disable(pin) && context.mounted) {
                showSnack(context, 'App lock is off');
              }
            }
          },
        ),
        if (lock.enabled) ...[
          if (lock.biometricAvailable)
            SwitchListTile(
              key: const Key('settings.biometric'),
              secondary: const IconTile(Icons.face_retouching_natural_rounded),
              title: const Text('Unlock with Face ID / fingerprint'),
              value: lock.biometric,
              onChanged: (v) => ctrl.setBiometric(v),
            ),
          ListTile(
            leading: const IconTile(Icons.timer_outlined),
            title: const Text('Lock when I leave the app'),
            subtitle: Text(lock.delay.label),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () async {
              final d = await showGlassSheet<LockDelay>(
                context: context,
                showDragHandle: true,
                builder: (ctx) => SafeArea(
                  child: RadioGroup<LockDelay>(
                    groupValue: lock.delay,
                    onChanged: (v) => Navigator.pop(ctx, v),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        for (final d in LockDelay.values)
                          RadioListTile<LockDelay>(
                            value: d,
                            title: Text(d.label),
                          ),
                      ],
                    ),
                  ),
                ),
              );
              if (d != null) await ctrl.setDelay(d);
            },
          ),
          ListTile(
            leading: const IconTile(Icons.pin_outlined),
            title: const Text('Change PIN'),
            trailing: const Icon(Icons.chevron_right_rounded),
            onTap: () async {
              final current = await askCurrentPin(
                context,
                ref,
                title: 'Enter your current PIN',
              );
              if (current == null || !context.mounted) return;
              final ok = await Navigator.of(context).push<bool>(
                MaterialPageRoute(
                  builder: (_) => const PinSetupPage(change: true),
                ),
              );
              if (ok == true && context.mounted) {
                showSnack(context, 'PIN changed');
              }
            },
          ),
        ],
      ],
    );
  }
}

/// Asks for the current PIN in a sheet; returns it when correct, null if cancelled.
Future<String?> askCurrentPin(
  BuildContext context,
  WidgetRef ref, {
  required String title,
}) => showGlassSheet<String>(
  context: context,
  isScrollControlled: true,
  showDragHandle: true,
  useSafeArea: true,
  builder: (ctx) => Padding(
    padding: const EdgeInsets.fromLTRB(Space.l, 0, Space.l, Space.xl),
    child: PinPad(
      title: title,
      onSubmit: (pin) async {
        if (await ref.read(appLockProvider.notifier).checkPin(pin)) {
          if (ctx.mounted) Navigator.pop(ctx, pin);
          return null;
        }
        return 'Wrong PIN';
      },
    ),
  ),
);

/// Choose a new 4–6 digit PIN, entered twice.
class PinSetupPage extends ConsumerStatefulWidget {
  const PinSetupPage({super.key, this.change = false});
  final bool change;
  @override
  ConsumerState<PinSetupPage> createState() => _PinSetupPageState();
}

class _PinSetupPageState extends ConsumerState<PinSetupPage> {
  String? _first;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      appBar: AppBar(
        title: Text(widget.change ? 'Change PIN' : 'Set up app lock'),
      ),
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.all(Space.xl),
            child: PinPad(
              key: ValueKey(_first == null),
              title: _first == null
                  ? 'Choose a 4–6 digit PIN'
                  : 'Enter the PIN again',
              subtitle: _first == null
                  ? 'You’ll need it to open Kada Ledger. If you forget it, sign in again with your password.'
                  : null,
              onSubmit: (pin) async {
                if (_first == null) {
                  if (RegExp(r'^(\d)\1+$').hasMatch(pin) ||
                      '0123456789'.contains(pin) ||
                      '9876543210'.contains(pin)) {
                    return 'Too easy to guess — avoid repeated or sequential digits';
                  }
                  setState(() => _first = pin);
                  return null;
                }
                if (pin != _first) {
                  setState(() => _first = null);
                  return 'PINs didn’t match — start again';
                }
                await ref.read(appLockProvider.notifier).setPin(pin);
                if (context.mounted) Navigator.pop(context, true);
                return null;
              },
            ),
          ),
        ),
      ),
    );
  }
}
