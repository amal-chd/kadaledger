import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/adaptive.dart';
import '../../core/money.dart';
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
  ReportComparison? _comparison;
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
              Space.xs,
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
                        RangePreset.custom => 'Custom',
                      }),
                      avatar: p == RangePreset.custom
                          ? const Icon(Icons.date_range_rounded, size: 18)
                          : null,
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
            padding: const EdgeInsets.fromLTRB(Space.l, 2, Space.l, Space.s),
            child: Text(
              rangeLabel(_range.from, _range.to),
              style: t.textTheme.bodyMedium?.copyWith(
                color: t.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
          Expanded(
            child: AsyncBody<Report>(
              value: value,
              onRetry: () => ref.invalidate(report),
              data: (r) {
                final prior = r == _comparedReport ? _comparison : null;
                return RefreshIndicator(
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
                                child: _SummaryHero(r: r, prior: prior),
                              ),
                              _CompareRow(
                                prior: prior,
                                loading: _comparing,
                                onCompare: _comparing || value.isLoading
                                    ? null
                                    : () => _compare(r),
                              ),
                              const SizedBox(height: Space.m),
                              _CashPanel(
                                from: _range.from,
                                to: _range.to,
                                collected: r.payment,
                              ),
                              if (r.count != r.entries.length)
                                Padding(
                                  padding: const EdgeInsets.fromLTRB(
                                    Space.l,
                                    Space.m,
                                    Space.l,
                                    0,
                                  ),
                                  child: Text(
                                    'Undone entries and their reversals are listed below but left out of these totals.',
                                    style: t.textTheme.bodySmall?.copyWith(
                                      color: t.colorScheme.onSurfaceVariant,
                                    ),
                                  ),
                                ),
                              if (r.count > 0 && _range.from != _range.to) ...[
                                const SectionHeader('Daily activity'),
                                _DailyBars(r),
                              ],
                              if (r.count > 0) _TopCustomers(r),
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
                              else ...[
                                SectionHeader(
                                  'Entries',
                                  trailing: Text(
                                    '${r.entries.length}',
                                    style: t.textTheme.labelMedium,
                                  ),
                                ),
                                ...groupedEntries(
                                  [...r.entries]
                                    ..sort((a, b) => b.date.compareTo(a.date)),
                                  showCustomer: true,
                                  onTap: (e) {
                                    if (e.customerId.isNotEmpty) {
                                      context.push(
                                        '/customers/${e.customerId}',
                                      );
                                    }
                                  },
                                ),
                              ],
                            ],
                          ),
                        ),
                      ),
                    ],
                  ),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

/// "1 – 26 Dec 2026", "28 Nov – 4 Dec 2026", "26 Dec 2026".
String rangeLabel(DateTime from, DateTime to) {
  final full = DateFormat('d MMM y');
  if (DateUtils.isSameDay(from, to)) return full.format(from);
  if (from.year != to.year) return '${full.format(from)} – ${full.format(to)}';
  if (from.month != to.month) {
    return '${DateFormat('d MMM').format(from)} – ${full.format(to)}';
  }
  return '${from.day} – ${full.format(to)}';
}

/// Percent change from [before] to [now], or null when there is no base.
int? percentChange(Money now, Money before) {
  if (before.minor == 0) return null;
  return ((now.minor - before.minor) * 100 / before.minor).round();
}

/// How dues moved, what was given and collected, and the collection rate.
class _SummaryHero extends StatelessWidget {
  const _SummaryHero({required this.r, required this.prior});
  final Report r;
  final ReportComparison? prior;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final rate = r.credit.minor == 0
        ? null
        : (r.payment.minor * 100 / r.credit.minor).round();
    return InkHero(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 18),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  r.net.isPositive
                      ? 'Dues went up by'
                      : r.net.isNegative
                      ? 'Dues came down by'
                      : 'Dues did not change',
                  style: t.textTheme.bodyLarge?.copyWith(color: InkHero.muted),
                ),
              ),
              HeroPill('${r.count} ${r.count == 1 ? 'entry' : 'entries'}'),
            ],
          ),
          HeroAmount(r.net.abs(), size: 38),
          Text(
            rate == null
                ? 'No credit given in this period'
                : 'Collected $rate% of the credit given',
            style: t.textTheme.bodySmall?.copyWith(color: InkHero.muted),
          ),
          const SizedBox(height: Space.m),
          HeroFigures(dense: true, [
            (
              'Credit given',
              _FigureWithChange(
                amount: r.credit,
                color: InkHero.credit,
                before: prior?.credit,
              ),
            ),
            (
              'Collected',
              _FigureWithChange(
                amount: r.payment,
                color: InkHero.payment,
                before: prior?.payment,
              ),
            ),
          ]),
        ],
      ),
    );
  }
}

class _FigureWithChange extends StatelessWidget {
  const _FigureWithChange({
    required this.amount,
    required this.color,
    required this.before,
  });
  final Money amount;
  final Color color;

  /// The same figure for the period before, once compared.
  final Money? before;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    final b = before;
    final c = b == null ? null : percentChange(amount, b);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: [
        MoneyText(amount, color: color),
        if (b != null)
          Text(
            // Past 3x the percentage says less than the old amount itself.
            c == null
                ? 'None before'
                : c == 0
                ? 'Same as before'
                : c.abs() > 200
                ? 'Was ${b.format()}'
                : '${c > 0 ? '▲' : '▼'} ${c.abs()}% vs before',
            style: t.labelSmall?.copyWith(
              color: InkHero.muted,
              fontWeight: FontWeight.w600,
            ),
          ),
      ],
    );
  }
}

