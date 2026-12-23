import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/adaptive.dart';
import '../../core/widgets/glass.dart';
import '../../data/models.dart';
import '../customers/customer_form_sheet.dart';
import '../customers/customer_picker.dart';
import '../entries/entry_sheet.dart';

/// Every place the side bar leads to. The first five are also the phone tabs.
enum AppSection {
  home(
    '/home',
    'Home',
    Icons.space_dashboard_outlined,
    Icons.space_dashboard_rounded,
  ),
  khata(
    '/customers',
    'Khata',
    Icons.people_outline_rounded,
    Icons.people_rounded,
  ),
  billing('/billing', 'Billing', Icons.receipt_outlined, Icons.receipt_rounded),
  entries(
    '/entries',
    'Entries',
    Icons.receipt_long_outlined,
    Icons.receipt_long_rounded,
  ),
  reports(
    '/reports',
    'Reports',
    Icons.insights_outlined,
    Icons.insights_rounded,
  ),
  collections(
    '/collections',
    'Collections',
    Icons.event_available_outlined,
    Icons.event_available_rounded,
  ),
  expenses(
    '/expenses',
    'Expenses',
    Icons.account_balance_wallet_outlined,
    Icons.account_balance_wallet_rounded,
  ),
  settings(
    '/settings',
    'Settings',
    Icons.settings_outlined,
    Icons.settings_rounded,
  );

  const AppSection(this.path, this.label, this.icon, this.selectedIcon);
  final String path;
  final String label;
  final IconData icon;
  final IconData selectedIcon;

  bool get isTab => index <= reports.index;
  static List<AppSection> get tabs => values.where((s) => s.isTab).toList();
}

/// Puts a page beside the side bar on wide windows. On phones it is the page.
class AppFrame extends ConsumerWidget {
  const AppFrame({
    super.key,
    required this.section,
    required this.child,
    this.pushed = true,
    this.maxWidth = 720,
    this.onTab,
  });
  final AppSection section;
  final Widget child;

  /// A page opened over the tabs, rather than a tab itself.
  final bool pushed;
  final double maxWidth;
  final ValueChanged<AppSection>? onTab;

