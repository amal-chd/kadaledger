import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/reminders.dart';
import '../../core/widgets/glass.dart';

class HomeShell extends ConsumerStatefulWidget {
  const HomeShell({super.key, required this.shell});
  final StatefulNavigationShell shell;

  @override
  ConsumerState<HomeShell> createState() => _HomeShellState();
}

class _HomeShellState extends ConsumerState<HomeShell>
    with WidgetsBindingObserver {
  StatefulNavigationShell get shell => widget.shell;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addObserver(this);
    // Payment reminders are refreshed whenever the shop is opened.
    WidgetsBinding.instance.addPostFrameCallback(
      (_) => ref.read(reminderSyncProvider).start(),
    );
  }

  @override
  void didChangeAppLifecycleState(AppLifecycleState state) {
    if (state == AppLifecycleState.resumed) {
      ref.read(reminderSyncProvider).sync();
    }
  }

  @override
  void dispose() {
    WidgetsBinding.instance.removeObserver(this);
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      // Lists scroll under the floating glass tab bar.
      extendBody: true,
      body: shell,
      bottomNavigationBar: GlassTabBar(
        selectedIndex: shell.currentIndex,
        onSelected: (i) =>
            shell.goBranch(i, initialLocation: i == shell.currentIndex),
        items: const [
          GlassTab(
            icon: Icons.space_dashboard_outlined,
            selectedIcon: Icons.space_dashboard_rounded,
            label: 'Home',
          ),
          GlassTab(
            key: Key('nav.customers'),
            icon: Icons.people_outline_rounded,
            selectedIcon: Icons.people_rounded,
            label: 'Khata',
          ),
          GlassTab(
            key: Key('nav.billing'),
            icon: Icons.receipt_outlined,
            selectedIcon: Icons.receipt_rounded,
            label: 'Billing',
          ),
          GlassTab(
            key: Key('nav.entries'),
            icon: Icons.receipt_long_outlined,
            selectedIcon: Icons.receipt_long_rounded,
            label: 'Entries',
          ),
          GlassTab(
            key: Key('nav.reports'),
            icon: Icons.insights_outlined,
            selectedIcon: Icons.insights_rounded,
            label: 'Reports',
          ),
        ],
      ),
    );
  }
}
