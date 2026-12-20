import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/reminders.dart';
import '../../core/adaptive.dart';
import 'app_frame.dart';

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
    void go(int i) =>
        shell.goBranch(i, initialLocation: i == shell.currentIndex);
    return AppFrame(
      section: AppSection.tabs[shell.currentIndex],
      pushed: false,
      onTab: (s) => go(s.index),
      child: Scaffold(
        // Lists scroll under the floating glass tab bar.
        extendBody: true,
        body: shell,
        bottomNavigationBar: WindowSize.of(context).hasSideNav
            ? null
            : PhoneTabs(current: shell.currentIndex, onSelected: go),
      ),
    );
  }
}
