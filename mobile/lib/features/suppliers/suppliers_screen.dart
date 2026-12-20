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
import 'supplier_form_sheet.dart';

/// Supplier list (shown as a tab inside Khata).
class SuppliersView extends ConsumerStatefulWidget {
  const SuppliersView({super.key});
  @override
  ConsumerState<SuppliersView> createState() => _SuppliersViewState();
}

class _SuppliersViewState extends ConsumerState<SuppliersView> {
  String _q = '';

  Future<void> _add() async {
    final id = await showSupplierForm(context);
    if (id != null && mounted) openRecord(context, '/suppliers/$id');
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(suppliersProvider);
    return Scaffold(
      // The empty state carries its own add button.
      floatingActionButton: (value.value?.isEmpty ?? false)
          ? null
          : AboveTabBar(
              child: FloatingActionButton.extended(
                key: const Key('suppliers.add'),
                heroTag: 'add-supplier',
                onPressed: _add,
                icon: const Icon(Icons.add_business_outlined),
                label: const Text('Add supplier'),
              ),
            ),
      body: AsyncBody<List<Supplier>>(
        value: value,
        onRetry: () => ref.invalidate(suppliersProvider),
        data: (all) {
          if (all.isEmpty) {
            RecordPane.suggest(context, '/suppliers', null);
            return EmptyState(
              icon: Icons.local_shipping_outlined,
              title: 'No suppliers yet',
              body:
                  'Track what you owe wholesalers and vendors: purchases on credit and the payments you make.',
              action: FilledButton.icon(
                onPressed: _add,
                icon: const Icon(Icons.add_business_outlined),
                label: const Text('Add your first supplier'),
              ),
            );
          }
          final currency = ref.read(repositoryProvider).currency;
          final owe = all
              .where((s) => s.payable.isPositive)
              .fold(Money.zero(currency), (a, s) => a + s.payable);
          final list =
              all
                  .where(
                    (s) =>
                        _q.isEmpty ||
                        s.name.toLowerCase().contains(_q) ||
                        (s.phoneNumber ?? '').contains(_q),
                  )
                  .toList()
                ..sort((a, b) => b.payable.compareTo(a.payable));
          if (_q.isEmpty && list.isNotEmpty) {
            RecordPane.suggest(
              context,
              '/suppliers',
              '/suppliers/${list.first.id}',
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.refresh(suppliersProvider.future),
            child: ListView(
              // Room for the add button and the floating tab bar.
              padding: EdgeInsets.only(
                bottom: 96 + MediaQuery.paddingOf(context).bottom,
              ),
              children: [
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    Space.l,
                    Space.s,
                    Space.l,
                    0,
                  ),
                  child: SearchBar(
                    hintText: 'Search suppliers',
                    leading: const Icon(Icons.search_rounded),
                    elevation: const WidgetStatePropertyAll(0),
                    onChanged: (v) =>
                        setState(() => _q = v.trim().toLowerCase()),
                  ),
                ),
                SectionHeader(
                  '${list.length} ${list.length == 1 ? 'supplier' : 'suppliers'}',
                  quiet: true,
                  trailing: MoneyText(
                    owe,
                    prefix: 'You owe ',
                    style: Theme.of(context).textTheme.labelLarge?.copyWith(
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ),
                if (list.isEmpty)
                  const EmptyState(
                    icon: Icons.search_off_rounded,
                    title: 'No matches',
                    body: 'Try a different name or number.',
                  )
                else
                  Panel(
                    indent: 72,
                    children: [
                      for (final s in list)
                        ListTile(
                          onTap: () =>
                              openRecord(context, '/suppliers/${s.id}'),
                          selected: RecordPane.isShown(
                            context,
                            '/suppliers/${s.id}',
                          ),
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: Space.l,
                            vertical: 4,
                          ),
                          leading: CustomerAvatar(
                            name: s.name,
                            initials: s.initials,
                          ),
                          title: Text(
                            s.name,
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          subtitle: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                s.phoneNumber ?? 'No phone',
                                maxLines: 1,
                                overflow: TextOverflow.ellipsis,
                              ),
                              if (s.due != null)
                                Padding(
                                  padding: const EdgeInsets.only(top: 4),
                                  child: DueChip(s.due!),
                                ),
                            ],
                          ),
                          trailing: PayableText(s.payable),
                        ),
                    ],
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}

/// Supplier balance: positive = you owe them.
class PayableText extends StatelessWidget {
  const PayableText(this.payable, {super.key});
  final Money payable;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final color = payable.isPositive
        ? t.colorScheme.warningColor
        : payable.isNegative
        ? t.colorScheme.paymentColor
        : t.colorScheme.onSurfaceVariant;
    return TrailingPair(
      children: [
        MoneyText(
          payable.abs(),
          color: color,
          style: t.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
        ),
        Text(
          payable.isPositive
              ? 'You owe'
              : payable.isNegative
              ? 'Advance paid'
              : 'Settled',
          style: t.textTheme.labelSmall?.copyWith(
            color: t.colorScheme.onSurfaceVariant,
          ),
        ),
      ],
    );
  }
}
