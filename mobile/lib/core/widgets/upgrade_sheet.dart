import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../app/theme.dart';
import 'glass.dart';

/// Explains a Kada Ledger Pro limit and offers the way to upgrade.
///
/// Shown in place of an error when the server answers `PRO_REQUIRED`.
Future<void> showUpgradeSheet(BuildContext context, String message) {
  return showGlassSheet<void>(
    context: context,
    builder: (ctx) {
      final text = Theme.of(ctx).textTheme;
      return SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(24, 8, 24, 20),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Icon(Icons.auto_awesome_rounded, size: 32),
              const SizedBox(height: Space.m),
              Text(
                'Kada Ledger Pro',
                style: text.titleLarge,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: Space.s),
              Text(
                message,
                textAlign: TextAlign.center,
                style: text.bodyMedium,
              ),
              const SizedBox(height: 20),
              FilledButton(
                key: const Key('upgrade.plans'),
                onPressed: () {
                  Navigator.pop(ctx);
                  context.push('/settings/subscription');
                },
                child: const Text('See Pro plans'),
              ),
              const SizedBox(height: Space.s),
              TextButton(
                onPressed: () => Navigator.pop(ctx),
                child: const Text('Not now'),
              ),
            ],
          ),
        ),
      );
    },
  );
}
