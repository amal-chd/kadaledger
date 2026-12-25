import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/adaptive.dart';
import '../../core/money.dart';
import '../../core/widgets/due_chip.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import '../customers/customer_form_sheet.dart';
import '../customers/customer_picker.dart';
import '../entries/entry_sheet.dart';
import '../home/app_frame.dart';

class DashboardScreen extends ConsumerWidget {
  const DashboardScreen({super.key});

  Future<void> _newEntry(BuildContext context, EntryType type) async {
    final c = await pickCustomer(context);
    if (c != null && context.mounted) {
      await showEntrySheet(context, customer: c, type: type);
    }
  }

  Future<void> _newCustomer(BuildContext context) async {
    final id = await showCustomerForm(context);
    if (id != null && context.mounted) context.push('/customers/$id');
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profile = ref.watch(authProvider).value;
    final dash = ref.watch(dashboardProvider);
    final recent = ref.watch(homeEntriesProvider);
    final summary = dash.value?.customerSummary;
    final usesLegacyDashboard = dash.value != null && summary == null;
    final customers = usesLegacyDashboard
        ? ref.watch(customersProvider).value
        : null;
    final currency = ref.watch(repositoryProvider).currency;
    final supply = ref.watch(suppliersProvider);
    final suppliers = supply.value;
    final youOwe = suppliers
        ?.where((x) => x.payable.isPositive)
        .fold(Money.zero(currency), (a, x) => a + x.payable);
    final legacyOverdue =
        (customers ?? const <Customer>[])
            .where((c) => c.due?.overdue ?? false)
            .toList()
          ..sort((a, b) => a.due!.days.compareTo(b.due!.days));
    final overdue = summary?.oldestOverdue ?? legacyOverdue;
    final split = customers?.fold<(Money, Money)>(
      (Money.zero(currency), Money.zero(currency)),
      (acc, c) => c.balance.isPositive
          ? (acc.$1 + c.balance, acc.$2)
          : (acc.$1, acc.$2 + c.balance.abs()),
    );
    // Each customer appears once: "Overdue" already covers the urgent ones.
    final listed = {for (final c in overdue.take(5)) c.id};
    final atRisk = [
      for (final c in dash.value?.atRisk ?? const <Customer>[])
        if (!listed.contains(c.id)) c,
    ];
    final hidden = ref.watch(hideAmountsProvider);
    final t = Theme.of(context);
    final side = WindowSize.of(context).hasSideNav;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: 72,
        titleSpacing: Space.l,
        title: Row(
          children: [
            if (!side) ...[
              ShopMark(profile?.businessName ?? 'Kada Ledger'),
              const SizedBox(width: Space.m),
            ],
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    _greeting(),
                    style: t.textTheme.labelMedium?.copyWith(
                      color: t.colorScheme.onSurfaceVariant,
                    ),
                  ),
                  Text(
                    profile?.businessName ?? 'Kada Ledger',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
        actions: side
            ? null
            : [
                IconButton(
                  key: const Key('home.settings'),
                  tooltip: 'Settings',
                  style: IconButton.styleFrom(
                    backgroundColor: t.colorScheme.field,
                    minimumSize: const Size(44, 44),
                  ),
                  icon: const Icon(Icons.settings_outlined, size: 22),
                  onPressed: () => context.push('/settings'),
                ),
                const SizedBox(width: Space.m),
              ],
      ),
      body: AsyncBody<Dashboard>(
        value: dash,
        loading: const SkeletonList(header: true, rows: 4),
        onRetry: () {
          ref.invalidate(dashboardProvider);
          ref.invalidate(homeEntriesProvider);
          if (usesLegacyDashboard) ref.invalidate(customersProvider);
          ref.invalidate(suppliersProvider);
        },
        data: (d) => RefreshIndicator(
          onRefresh: () async {
            ref.invalidate(homeEntriesProvider);
            if (usesLegacyDashboard) ref.invalidate(customersProvider);
            ref.invalidate(suppliersProvider);
            final _ = await ref.refresh(dashboardProvider.future);
          },
          child: ListView(
            // Clear the floating tab bar (passed down as bottom padding).
            padding: EdgeInsets.only(
              bottom: Space.xxl + MediaQuery.paddingOf(context).bottom,
            ),
            children: [
              // Phones read in one line: money, work to do, then entries.
              LayoutBuilder(
                builder: (context, box) {
                  final wide = box.maxWidth >= 760;
                  final money = <Widget>[
                    Padding(
                      padding: const EdgeInsets.fromLTRB(
                        Space.l,
                        Space.xs,
                        Space.l,
                        Space.l,
                      ),
                      child: _Hero(
                        d,
                        toCollect:
                            summary?.receivable ?? split?.$1 ?? d.outstanding,
                        advances: summary?.advances ?? split?.$2,
                        owing:
                            summary?.owingCount ??
                            customers
                                ?.where((c) => c.balance.isPositive)
                                .length,
                        hidden: hidden,
                        onToggle: () =>
                            ref.read(hideAmountsProvider.notifier).toggle(),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: Space.s),
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(
                            child: RoundAction(
                              key: const Key('home.credit'),
                              icon: Icons.north_east_rounded,
                              label: 'Credit',
                              color: t.colorScheme.creditColor,
                              onTap: () => _newEntry(context, EntryType.credit),
                            ),
                          ),
                          Expanded(
                            child: RoundAction(
                              key: const Key('home.payment'),
                              icon: Icons.south_west_rounded,
                              label: 'Payment',
                              color: t.colorScheme.paymentColor,
                              onTap: () =>
                                  _newEntry(context, EntryType.payment),
                            ),
                          ),
                          Expanded(
                            child: RoundAction(
                              icon: Icons.person_add_alt_1_rounded,
                              label: 'Customer',
                              onTap: () => _newCustomer(context),
                            ),
                          ),
                          Expanded(
                            child: RoundAction(
                              key: const Key('home.invoice'),
                              icon: Icons.receipt_long_rounded,
                              label: 'Invoice',
                              onTap: () => context.push('/invoices/new'),
                            ),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: Space.l),
                    _Week(hidden: hidden),
                  ];
                  final todo = <Widget>[
                    Panel(
                      children: [
                        ListTile(
                          key: const Key('home.collections'),
                          onTap: () => context.push('/collections'),
                          leading: IconTile(
                            Icons.event_available_rounded,
                            color: t.colorScheme.primary,
                          ),
                          title: const Text('Collections'),
                          subtitle: Text(
                            (summary?.overdueCount ?? overdue.length) == 0
                                ? 'Nobody is overdue'
                                : '${summary?.overdueCount ?? overdue.length} overdue',
                          ),
                          trailing: const Icon(Icons.chevron_right_rounded),
                        ),
                        if (supply.hasError)
                          ListTile(
                            title: const Text('Supplier balances unavailable'),
                            trailing: IconButton(
                              tooltip: 'Retry supplier balances',
                              icon: const Icon(Icons.refresh),
                              onPressed: () =>
                                  ref.invalidate(suppliersProvider),
                            ),
                          )
                        else if (youOwe != null && youOwe.isPositive)
                          ListTile(
                            onTap: () => context.go('/customers'),
                            leading: IconTile(
                              Icons.local_shipping_rounded,
                              color: t.colorScheme.warningColor,
                            ),
                            title: const Text('You owe suppliers'),
                            trailing: MoneyText(
                              youOwe,
                              hidden: hidden,
                              color: t.colorScheme.warningColor,
                              style: t.textTheme.titleMedium?.copyWith(
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ListTile(
                          key: const Key('home.expenses'),
                          onTap: () => context.push('/expenses'),
                          leading: const IconTile(
                            Icons.account_balance_wallet_rounded,
                          ),
                          title: const Text('Expenses'),
                          subtitle: const Text(
                            'Rent, salaries, bills and more',
                          ),
                          trailing: const Icon(Icons.chevron_right_rounded),
                        ),
                      ],
                    ),
                    if (overdue.isNotEmpty) ...[
                      SectionHeader(
                        'Overdue',
                        trailing: _Count(
                          summary?.overdueCount ?? overdue.length,
                        ),
                      ),
                      Panel(
                        children: [
                          for (final c in overdue.take(5))
                            _PersonTile(
                              c,
                              hidden: hidden,
                              subtitle: c.due == null
                                  ? null
                                  : Align(
                                      alignment: Alignment.centerLeft,
                                      child: DueChip(c.due!),
                                    ),
                            ),
                        ],
                      ),
                    ],
                    if (atRisk.isNotEmpty) ...[
                      SectionHeader(
                        'Needs attention',
                        trailing: _Count(atRisk.length),
                      ),
                      Panel(
                        children: [
                          for (final c in atRisk.take(5))
                            _PersonTile(
                              c,
                              hidden: hidden,
                              subtitle: Text(
                                c.isOverLimit && hidden
                                    ? 'Over credit limit'
                                    : c.isOverLimit
                                    ? 'Over credit limit of ${c.creditLimit!.format()}'
                                    : 'High balance',
                              ),
                            ),
                        ],
                      ),
                    ],
                  ];
                  final fresh =
                      d.totalEntries == 0 && (recent.value?.isEmpty ?? false);
                  final latest = fresh
                      ? <Widget>[
                          _FirstSteps(
                            hasCustomer: d.totalCustomers > 0,
                            upi: profile?.currency == 'INR'
                                ? (profile?.upiId ?? '')
                                : null,
                            onCustomer: () => _newCustomer(context),
                            onCredit: () =>
                                _newEntry(context, EntryType.credit),
                          ),
                        ]
                      : <Widget>[
                          SectionHeader(
                            'Latest entries',
                            trailing: TextButton(
                              // Line the text up with the amounts below; keep a 44pt target.
                              style: TextButton.styleFrom(
                                padding: const EdgeInsets.only(left: Space.m),
                                minimumSize: const Size(44, 44),
                                alignment: Alignment.centerRight,
                              ),
                              onPressed: () => context.go('/entries'),
                              child: const Text('See all'),
                            ),
                          ),
                          recent.when(
                            loading: () => const Padding(
                              padding: EdgeInsets.all(Space.xl),
                              child: Center(child: CircularProgressIndicator()),
                            ),
                            error: (e, _) => Padding(
                              padding: const EdgeInsets.all(Space.l),
                              child: Text(
                                "Couldn't load entries. Pull down to retry.",
                                style: TextStyle(color: t.colorScheme.error),
                              ),
                            ),
                            data: (list) => list.isEmpty
                                ? const Padding(
                                    padding: EdgeInsets.all(Space.xl),
                                    child: EmptyState(
                                      icon: Icons.receipt_long_outlined,
                                      title: 'No entries yet',
                                      body:
                                          'Credits and payments you record show up here.',
                                    ),
                                  )
                                : Panel(
                                    children: [
                                      for (final e in list.take(6))
                                        EntryTile(
                                          entry: e,
                                          showDay: true,
                                          hideAmount: hidden,
                                          onTap: e.customerId.isEmpty
                                              ? null
                                              : () => context.push(
                                                  '/customers/${e.customerId}',
                                                ),
                                        ),
                                    ],
                                  ),
                          ),
                        ];
                  return Center(
                    child: ConstrainedBox(
                      constraints: BoxConstraints(maxWidth: wide ? 1240 : 720),
                      child: wide
                          ? TwoColumns(
                              first: [...money, ...latest],
                              second: todo,
                            )
                          : Column(
                              crossAxisAlignment: CrossAxisAlignment.stretch,
                              children: [...money, ...todo, ...latest],
                            ),
                    ),
                  );
                },
              ),
            ],
          ),
        ),
      ),
    );
  }

  static String _greeting() {
    final h = DateTime.now().hour;
    return h < 12
        ? 'Good morning'
        : h < 17
        ? 'Good afternoon'
        : 'Good evening';
  }
}

/// What to do first, in place of an empty list, until something is recorded.
class _FirstSteps extends StatelessWidget {
  const _FirstSteps({
    required this.hasCustomer,
    required this.upi,
    required this.onCustomer,
    required this.onCredit,
  });
  final bool hasCustomer;

  /// Empty when not set; null where UPI is not used.
  final String? upi;
  final VoidCallback onCustomer, onCredit;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    Widget step(
      IconData icon,
      String title,
      String body,
      VoidCallback onTap, {
      bool done = false,
    }) => ListTile(
      enabled: !done,
      onTap: done ? null : onTap,
      leading: IconTile(
        done ? Icons.check_rounded : icon,
        color: done ? s.paymentColor : s.primary,
      ),
      title: Text(title, style: const TextStyle(fontWeight: FontWeight.w600)),
      subtitle: Text(done ? 'Done' : body),
      trailing: done ? null : const Icon(Icons.chevron_right_rounded),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        const SectionHeader('Start your ledger'),
        Panel(
          children: [
            step(
              Icons.person_add_alt_1_rounded,
              'Add a customer',
              'Type a name or pick a contact',
              onCustomer,
              done: hasCustomer,
            ),
            step(
              Icons.north_east_rounded,
              'Record your first credit',
              'What they took and have not paid for',
              hasCustomer ? onCredit : onCustomer,
            ),
            if (upi != null)
              step(
                Icons.qr_code_2_rounded,
                'Add your UPI ID',
                'Reminders then carry a payment link',
                () => context.push('/settings'),
                done: upi!.isNotEmpty,
              ),
          ],
        ),
      ],
    );
  }
}

class _Count extends StatelessWidget {
  const _Count(this.n);
  final int n;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 2),
      decoration: BoxDecoration(
        color: t.colorScheme.field,
        borderRadius: BorderRadius.circular(99),
      ),
      child: Text(
        '$n',
        style: t.textTheme.labelMedium?.copyWith(fontWeight: FontWeight.w700),
      ),
    );
  }
}

