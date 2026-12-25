import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/money.dart';
import '../../core/widgets/glass.dart';
import '../../core/widgets/due_chip.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import 'customer_form_sheet.dart';

enum CustomerFilter { all, toCollect, overdue, advance, overLimit }

class CustomersScreen extends ConsumerStatefulWidget {
  const CustomersScreen({super.key, this.embedded = false});

  /// Inside the Khata tabs: no app bar of its own.
  final bool embedded;
  @override
  ConsumerState<CustomersScreen> createState() => _CustomersScreenState();
}

class _CustomersScreenState extends ConsumerState<CustomersScreen> {
  String _query = '';
  CustomerFilter _filter = CustomerFilter.all;

  List<Customer> _apply(List<Customer> all) {
    final q = _query.trim().toLowerCase();
    final digits = q.replaceAll(RegExp(r'\D'), '');
    final list = all.where((c) {
      final matches =
          q.isEmpty ||
          c.name.toLowerCase().contains(q) ||
          (digits.isNotEmpty &&
              (c.phoneNumber ?? '')
                  .replaceAll(RegExp(r'\D'), '')
                  .contains(digits));
      final filtered = switch (_filter) {
        CustomerFilter.all => true,
        CustomerFilter.toCollect => c.balance.isPositive,
        CustomerFilter.overdue => c.due?.overdue ?? false,
        CustomerFilter.advance => c.balance.isNegative,
        CustomerFilter.overLimit => c.isOverLimit,
      };
      return matches && filtered;
    }).toList()..sort((a, b) => b.balance.compareTo(a.balance));
    return list;
  }

  Future<void> _add() async {
    final id = await showCustomerForm(context);
    if (id != null && mounted) openRecord(context, '/customers/$id');
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(customersProvider);
    return Scaffold(
      appBar: widget.embedded ? null : AppBar(title: const Text('Customers')),
      // The empty state carries its own add button.
      floatingActionButton: (value.value?.isEmpty ?? false)
          ? null
          : AboveTabBar(
              child: FloatingActionButton.extended(
                key: const Key('customers.add'),
                heroTag: 'add-customer',
                onPressed: _add,
                icon: const Icon(Icons.person_add_alt_1_rounded),
                label: const Text('Add customer'),
              ),
            ),
      body: AsyncBody<List<Customer>>(
        value: value,
        onRetry: () => ref.invalidate(customersProvider),
        data: (all) {
          if (all.isEmpty) {
            RecordPane.suggest(context, '/customers', null);
            return EmptyState(
              icon: Icons.people_outline_rounded,
              title: 'No customers yet',
              body:
                  'Add the people who buy on credit. Their balances update as you record entries.',
              action: FilledButton.icon(
                onPressed: _add,
                icon: const Icon(Icons.person_add_alt_1_rounded),
                label: const Text('Add your first customer'),
              ),
            );
          }
          final list = _apply(all);
          final collect = all
              .where((c) => c.balance.isPositive)
              .fold(
                Money.zero(ref.read(repositoryProvider).currency),
                (s, c) => s + c.balance,
              );
          if (_query.isEmpty && list.isNotEmpty) {
            RecordPane.suggest(
              context,
              '/customers',
              '/customers/${list.first.id}',
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.refresh(customersProvider.future),
            child: CustomScrollView(
              slivers: [
                SliverToBoxAdapter(
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(
                      Space.l,
                      Space.s,
                      Space.l,
                      0,
                    ),
                    child: SearchBar(
                      key: const Key('customers.search'),
                      hintText: 'Search name or phone',
                      leading: const Icon(Icons.search_rounded),
                      elevation: const WidgetStatePropertyAll(0),
                      onChanged: (v) => setState(() => _query = v),
                    ),
                  ),
                ),
                SliverToBoxAdapter(
                  child: SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.fromLTRB(
                      Space.l,
                      Space.m,
                      Space.l,
                      0,
                    ),
                    child: Row(
                      children: [
                        for (final f in CustomerFilter.values)
                          Padding(
                            padding: const EdgeInsets.only(right: Space.s),
                            child: FilterChip(
                              label: Text(switch (f) {
                                CustomerFilter.all => 'All (${all.length})',
                                CustomerFilter.toCollect =>
                                  'To collect (${all.where((c) => c.balance.isPositive).length})',
                                CustomerFilter.overdue =>
                                  'Overdue (${all.where((c) => c.due?.overdue ?? false).length})',
                                CustomerFilter.advance =>
                                  'Advance (${all.where((c) => c.balance.isNegative).length})',
                                CustomerFilter.overLimit =>
                                  'Over limit (${all.where((c) => c.isOverLimit).length})',
                              }),
                              selected: _filter == f,
                              onSelected: (_) => setState(() => _filter = f),
                            ),
                          ),
                      ],
                    ),
                  ),
                ),
                SliverToBoxAdapter(
                  child: SectionHeader(
                    '${list.length} shown',
                    quiet: true,
                    trailing: MoneyText(
                      collect,
                      prefix: 'To collect ',
                      style: Theme.of(context).textTheme.labelLarge?.copyWith(
                        fontWeight: FontWeight.w700,
                      ),
                    ),
                  ),
                ),
                if (list.isEmpty)
                  const SliverFillRemaining(
                    hasScrollBody: false,
                    child: EmptyState(
                      icon: Icons.search_off_rounded,
                      title: 'No matches',
                      body: 'Try a different name, number or filter.',
                    ),
                  )
                else
                  SliverList.separated(
                    itemCount: list.length,
                    separatorBuilder: (_, _) => const SizedBox.shrink(),
                    itemBuilder: (_, i) => PanelRow(
                      index: i,
                      count: list.length,
                      child: _CustomerTile(list[i]),
                    ),
                  ),
                // Room for the add button and the floating tab bar.
                SliverToBoxAdapter(
                  child: SizedBox(
                    height: 96 + MediaQuery.paddingOf(context).bottom,
                  ),
                ),
              ],
            ),
          );
        },
      ),
    );
  }
}

class _CustomerTile extends StatelessWidget {
  const _CustomerTile(this.c);
  final Customer c;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    // Very large text leaves no room for name and balance side by side.
    final stacked = MediaQuery.textScalerOf(context).scale(10) > 15;
    return ListTile(
      onTap: () => openRecord(context, '/customers/${c.id}'),
      selected: RecordPane.isShown(context, '/customers/${c.id}'),
      contentPadding: const EdgeInsets.symmetric(
        horizontal: Space.l,
        vertical: 4,
      ),
      leading: CustomerAvatar(name: c.name, initials: c.initials),
      title: Text(
        c.name,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: const TextStyle(fontWeight: FontWeight.w600),
      ),
      subtitle: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            c.phoneNumber ?? 'No phone',
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
          if (stacked) BalanceText(c.balance),
          if (c.due != null || c.isOverLimit)
            Padding(
              padding: const EdgeInsets.only(top: 4),
              child: Wrap(
                spacing: Space.s,
                runSpacing: 4,
                children: [
                  if (c.due != null) DueChip(c.due!),
                  if (c.isOverLimit)
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 6,
                        vertical: 1,
                      ),
                      decoration: BoxDecoration(
                        color: t.colorScheme.warningColor.withValues(
                          alpha: 0.14,
                        ),
                        borderRadius: BorderRadius.circular(6),
                      ),
                      child: Text(
                        'Over limit',
                        style: t.textTheme.labelSmall?.copyWith(
                          color: t.colorScheme.warningColor,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
      trailing: stacked ? null : BalanceText(c.balance),
    );
  }
}
