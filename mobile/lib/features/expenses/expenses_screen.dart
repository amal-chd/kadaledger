import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/adaptive.dart';
import '../../core/api_client.dart';
import '../../core/input_formatters.dart';
import '../../core/money.dart';
import '../../core/widgets/glass.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/expense_models.dart';

/// Rent, salaries, bills: money the shop spends, month by month.
class ExpensesScreen extends ConsumerStatefulWidget {
  const ExpensesScreen({super.key});

  @override
  ConsumerState<ExpensesScreen> createState() => _ExpensesScreenState();
}

class _ExpensesScreenState extends ConsumerState<ExpensesScreen> {
  late DateTime _month = DateTime(DateTime.now().year, DateTime.now().month);

  (DateTime, DateTime) get _range {
    final now = DateTime.now();
    final last = DateTime(_month.year, _month.month + 1, 0);
    final today = DateTime(now.year, now.month, now.day);
    return (_month, last.isAfter(today) ? today : last);
  }

  bool get _isCurrent {
    final now = DateTime.now();
    return _month.year == now.year && _month.month == now.month;
  }

  Future<void> _add() async {
    final saved = await showGlassSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => const ExpenseSheet(),
    );
    if (saved == true) ref.invalidate(expensesProvider);
  }

  Future<bool> _confirmDelete(Expense e) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (c) => AlertDialog(
        title: const Text('Delete expense?'),
        content: Text('${e.category.label} · ${e.amount.format()}'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(c, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(c, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (yes != true) return false;
    try {
      await ref.read(repositoryProvider).deleteExpense(e.id);
      ref.invalidate(expensesProvider);
      if (mounted) showSnack(context, 'Expense deleted');
      return true;
    } on ApiException catch (err) {
      if (mounted) showSnack(context, err.message, error: true);
      return false;
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final range = _range;
    final value = ref.watch(expensesProvider(range));
    return Scaffold(
      appBar: AppBar(
        // The side bar already leads here and away.
        automaticallyImplyLeading: !WindowSize.of(context).hasSideNav,
        title: const Text('Expenses'),
      ),
      floatingActionButton: FloatingActionButton.extended(
        key: const Key('expenses.add'),
        onPressed: _add,
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add expense'),
      ),
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.s),
            child: Row(
              children: [
                IconButton(
                  tooltip: 'Previous month',
                  onPressed: () => setState(
                    () => _month = DateTime(_month.year, _month.month - 1),
                  ),
                  icon: const Icon(Icons.chevron_left_rounded),
                ),
                Expanded(
                  child: Text(
                    DateFormat.yMMMM().format(_month),
                    textAlign: TextAlign.center,
                    style: t.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Next month',
                  onPressed: _isCurrent
                      ? null
                      : () => setState(
                          () =>
                              _month = DateTime(_month.year, _month.month + 1),
                        ),
                  icon: const Icon(Icons.chevron_right_rounded),
                ),
              ],
            ),
          ),
          Expanded(
            child: AsyncBody<ExpenseList>(
              value: value,
              onRetry: () => ref.invalidate(expensesProvider(range)),
              data: (list) => RefreshIndicator(
                onRefresh: () async => ref.invalidate(expensesProvider(range)),
                child: ListView(
                  // Room for the add button and the floating tab bar.
                  padding: EdgeInsets.only(
                    bottom: 96 + MediaQuery.paddingOf(context).bottom,
                  ),
                  children: [
                    _Summary(list),
                    if (list.expenses.isEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: Space.xxl),
                        child: EmptyState(
                          icon: Icons.receipt_long_outlined,
                          title: 'No expenses this month',
                          body:
                              'Add rent, salaries and bills to see where the money goes.',
                          action: FilledButton.icon(
                            onPressed: _add,
                            icon: const Icon(Icons.add_rounded),
                            label: const Text('Add an expense'),
                          ),
                        ),
                      )
                    else ...[
                      const SectionHeader('All expenses'),
                      Panel(
                        children: [
                          for (final e in list.expenses)
                            Dismissible(
                              key: ValueKey(e.id),
                              direction: DismissDirection.endToStart,
                              confirmDismiss: (_) => _confirmDelete(e),
                              background: Container(
                                alignment: Alignment.centerRight,
                                padding: const EdgeInsets.only(right: Space.xl),
                                color: t.colorScheme.errorContainer,
                                child: Icon(
                                  Icons.delete_outline_rounded,
                                  color: t.colorScheme.onErrorContainer,
                                ),
                              ),
                              child: ListTile(
                                leading: IconTile(
                                  e.category.icon,
                                  color: t.colorScheme.primary,
                                ),
                                title: Text(e.category.label),
                                subtitle: Text(
                                  [
                                    DateFormat.MMMd().format(e.date),
                                    paymentModes[e.paymentMode] ??
                                        e.paymentMode,
                                    if (e.note != null) e.note!,
                                  ].join(' · '),
                                  maxLines: 1,
                                  overflow: TextOverflow.ellipsis,
                                ),
                                trailing: MoneyText(
                                  e.amount,
                                  style: t.textTheme.titleMedium?.copyWith(
                                    fontWeight: FontWeight.w700,
                                  ),
                                ),
                              ),
                            ),
                        ],
                      ),
                    ],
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

class _Summary extends StatelessWidget {
  const _Summary(this.list);
  final ExpenseList list;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final total = list.total.minor;
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(
            Space.l,
            Space.xs,
            Space.l,
            Space.m,
          ),
          child: InkHero(
            child: SizedBox(
              width: double.infinity,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    'Spent',
                    style: t.textTheme.bodyLarge?.copyWith(
                      color: InkHero.muted,
                    ),
                  ),
                  HeroAmount(list.total),
                  const SizedBox(height: Space.s),
                  HeroPill(
                    '${list.expenses.length} ${list.expenses.length == 1 ? 'expense' : 'expenses'}',
                  ),
                ],
              ),
            ),
          ),
        ),
        if (list.byCategory.isNotEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.l),
            child: Card(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(20, 8, 20, 20),
                child: Column(
                  children: [
                    for (final c in list.byCategory) ...[
                      const SizedBox(height: Space.m),
                      Row(
                        children: [
                          Icon(
                            c.category.icon,
                            size: 18,
                            color: t.colorScheme.onSurfaceVariant,
                          ),
                          const SizedBox(width: Space.s),
                          Expanded(
                            child: Text(
                              c.category.label,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ),
                          Text(
                            total == 0
                                ? ''
                                : '${(c.total.minor * 100 / total).round()}%',
                            style: t.textTheme.labelMedium?.copyWith(
                              color: t.colorScheme.onSurfaceVariant,
                            ),
                          ),
                          const SizedBox(width: Space.m),
                          MoneyText(
                            c.total,
                            style: t.textTheme.bodyMedium?.copyWith(
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 7),
                      ClipRRect(
                        borderRadius: BorderRadius.circular(4),
                        child: LinearProgressIndicator(
                          value: total == 0 ? 0 : c.total.minor / total,
                          minHeight: 6,
                        ),
                      ),
                    ],
                  ],
                ),
              ),
            ),
          ),
      ],
    );
  }
}

/// Add-expense form, shown as a glass sheet. Pops true when saved.
class ExpenseSheet extends ConsumerStatefulWidget {
  const ExpenseSheet({super.key});

  @override
  ConsumerState<ExpenseSheet> createState() => _ExpenseSheetState();
}

class _ExpenseSheetState extends ConsumerState<ExpenseSheet> {
  final _form = GlobalKey<FormState>();
  final _amount = TextEditingController();
  final _note = TextEditingController();
  String _category = 'RENT';
  String _mode = 'CASH';
  DateTime _date = DateTime.now();
  String _key = newIdempotencyKey();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final d = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(now.year - 3),
      lastDate: now,
    );
    if (d != null) setState(() => _date = d);
  }

  Future<void> _save() async {
    if (_busy || !_form.currentState!.validate()) return;
    final repo = ref.read(repositoryProvider);
    final amount = Money.tryParseInput(_amount.text.trim(), repo.currency)!;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await repo.addExpense(
        category: _category,
        amount: amount,
        date: _date,
        paymentMode: _mode,
        note: _note.text.trim().isEmpty ? null : _note.text.trim(),
        idempotencyKey: _key,
      );
      if (!mounted) return;
      Navigator.pop(context, true);
      showSnack(context, 'Expense saved');
    } on ApiException catch (e) {
      // A retryable failure keeps the key, so a retry can't save it twice.
      if (!e.retryable) _key = newIdempotencyKey();
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final currency = ref.read(repositoryProvider).currency;
    final symbol = NumberFormat.simpleCurrency(name: currency).currencySymbol;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      // Save stays in reach while the fields scroll above it.
      child: Form(
        key: _form,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Flexible(
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(
                  Space.xl,
                  0,
                  Space.xl,
                  Space.s,
                ),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  mainAxisSize: MainAxisSize.min,
                  children: [
                    Text(
                      'Add expense',
                      style: t.textTheme.titleLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                    const SizedBox(height: Space.l),
                    TextFormField(
                      key: const Key('expense.amount'),
                      controller: _amount,
                      autofocus: true,
                      keyboardType: const TextInputType.numberWithOptions(
                        decimal: true,
                      ),
                      inputFormatters: amountInputFormatters,
                      style: t.textTheme.displaySmall?.copyWith(
                        fontWeight: FontWeight.w700,
                        letterSpacing: -1,
                        fontFeatures: const [FontFeature.tabularFigures()],
                      ),
                      decoration: InputDecoration(
                        labelText: 'Amount',
                        prefixText: '$symbol ',
                      ),
                      validator: (v) {
                        final m = Money.tryParseInput(
                          (v ?? '').trim(),
                          currency,
                        );
                        return m == null || !m.isPositive
                            ? 'Enter an amount'
                            : null;
                      },
                    ),
                    const SizedBox(height: Space.l),
                    Padding(
                      padding: const EdgeInsets.only(left: 4, bottom: Space.s),
                      child: Text(
                        'Category',
                        style: t.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: t.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                    Wrap(
                      spacing: Space.s,
                      runSpacing: Space.s,
                      children: [
                        for (final c in ExpenseCategory.all)
                          ChoiceChip(
                            key: Key('expense.cat.${c.code}'),
                            avatar: Icon(
                              c.icon,
                              size: 18,
                              color: _category == c.code
                                  ? t.colorScheme.onStrong
                                  : t.colorScheme.onSurfaceVariant,
                            ),
                            padding: const EdgeInsets.symmetric(
                              horizontal: 4,
                              vertical: 4,
                            ),
                            // The check would cover the icon; the fill shows selection.
                            showCheckmark: false,
                            label: Text(c.label),
                            selected: _category == c.code,
                            onSelected: (_) =>
                                setState(() => _category = c.code),
                          ),
                      ],
                    ),
                    const SizedBox(height: Space.m),
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      leading: const Icon(Icons.event_outlined),
                      title: Text(
                        DateUtils.isSameDay(_date, DateTime.now())
                            ? 'Today'
                            : DateFormat.yMMMEd().format(_date),
                      ),
                      subtitle: const Text('Date'),
                      trailing: const Icon(Icons.edit_calendar_outlined),
                      onTap: _pickDate,
                    ),
                    const SizedBox(height: Space.s),
                    Padding(
                      padding: const EdgeInsets.only(left: 4, bottom: Space.s),
                      child: Text(
                        'Paid by',
                        style: t.textTheme.titleSmall?.copyWith(
                          fontWeight: FontWeight.w700,
                          color: t.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                    PillSegments<String>(
                      options: [
                        for (final m in paymentModes.entries)
                          (value: m.key, label: m.value, icon: null),
                      ],
                      selected: _mode,
                      onChanged: (m) => setState(() => _mode = m),
                    ),
                    const SizedBox(height: Space.m),
                    TextField(
                      controller: _note,
                      maxLength: 200,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: const InputDecoration(
                        labelText: 'Note (optional)',
                        hintText: 'e.g. December shop rent',
                        counterText: '',
                      ),
                    ),
                    if (_error != null)
                      Padding(
                        padding: const EdgeInsets.only(top: Space.s),
                        child: Text(
                          _error!,
                          style: TextStyle(color: t.colorScheme.error),
                        ),
                      ),
                  ],
                ),
              ),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(
                Space.xl,
                Space.s,
                Space.xl,
                Space.l,
              ),
              child: FilledButton(
                key: const Key('expense.save'),
                onPressed: _busy ? null : _save,
                child: Text(_busy ? 'Saving…' : 'Save expense'),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
