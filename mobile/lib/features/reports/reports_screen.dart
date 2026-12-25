import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/adaptive.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';

enum RangePreset { today, week, month, lastMonth, custom }

class DateRangeSel {
  const DateRangeSel(this.preset, this.from, this.to);
  final RangePreset preset;
  final DateTime from;
  final DateTime to;

  static DateRangeSel of(RangePreset p, {DateTime? now}) {
    final n = now ?? DateTime.now();
    final today = DateTime(n.year, n.month, n.day);
    return switch (p) {
      RangePreset.today => DateRangeSel(p, today, today),
      RangePreset.week => DateRangeSel(
        p,
        DateTime(today.year, today.month, today.day - 6),
        today,
      ),
      RangePreset.month => DateRangeSel(p, DateTime(n.year, n.month, 1), today),
      RangePreset.lastMonth => DateRangeSel(
        p,
        DateTime(n.year, n.month - 1, 1),
        DateTime(n.year, n.month, 0),
      ),
      RangePreset.custom => DateRangeSel(p, today, today),
    };
  }

  @override
  bool operator ==(Object other) =>
      other is DateRangeSel && other.from == from && other.to == to;
  @override
  int get hashCode => Object.hash(from, to);
}

class ReportsScreen extends ConsumerStatefulWidget {
  const ReportsScreen({super.key});
  @override
  ConsumerState<ReportsScreen> createState() => _ReportsScreenState();
}

class _ReportsScreenState extends ConsumerState<ReportsScreen> {
  DateRangeSel _range = DateRangeSel.of(RangePreset.month);
  Report? _comparedReport;
  String? _comparison;
  bool _comparing = false;

  Future<void> _compare(Report report) async {
    final range = _range;
    setState(() => _comparing = true);
    try {
      final comparison = await ref
          .read(repositoryProvider)
          .compareReport(range.from, range.to);
      if (mounted && range == _range) {
        setState(() {
          _comparedReport = report;
          _comparison = comparison;
        });
      }
    } on ApiException catch (error) {
      if (!mounted || range != _range) return;
      if (error.status == 403) {
        context.push('/settings/subscription');
      } else {
        showSnack(context, error.message, error: true);
      }
    } finally {
      if (mounted) setState(() => _comparing = false);
    }
  }