class _PersonTile extends StatelessWidget {
  const _PersonTile(this.c, {required this.hidden, this.subtitle});
  final Customer c;
  final bool hidden;
  final Widget? subtitle;

  @override
  Widget build(BuildContext context) => ListTile(
    onTap: () => context.push('/customers/${c.id}'),
    leading: CustomerAvatar(name: c.name, initials: c.initials, size: 40),
    title: Text(
      c.name,
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
      style: const TextStyle(fontWeight: FontWeight.w600),
    ),
    subtitle: subtitle,
    trailing: hidden
        ? MoneyText(
            c.balance,
            hidden: true,
            style: Theme.of(context).textTheme.titleMedium,
          )
        : BalanceText(c.balance, showLabel: false),
  );
}

class _Hero extends StatelessWidget {
  const _Hero(
    this.d, {
    required this.toCollect,
    required this.hidden,
    required this.onToggle,
    this.advances,
    this.owing,
  });
  final Dashboard d;
  final Money toCollect;
  final Money? advances;

  /// Customers who owe money, when known; the card falls back to all of them.
  final int? owing;
  final bool hidden;
  final VoidCallback onToggle;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final small = t.textTheme.bodyMedium?.copyWith(color: InkHero.muted);
    return InkHero(
      padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              const SizedBox(width: Space.xs),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const SizedBox(height: Space.xs),
                    Text('Total to collect', style: small),
                    HeroAmount(toCollect, hidden: hidden, size: 36),
                  ],
                ),
              ),
              IconButton(
                key: const Key('home.hideAmounts'),
                tooltip: hidden ? 'Show amounts' : 'Hide amounts',
                onPressed: onToggle,
                color: InkHero.muted,
                icon: Icon(
                  hidden
                      ? Icons.visibility_off_outlined
                      : Icons.visibility_outlined,
                  size: 21,
                ),
              ),
            ],
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.xs),
            child: Wrap(
              spacing: Space.m,
              children: [
                Text(switch (owing ?? d.totalCustomers) {
                  0 when owing != null => 'Nobody owes you right now',
                  1 => '1 customer',
                  final n => '$n customers',
                }, style: small),
                if (advances != null && advances!.isPositive)
                  Text(
                    '${hidden ? '••••' : advances!.format()} in advances',
                    style: small,
                  ),
              ],
            ),
          ),
          const SizedBox(height: Space.m),
          HeroFigures(dense: true, [
            (
              'Given today',
              MoneyText(d.todayCredit, hidden: hidden, color: InkHero.credit),
            ),
            (
              'Collected today',
              MoneyText(d.todayPayment, hidden: hidden, color: InkHero.payment),
            ),
          ]),
        ],
      ),
    );
  }
}