/// Fetches the previous period; its changes then show in the hero.
class _CompareRow extends StatelessWidget {
  const _CompareRow({
    required this.prior,
    required this.loading,
    required this.onCompare,
  });
  final ReportComparison? prior;
  final bool loading;
  final VoidCallback? onCompare;

  @override
  Widget build(BuildContext context) {
    final p = prior;
    final from = p?.from, to = p?.to;
    return Panel(
      children: [
        ListTile(
          leading: const IconTile(Icons.compare_arrows_rounded),
          title: Text(p == null ? 'Compare periods' : 'Compared'),
          subtitle: Text(
            p == null
                ? 'See what changed from before'
                : from != null && to != null
                ? 'Against ${rangeLabel(from, to)}'
                : 'Against the days just before',
            maxLines: 2,
          ),
          trailing: p != null
              ? const Icon(Icons.check_circle_rounded)
              : TextButton(
                  onPressed: onCompare,
                  child: Text(loading ? 'Loading…' : 'Compare'),
                ),
        ),
      ],
    );
  }
}

/// Money in from customers against what the shop spent.
class _CashPanel extends ConsumerWidget {
  const _CashPanel({
    required this.from,
    required this.to,
    required this.collected,
  });
  final DateTime from;
  final DateTime to;
  final Money collected;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final v = ref.watch(expensesProvider((from, to)));
    final spent = v.value?.total;
    final bold = t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700);
    return Panel(
      children: [
        ListTile(
          leading: IconTile(Icons.south_west_rounded, color: s.paymentColor),
          title: const Text('Collected'),
          trailing: MoneyText(collected, style: bold),
        ),
        ListTile(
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
          trailing: spent == null ? null : MoneyText(spent, style: bold),
          onTap: () => context.push('/expenses'),
        ),
        if (spent != null)
          ListTile(
            leading: const IconTile(Icons.savings_outlined),
            title: const Text('Left after expenses'),
            trailing: MoneyText(
              collected - spent,
              signed: true,
              style: bold,
              color: (collected - spent).isNegative ? s.creditColor : null,
            ),
          ),
      ],
    );
  }
}

/// The five customers who took the most credit or paid the most.
class _TopCustomers extends StatefulWidget {
  const _TopCustomers(this.r);
  final Report r;

  @override
  State<_TopCustomers> createState() => _TopCustomersState();
}

class _TopCustomersState extends State<_TopCustomers> {
  bool _byCredit = true;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final totals = <String, (String, int, int)>{};
    for (final e in widget.r.entries) {
      if (!e.countsAsActivity || e.customerId.isEmpty) continue;
      final (name, c, p) = totals[e.customerId] ?? (e.customerName, 0, 0);
      totals[e.customerId] = e.type == EntryType.credit
          ? (name, c + e.amount.minor, p)
          : (name, c, p + e.amount.minor);
    }
    int pick((String, int, int) v) => _byCredit ? v.$2 : v.$3;
    final ranked = totals.entries.where((e) => pick(e.value) > 0).toList()
      ..sort((a, b) => pick(b.value).compareTo(pick(a.value)));
    final top = ranked.take(5).toList();
    final most = top.isEmpty ? 1 : pick(top.first.value);
    final color = _byCredit ? s.creditColor : s.paymentColor;
    final currency = widget.r.credit.currency;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SectionHeader(
          'Top customers',
          trailing: SegmentedButton<bool>(
            showSelectedIcon: false,
            style: const ButtonStyle(
              visualDensity: VisualDensity.compact,
              tapTargetSize: MaterialTapTargetSize.shrinkWrap,
            ),
            segments: const [
              ButtonSegment(value: true, label: Text('Credit')),
              ButtonSegment(value: false, label: Text('Paid')),
            ],
            selected: {_byCredit},
            onSelectionChanged: (v) => setState(() => _byCredit = v.first),
          ),
        ),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: Space.l),
          child: Card(
            clipBehavior: Clip.antiAlias,
            child: top.isEmpty
                ? Padding(
                    padding: const EdgeInsets.all(20),
                    child: Text(
                      _byCredit
                          ? 'No credit given in this period.'
                          : 'No payments in this period.',
                      style: t.textTheme.bodyMedium?.copyWith(
                        color: s.onSurfaceVariant,
                      ),
                    ),
                  )
                : Column(
                    children: [
                      for (final (i, e) in top.indexed)
                        InkWell(
                          onTap: () => context.push('/customers/${e.key}'),
                          child: Padding(
                            padding: EdgeInsets.fromLTRB(
                              20,
                              i == 0 ? 16 : 10,
                              20,
                              i == top.length - 1 ? 16 : 10,
                            ),
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Row(
                                  children: [
                                    Expanded(
                                      child: Text(
                                        e.value.$1,
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: t.textTheme.bodyLarge?.copyWith(
                                          fontWeight: FontWeight.w600,
                                        ),
                                      ),
                                    ),
                                    MoneyText(
                                      Money(pick(e.value), currency),
                                      style: t.textTheme.bodyLarge?.copyWith(
                                        fontWeight: FontWeight.w700,
                                      ),
                                    ),
                                  ],
                                ),
                                const SizedBox(height: 6),
                                ClipRRect(
                                  borderRadius: BorderRadius.circular(3),
                                  child: LinearProgressIndicator(
                                    value: pick(e.value) / most,
                                    minHeight: 5,
                                    color: color,
                                    backgroundColor: s.surfaceContainerHighest,
                                  ),
                                ),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
          ),
        ),
      ],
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
