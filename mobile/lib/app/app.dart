import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../features/lock/lock_gate.dart';
import '../features/subscriptions/native_purchases.dart';
import 'providers.dart';
import 'router.dart';
import 'theme.dart';

class KadaLedgerApp extends ConsumerWidget {
  const KadaLedgerApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    ref.watch(nativePurchasesProvider);
    return MaterialApp.router(
      title: 'Kada Ledger',
      debugShowCheckedModeBanner: false,
      theme: buildTheme(Brightness.light),
      darkTheme: buildTheme(Brightness.dark),
      themeMode: ref.watch(themeModeProvider),
      routerConfig: ref.watch(routerProvider),
      builder: (context, child) =>
          AppLockGate(child: child ?? const SizedBox.shrink()),
    );
  }
}