/// Credit and collections for the last seven days. Stays out of the way while
/// loading or when there is nothing to show.
class _Week extends ConsumerWidget {
  const _Week({required this.hidden});
  final bool hidden;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    final from = DateTime(now.year, now.month, now.day - 6);
    var r = ref.watch(dashboardProvider).value?.week;
    if (r == null || !r.byDay.containsKey(today)) {
      // Support older servers and invalidate this fallback on ledger edits.
      final provider = reportProvider((from, today));
      final week = ref.watch(provider);
      if (week.hasError) {
        return TextButton.icon(
          onPressed: () => ref.invalidate(provider),
          icon: const Icon(Icons.refresh),
          label: const Text('Retry weekly activity'),
        );
      }
      if (week.value == null) return const SizedBox.shrink();
      r = WeekSummary.fromReport(week.value!);
    }
    if (!r.credit.isPositive && !r.payment.isPositive) {
      return const SizedBox.shrink();
    }
    final byDay = r.byDay;
    final days = [
      for (var i = 0; i < 7; i++) DateTime(from.year, from.month, from.day + i),
    ];
    final t = Theme.of(context);
    final s = t.colorScheme;
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.l, 0, Space.l, Space.m),
      child: Card(
        child: InkWell(
          onTap: () => context.go('/reports'),
          child: Padding(
            padding: const EdgeInsets.all(20),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        'Last 7 days',
                        style: t.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                    Icon(
                      Icons.chevron_right_rounded,
                      color: s.onSurfaceVariant,
                    ),
                  ],
                ),
                const SizedBox(height: Space.s),
                Wrap(
                  spacing: Space.l,
                  runSpacing: Space.xs,
                  children: [
                    LegendDot(
                      hidden ? 'Given' : 'Given ${r.credit.format()}',
                      s.creditColor,
                    ),
                    LegendDot(
                      hidden ? 'Collected' : 'Collected ${r.payment.format()}',
                      s.paymentColor,
                    ),
                  ],
                ),
                const SizedBox(height: 20),
                Semantics(
                  label: 'Daily credit and collections for the last 7 days',
                  excludeSemantics: true,
                  child: DayBars(
                    height: 84,
                    days: [
                      for (final day in days)
                        (
                          label: DateFormat.E().format(day),
                          credit: byDay[day]?.$1 ?? 0,
                          payment: byDay[day]?.$2 ?? 0,
                          now: day == today,
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