  Future<void> _custom() async {
    final now = DateTime.now();
    final picked = await showDateRangePicker(
      context: context,
      firstDate: DateTime(now.year - 3),
      lastDate: now,
      initialDateRange: DateTimeRange(start: _range.from, end: _range.to),
    );
    if (mounted && picked != null) {
      setState(
        () =>
            _range = DateRangeSel(RangePreset.custom, picked.start, picked.end),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final report = reportProvider((_range.from, _range.to));
    final value = ref.watch(report);
    final t = Theme.of(context);
    final fmt = DateFormat.yMMMd();
    return Scaffold(
      appBar: mainAppBar(context, 'Reports'),
      body: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(
              Space.l,
              Space.s,
              Space.l,
              Space.s,
            ),
            child: Row(
              children: [
                for (final p in RangePreset.values)
                  Padding(
                    padding: const EdgeInsets.only(right: Space.s),
                    child: ChoiceChip(
                      label: Text(switch (p) {
                        RangePreset.today => 'Today',
                        RangePreset.week => 'Last 7 days',
                        RangePreset.month => 'This month',
                        RangePreset.lastMonth => 'Last month',
                        RangePreset.custom => 'Custom…',
                      }),
                      selected: _range.preset == p,
                      onSelected: (_) => p == RangePreset.custom
                          ? _custom()
                          : setState(() => _range = DateRangeSel.of(p)),
                    ),
                  ),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.l),
            child: Align(
              alignment: Alignment.centerLeft,
              child: Text(
                _range.from == _range.to
                    ? fmt.format(_range.from)
                    : '${fmt.format(_range.from)} – ${fmt.format(_range.to)}',
                style: t.textTheme.bodyMedium?.copyWith(
                  color: t.colorScheme.onSurfaceVariant,
                ),
              ),
            ),
          ),
          const SizedBox(height: Space.s),
          Expanded(
            child: AsyncBody<Report>(
              value: value,
              onRetry: () => ref.invalidate(report),
              data: (r) => RefreshIndicator(
                onRefresh: () => ref.refresh(report.future),
                child: ListView(
                  // Clear the floating tab bar (passed down as bottom padding).
                  padding: EdgeInsets.only(
                    bottom: Space.xxl + MediaQuery.paddingOf(context).bottom,
                  ),
                  children: [
                    Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 1240),
                        child: TwoColumns(
                          first: [
                            Padding(
                              padding: const EdgeInsets.fromLTRB(
                                Space.l,
                                Space.xs,
                                Space.l,
                                Space.m,
                              ),
                              child: InkHero(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      'Credit less collections',
                                      style: t.textTheme.bodyLarge?.copyWith(
                                        color: InkHero.muted,
                                      ),
                                    ),
                                    HeroAmount(r.net, signed: true),
                                    const SizedBox(height: Space.s),
                                    HeroPill(
                                      '${r.count} ${r.count == 1 ? 'entry' : 'entries'}',
                                    ),
                                    const SizedBox(height: 20),
                                    HeroFigures([
                                      (
                                        'Credit given',
                                        MoneyText(
                                          r.credit,
                                          color: InkHero.credit,
                                        ),
                                      ),
                                      (
                                        'Collected',
                                        MoneyText(
                                          r.payment,
                                          color: InkHero.payment,
                                        ),
                                      ),
                                    ]),
                                  ],
                                ),
                              ),
                            ),
                            Panel(
                              children: [
                                _ExpensesRow(from: _range.from, to: _range.to),
                                ListTile(
                                  leading: const IconTile(
                                    Icons.compare_arrows_rounded,
                                  ),
                                  title: const Text('Compare periods'),
                                  subtitle: Text(
                                    r == _comparedReport && _comparison != null
                                        ? _comparison!
                                        : 'Against the days just before',
                                  ),
                                  trailing: TextButton(
                                    onPressed: _comparing || value.isLoading
                                        ? null
                                        : () => _compare(r),
                                    child: Text(
                                      _comparing ? 'Loading…' : 'Compare',
                                    ),
                                  ),
                                ),
                              ],
                            ),
                            if (r.count != r.entries.length)
                              const Padding(
                                padding: EdgeInsets.all(Space.l),
                                child: Text(
                                  'Undone entries and their reversals stay in history. Both are excluded from activity totals.',
                                ),
                              ),
                            if (r.count > 0 && _range.from != _range.to) ...[
                              const SectionHeader(
                                'By day · latest 14 days with entries',
                              ),
                              _DailyBars(r),
                            ],
                          ],
                          second: [
                            if (r.entries.isEmpty)
                              const Padding(
                                padding: EdgeInsets.only(top: Space.xxl),
                                child: EmptyState(
                                  icon: Icons.insights_outlined,
                                  title: 'No entries in this period',
                                  body: 'Pick a different date range.',
                                ),
                              )
                            else
                              ...groupedEntries(
                                [...r.entries]
                                  ..sort((a, b) => b.date.compareTo(a.date)),
                                showCustomer: true,
                                onTap: (e) {
                                  if (e.customerId.isNotEmpty) {
                                    context.push('/customers/${e.customerId}');
                                  }
                                },
                              ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// What the shop spent in the same period; opens Expenses.
class _ExpensesRow extends ConsumerWidget {
  const _ExpensesRow({required this.from, required this.to});
  final DateTime from;
  final DateTime to;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = Theme.of(context);
    final v = ref.watch(expensesProvider((from, to)));
    return ListTile(
      key: const Key('reports.expenses'),
      leading: const IconTile(Icons.account_balance_wallet_rounded),
      title: const Text('Expenses'),
      subtitle: Text(
        v.hasValue
            ? '${v.value!.expenses.length} in this period'
            : v.hasError
            ? 'Couldn\'t load'
            : 'Loading…',
      ),
      trailing: v.value == null
          ? null
          : MoneyText(
              v.value!.total,
              style: t.textTheme.titleMedium?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
      onTap: () => context.push('/expenses'),
    );
  }
}

/// Credit against collections per active day: the last 14 in the range.
class _DailyBars extends StatelessWidget {
  const _DailyBars(this.r);
  final Report r;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final byDay = <DateTime, (int, int)>{};
    for (final e in r.entries) {
      if (!e.countsAsActivity) continue;
      final d = DateTime(e.date.year, e.date.month, e.date.day);
      final (c, p) = byDay[d] ?? (0, 0);
      byDay[d] = e.type == EntryType.credit
          ? (c + e.amount.minor, p)
          : (c, p + e.amount.minor);
    }
    final days = byDay.keys.toList()..sort();
    final shown = days.length > 14 ? days.sublist(days.length - 14) : days;
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.l),
      child: Card(
        child: Padding(
          padding: const EdgeInsets.all(20),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Wrap(
                spacing: Space.l,
                children: [
                  LegendDot('Credit given', s.creditColor),
                  LegendDot('Collected', s.paymentColor),
                ],
              ),
              const SizedBox(height: 20),
              Semantics(
                label:
                    'Daily credit and collections chart for ${shown.length} days',
                excludeSemantics: true,
                child: DayBars(
                  days: [
                    for (final d in shown)
                      (
                        label: DateFormat.d().format(d),
                        credit: byDay[d]!.$1,
                        payment: byDay[d]!.$2,
                        now: DateUtils.isSameDay(d, DateTime.now()),
                      ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
