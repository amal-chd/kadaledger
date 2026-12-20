import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../core/adaptive.dart';
import '../../core/api_client.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/collection_models.dart';
import '../../data/models.dart';

enum _Filter {
  all('All balances'),
  overdue('Overdue'),
  followUps('Follow-ups due');

  const _Filter(this.label);
  final String label;
}

class CollectionsScreen extends ConsumerStatefulWidget {
  const CollectionsScreen({super.key});

  @override
  ConsumerState<CollectionsScreen> createState() => _CollectionsScreenState();
}

class _CollectionsScreenState extends ConsumerState<CollectionsScreen> {
  static const _pageSize = 30;
  var _filter = _Filter.all;
  var _search = '';
  var _shown = _pageSize;

  Future<void> _edit(CollectionCustomer customer, DateTime today) async {
    final result = await showDialog<_EditResult>(
      context: context,
      barrierDismissible: false,
      builder: (_) => _FollowUpDialog(customer: customer, today: today),
    );
    if (!mounted || result == null) return;
    if (result == _EditResult.saved) {
      ScaffoldMessenger.of(
        context,
      ).showSnackBar(const SnackBar(content: Text('Follow-up updated.')));
    }
    ref.invalidate(collectionsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final overview = ref.watch(collectionsProvider);
    return Scaffold(
      appBar: AppBar(
        // The side bar already leads here and away.
        automaticallyImplyLeading: !WindowSize.of(context).hasSideNav,
        title: const Text('Collections'),
        actions: [
          IconButton(
            onPressed: () => ref.invalidate(collectionsProvider),
            tooltip: 'Refresh collections',
            icon: const Icon(Icons.refresh),
          ),
        ],
      ),
      body: AsyncBody<CollectionsOverview>(
        value: overview,
        onRetry: () => ref.invalidate(collectionsProvider),
        data: (data) {
          final filter = !data.isPro && _filter == _Filter.followUps
              ? _Filter.all
              : _filter;
          final rows = data.customers.where((customer) {
            if (!customer.name.toLowerCase().contains(_search)) return false;
            return switch (filter) {
              _Filter.all => true,
              _Filter.overdue => customer.daysOverdue > 0,
              _Filter.followUps => customer.followUpIsDue(data.today),
            };
          }).toList();
          return RefreshIndicator(
            onRefresh: () async {
              final _ = await ref.refresh(collectionsProvider.future);
            },
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
              children: [
                InkHero(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        'To collect',
                        style: Theme.of(
                          context,
                        ).textTheme.bodyLarge?.copyWith(color: InkHero.muted),
                      ),
                      HeroAmount(data.outstanding.amount),
                      const SizedBox(height: 8),
                      HeroPill(
                        'From ${data.outstanding.count} ${data.outstanding.count == 1 ? 'customer' : 'customers'}',
                      ),
                      const SizedBox(height: 20),
                      HeroFigures([
                        (
                          'Overdue · ${data.overdue.count}',
                          MoneyText(data.overdue.amount, color: InkHero.credit),
                        ),
                        if (data.isPro)
                          ('Follow-ups due', Text('${data.followUpsDue}')),
                      ]),
                    ],
                  ),
                ),
                const SizedBox(height: 12),
                if (data.aging case final aging?)
                  Card(
                    child: ExpansionTile(
                      title: const Text('Balance aging'),
                      children: [
                        const Padding(
                          padding: EdgeInsets.all(16),
                          child: Text(
                            'Each customer’s outstanding balance is grouped by the due date in their khata.',
                          ),
                        ),
                        for (final bucket in aging)
                          _TotalRow(label: bucket.label!, total: bucket),
                      ],
                    ),
                  )
                else
                  Card(
                    child: ListTile(
                      onTap: () => context.push('/settings/subscription'),
                      leading: IconTile(
                        Icons.event_available_rounded,
                        color: Theme.of(context).colorScheme.primary,
                      ),
                      title: const Text('Plan your follow-ups with Pro'),
                      subtitle: const Text(
                        'Schedule the next call, keep a note, and see how long balances have been overdue.',
                      ),
                      trailing: const Icon(Icons.chevron_right),
                    ),
                  ),
                const SectionHeader('Customer balances', inset: 4),
                if (data.customers.isEmpty) ...[
                  const EmptyState(
                    icon: Icons.account_balance_wallet_outlined,
                    title: 'No outstanding balances',
                    body:
                        'Customer credit will appear here after you record it.',
                  ),
                  Center(
                    child: OutlinedButton(
                      onPressed: () => context.go('/customers'),
                      child: const Text('Open customer khata'),
                    ),
                  ),
                ] else ...[
                  SearchBar(
                    hintText: 'Search by customer name',
                    leading: const Icon(Icons.search_rounded),
                    onChanged: (value) => setState(() {
                      _search = value.trim().toLowerCase();
                      _shown = _pageSize;
                    }),
                  ),
                  const SizedBox(height: 8),
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      spacing: 8,
                      children: [
                        for (final value in _Filter.values)
                          if (value != _Filter.followUps || data.isPro)
                            ChoiceChip(
                              label: Text(value.label),
                              selected: filter == value,
                              onSelected: (_) => setState(() {
                                _filter = value;
                                _shown = _pageSize;
                              }),
                            ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 8),
                  if (rows.isEmpty)
                    const EmptyState(
                      icon: Icons.search_off,
                      title: 'No matching balances',
                      body: 'Try a different name or filter.',
                    ),
                  for (final customer in rows.take(_shown))
                    _CustomerCard(
                      key: ValueKey(customer.id),
                      customer: customer,
                      overview: data,
                      onEdit: data.isPro
                          ? () => _edit(customer, data.today)
                          : null,
                    ),
                  if (rows.length > _shown)
                    Center(
                      child: TextButton(
                        onPressed: () => setState(() => _shown += _pageSize),
                        child: const Text('Show more customers'),
                      ),
                    ),
                ],
              ],
            ),
          );
        },
      ),
    );
  }
}