  void _go(BuildContext context, AppSection to) {
    if (to.isTab) {
      onTab == null ? context.go(to.path) : onTab!(to);
    } else if (pushed) {
      final here = GoRouterState.of(context).matchedLocation == to.path;
      if (!here) context.pushReplacement(to.path);
    } else {
      context.push(to.path);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final size = WindowSize.of(context);
    final side = size.hasSideNav;
    // The same tree either way, so folding or rotating keeps what was typed.
    return Material(
      color: Theme.of(context).colorScheme.surface,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (side)
            _SideBar(
              key: const ValueKey('side'),
              section: section,
              wide: size == WindowSize.large,
              onSelected: (to) => _go(context, to),
            ),
          Expanded(
            key: const ValueKey('page'),
            // Its own semantics box: a route barrier inside the page blocks
            // only what came before it in this box, not the side bar.
            child: Semantics(
              container: true,
              explicitChildNodes: true,
              child: MediaQuery.removePadding(
                context: context,
                removeLeft: side,
                child: pushed ? PageWidth(max: maxWidth, child: child) : child,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SideBar extends ConsumerWidget {
  const _SideBar({
    super.key,
    required this.section,
    required this.wide,
    required this.onSelected,
  });
  final AppSection section;
  final bool wide;
  final ValueChanged<AppSection> onSelected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final name = ref.watch(authProvider).value?.businessName ?? 'Kada Ledger';
    final overdue =
        ref.watch(dashboardProvider).value?.customerSummary?.overdueCount ?? 0;
    final short = MediaQuery.sizeOf(context).height < 560;
    Widget item(AppSection to) => _SideItem(
      to,
      selected: to == section,
      wide: wide,
      short: short,
      count: to == AppSection.collections ? overdue : 0,
      onTap: () => onSelected(to),
    );
    final gap = SizedBox(height: short ? Space.s : Space.l);
    return Semantics(
      container: true,
      explicitChildNodes: true,
      label: 'Main menu',
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: BorderDirectional(end: BorderSide(color: s.hairline)),
        ),
        child: SafeArea(
          right: false,
          child: SizedBox(
            width: wide ? 248 : 92,
            child: LayoutBuilder(
              builder: (_, box) => SingleChildScrollView(
                padding: EdgeInsets.symmetric(
                  horizontal: wide ? Space.l : Space.s,
                  vertical: short ? Space.s : Space.l,
                ),
                child: ConstrainedBox(
                  constraints: BoxConstraints(
                    minHeight: box.maxHeight - (short ? Space.s : Space.l) * 2,
                  ),
                  child: IntrinsicHeight(
                    child: Column(
                      crossAxisAlignment: wide
                          ? CrossAxisAlignment.stretch
                          : CrossAxisAlignment.center,
                      children: [
                        if (wide)
                          Padding(
                            padding: const EdgeInsets.symmetric(
                              horizontal: Space.xs,
                            ),
                            child: Row(
                              children: [
                                ShopMark(name),
                                const SizedBox(width: Space.m),
                                Expanded(
                                  child: Text(
                                    name,
                                    maxLines: 2,
                                    overflow: TextOverflow.ellipsis,
                                    style: t.textTheme.titleMedium?.copyWith(
                                      fontWeight: FontWeight.w700,
                                      height: 1.15,
                                    ),
                                  ),
                                ),
                              ],
                            ),
                          )
                        else if (!short)
                          ShopMark(name),
                        if (wide || !short) gap,
                        _NewButton(wide: wide),
                        gap,
                        for (final to in AppSection.tabs) item(to),
                        Padding(
                          padding: const EdgeInsets.symmetric(
                            vertical: Space.s,
                            horizontal: Space.m,
                          ),
                          child: Divider(color: s.hairline),
                        ),
                        item(AppSection.collections),
                        item(AppSection.expenses),
                        const Spacer(),
                        item(AppSection.settings),
                      ],
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

class _SideItem extends StatelessWidget {
  const _SideItem(
    this.to, {
    required this.selected,
    required this.wide,
    required this.short,
    required this.count,
    required this.onTap,
  });
  final AppSection to;
  final bool selected, wide, short;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final color = selected ? s.primary : s.onSurface.withValues(alpha: 0.74);
    final icon = Icon(
      selected ? to.selectedIcon : to.icon,
      size: 23,
      color: color,
    );
    final text = Text(
      to.label,
      maxLines: 1,
      softWrap: false,
      overflow: TextOverflow.fade,
      style: TextStyle(
        fontSize: wide ? 15 : 11.5,
        fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
        color: selected && wide ? s.onSurface : color,
      ),
    );
    final radius = BorderRadius.circular(Corner.control);
    return Semantics(
      key: Key('side.${to.name}'),
      button: true,
      selected: selected,
      label: count > 0 ? '${to.label}, $count overdue' : to.label,
      excludeSemantics: true,
      child: Padding(
        padding: EdgeInsets.only(bottom: wide ? 2 : Space.xs),
        child: Material(
          color: selected
              ? s.primary.withValues(alpha: 0.12)
              : Colors.transparent,
          borderRadius: radius,
          child: InkWell(
            onTap: onTap,
            borderRadius: radius,
            child: Padding(
              padding: EdgeInsets.symmetric(
                horizontal: wide ? Space.m : 0,
                vertical: wide ? 11 : (short ? 5 : 8),
              ),
              child: wide
                  ? Row(
                      children: [
                        icon,
                        const SizedBox(width: Space.m),
                        Expanded(child: text),
                        if (count > 0)
                          Text(
                            '$count',
                            style: t.textTheme.labelLarge?.copyWith(
                              color: s.creditColor,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                      ],
                    )
                  : SizedBox(
                      width: 76,
                      child: Column(
                        children: [
                          Badge(
                            isLabelVisible: count > 0,
                            backgroundColor: s.creditColor,
                            textColor: s.onLedger,
                            label: Text('$count'),
                            child: icon,
                          ),
                          const SizedBox(height: 3),
                          MediaQuery.withClampedTextScaling(
                            maxScaleFactor: 1.2,
                            child: text,
                          ),
                        ],
                      ),
                    ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Record something from wherever you are.
class _NewButton extends StatelessWidget {
  const _NewButton({required this.wide});
  final bool wide;

  Future<void> _entry(BuildContext context, EntryType type) async {
    final c = await pickCustomer(context);
    if (c != null && context.mounted) {
      await showEntrySheet(context, customer: c, type: type);
    }
  }

  Future<void> _customer(BuildContext context) async {
    final id = await showCustomerForm(context);
    if (id != null && context.mounted) context.push('/customers/$id');
  }

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    MenuItemButton item(
      IconData icon,
      String label,
      VoidCallback onTap, [
      Color? color,
    ]) => MenuItemButton(
      style: MenuItemButton.styleFrom(
        minimumSize: const Size(216, 50),
        padding: const EdgeInsets.symmetric(horizontal: Space.l),
      ),
      leadingIcon: Icon(icon, color: color ?? s.onSurface, size: 21),
      onPressed: onTap,
      child: Text(
        label,
        style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
      ),
    );
    return MenuAnchor(
      alignmentOffset: const Offset(0, 6),
      style: MenuStyle(
        backgroundColor: WidgetStatePropertyAll(
          Theme.of(context).popupMenuTheme.color,
        ),
        surfaceTintColor: const WidgetStatePropertyAll(Colors.transparent),
        elevation: const WidgetStatePropertyAll(10),
        padding: const WidgetStatePropertyAll(
          EdgeInsets.symmetric(vertical: Space.s),
        ),
        shape: WidgetStatePropertyAll(
          RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
        ),
      ),
      menuChildren: [
        item(
          Icons.north_east_rounded,
          'Credit given',
          () => _entry(context, EntryType.credit),
          s.creditColor,
        ),
        item(
          Icons.south_west_rounded,
          'Payment received',
          () => _entry(context, EntryType.payment),
          s.paymentColor,
        ),
        item(
          Icons.receipt_long_rounded,
          'Invoice',
          () => context.push('/invoices/new'),
        ),
        item(
          Icons.person_add_alt_1_rounded,
          'Customer',
          () => _customer(context),
        ),
      ],
      builder: (_, menu, _) {
        void toggle() => menu.isOpen ? menu.close() : menu.open();
        final style = FilledButton.styleFrom(
          backgroundColor: s.strong,
          foregroundColor: s.onStrong,
          minimumSize: Size(wide ? 0 : 56, 50),
          padding: EdgeInsets.zero,
        );
        return Tooltip(
          message: wide ? '' : 'New',
          child: FilledButton(
            key: const Key('side.new'),
            style: style,
            onPressed: toggle,
            child: wide
                ? const Row(
                    mainAxisAlignment: MainAxisAlignment.center,
                    children: [
                      Icon(Icons.add_rounded, size: 22),
                      SizedBox(width: Space.s),
                      Text('New'),
                    ],
                  )
                : const Icon(Icons.add_rounded, size: 24, semanticLabel: 'New'),
          ),
        );
      },
    );
  }
}

/// The shop's initial, standing in for a profile picture.
class ShopMark extends StatelessWidget {
  const ShopMark(this.name, {super.key});
  final String name;

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: Container(
      width: 44,
      height: 44,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        color: KadaColors.brand,
        borderRadius: BorderRadius.circular(15),
      ),
      child: Text(
        name.trim().isEmpty ? 'K' : name.trim().characters.first.toUpperCase(),
        textScaler: TextScaler.noScaling,
        style: const TextStyle(
          color: Colors.white,
          fontSize: 19,
          fontWeight: FontWeight.w800,
        ),
      ),
    ),
  );
}

/// The phone's bottom bar for the main tabs.
class PhoneTabs extends StatelessWidget {
  const PhoneTabs({super.key, required this.current, required this.onSelected});
  final int current;
  final ValueChanged<int> onSelected;

  @override
  Widget build(BuildContext context) => GlassTabBar(
    selectedIndex: current,
    onSelected: onSelected,
    items: [
      for (final s in AppSection.tabs)
        GlassTab(
          key: s == AppSection.khata
              ? const Key('nav.customers')
              : s == AppSection.home
              ? null
              : Key('nav.${s.name}'),
          icon: s.icon,
          selectedIcon: s.selectedIcon,
          label: s.label,
        ),
    ],
  );
}