class _TotalRow extends StatelessWidget {
  const _TotalRow({required this.label, required this.total});

  final String label;
  final CollectionTotal total;

  @override
  Widget build(BuildContext context) => ListTile(
    title: Text(label),
    subtitle: Text(
      '${total.count} ${total.count == 1 ? 'customer' : 'customers'}',
    ),
    trailing: Text(
      total.amount.format(),
      style: Theme.of(context).textTheme.titleMedium,
    ),
  );
}

class _CustomerCard extends StatelessWidget {
  const _CustomerCard({
    super.key,
    required this.customer,
    required this.overview,
    required this.onEdit,
  });

  final CollectionCustomer customer;
  final CollectionsOverview overview;
  final VoidCallback? onEdit;

  @override
  Widget build(BuildContext context) {
    final dueDate = customer.dueDate;
    final days = customer.daysOverdue;
    final followUp = customer.followUp;
    final next = followUp?.nextDate;
    final dateFormat = DateFormat.yMMMd();
    final due = days > 0
        ? '$days ${days == 1 ? 'day' : 'days'} overdue'
        : dueDate == overview.today
        ? 'Due today'
        : dueDate == null
        ? 'No due date'
        : 'Due ${dateFormat.format(dueDate)}';
    return Padding(
      padding: const EdgeInsets.only(bottom: 8),
      child: Card(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            ListTile(
              contentPadding: const EdgeInsets.fromLTRB(16, 4, 16, 0),
              leading: CustomerAvatar(
                name: customer.name,
                initials: Customer(
                  id: customer.id,
                  name: customer.name,
                  balance: customer.balance,
                ).initials,
              ),
              title: Text(
                customer.name,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: const TextStyle(fontWeight: FontWeight.w600),
              ),
              subtitle: Text(
                due,
                style: days > 0
                    ? TextStyle(
                        color: Theme.of(context).colorScheme.error,
                        fontWeight: FontWeight.w600,
                      )
                    : null,
              ),
              trailing: BalanceText(customer.balance, showLabel: false),
              onTap: () => context.push(
                '/customers/${Uri.encodeComponent(customer.id)}',
              ),
            ),
            if (next != null || followUp?.note.isNotEmpty == true)
              Padding(
                padding: const EdgeInsets.fromLTRB(76, 2, 16, 4),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (next != null)
                      Text(
                        'Follow up ${next == overview.today ? 'today' : dateFormat.format(next)}',
                        style: const TextStyle(fontWeight: FontWeight.w600),
                      ),
                    if (followUp!.note.isNotEmpty) Text(followUp.note),
                  ],
                ),
              ),
            if (onEdit != null)
              Padding(
                padding: const EdgeInsets.fromLTRB(64, 0, 8, 6),
                child: TextButton.icon(
                  style: TextButton.styleFrom(
                    padding: const EdgeInsets.symmetric(horizontal: 12),
                  ),
                  onPressed: onEdit,
                  icon: const Icon(Icons.calendar_month_outlined, size: 20),
                  label: Text(
                    followUp == null ? 'Set follow-up' : 'Edit follow-up',
                  ),
                ),
              ),
          ],
        ),
      ),
    );
  }
}

enum _EditResult { saved, refresh }

class _FollowUpDialog extends ConsumerStatefulWidget {
  const _FollowUpDialog({required this.customer, required this.today});

  final CollectionCustomer customer;
  final DateTime today;

  @override
  ConsumerState<_FollowUpDialog> createState() => _FollowUpDialogState();
}

class _FollowUpDialogState extends ConsumerState<_FollowUpDialog> {
  late final _note = TextEditingController(
    text: widget.customer.followUp?.note ?? '',
  );
  late DateTime? _date = widget.customer.followUp?.nextDate;
  var _busy = false;
  var _stale = false;
  String? _error;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _pickDate() async {
    final result = await showDatePicker(
      context: context,
      initialDate: _date ?? widget.today,
      currentDate: widget.today,
      firstDate: DateTime(1),
      lastDate: DateTime(9999, 12, 31),
    );
    if (mounted && result != null) setState(() => _date = result);
  }

  Future<void> _save() async {
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(repositoryProvider)
          .saveCollectionFollowUp(
            widget.customer,
            nextDate: _date,
            note: _note.text.trim(),
          );
      if (mounted) Navigator.of(context).pop(_EditResult.saved);
    } on ApiException catch (error) {
      if (mounted) {
        setState(() {
          _error = error.message;
          _stale = error.status == 409;
          _busy = false;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _error = 'Could not save the follow-up. Try again.';
          _busy = false;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: AlertDialog(
      scrollable: true,
      title: Text('Follow up with ${widget.customer.name}'),
      content: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          OutlinedButton.icon(
            onPressed: _busy || _stale ? null : _pickDate,
            icon: const Icon(Icons.calendar_month_outlined),
            label: Text(
              _date == null
                  ? 'Choose follow-up date'
                  : DateFormat.yMMMd().format(_date!),
            ),
          ),
          if (_date != null)
            TextButton(
              onPressed: _busy || _stale
                  ? null
                  : () => setState(() => _date = null),
              child: const Text('Clear date'),
            ),
          const SizedBox(height: 8),
          TextField(
            controller: _note,
            enabled: !_busy && !_stale,
            maxLines: 3,
            maxLength: 300,
            decoration: const InputDecoration(
              labelText: 'Private note',
              hintText: 'Promised to pay after delivery',
            ),
          ),
          if (_error != null)
            Text(
              _error!,
              style: TextStyle(color: Theme.of(context).colorScheme.error),
            ),
        ],
      ),
      actions: [
        TextButton(
          onPressed: _busy ? null : () => Navigator.of(context).pop(),
          child: const Text('Cancel'),
        ),
        if (_stale)
          FilledButton(
            onPressed: () => Navigator.of(context).pop(_EditResult.refresh),
            child: const Text('Refresh collections'),
          )
        else
          FilledButton(
            onPressed: _busy ? null : _save,
            child: Text(_busy ? 'Saving…' : 'Save follow-up'),
          ),
      ],
    ),
  );
}
