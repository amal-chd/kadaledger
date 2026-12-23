import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/money.dart';
import '../../core/widgets/glass.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import 'item_form_sheet.dart';

/// Items you sell: stock on hand, low-stock alerts, stock value. (Billing › Items)
class ItemsView extends ConsumerStatefulWidget {
  const ItemsView({super.key});
  @override
  ConsumerState<ItemsView> createState() => _ItemsViewState();
}

class _ItemsViewState extends ConsumerState<ItemsView> {
  String _q = '';
  bool _lowOnly = false;

  Future<void> _add() async {
    final id = await showItemForm(context);
    if (id != null && mounted) openRecord(context, '/items/$id');
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final value = ref.watch(itemsProvider);
    return Scaffold(
      // The empty state carries its own add button.
      floatingActionButton: (value.value?.isEmpty ?? false)
          ? null
          : AboveTabBar(
              child: FloatingActionButton.extended(
                key: const Key('items.add'),
                heroTag: 'add-item',
                onPressed: _add,
                icon: const Icon(Icons.add_box_outlined),
                label: const Text('Add item'),
              ),
            ),
      body: AsyncBody<List<Item>>(
        value: value,
        onRetry: () => ref.invalidate(itemsProvider),
        data: (all) {
          if (all.isEmpty) {
            RecordPane.suggest(context, '/items', null);
            return EmptyState(
              icon: Icons.inventory_2_outlined,
              title: 'No items yet',
              body:
                  'Add the products you sell with their GST rate and opening stock. Invoices then reduce stock automatically.',
              action: FilledButton.icon(
                onPressed: _add,
                icon: const Icon(Icons.add_box_outlined),
                label: const Text('Add your first item'),
              ),
            );
          }
          final currency = ref.read(repositoryProvider).currency;
          // Stock value at purchase price, in minor units (exact).
          var value = 0;
          for (final i in all) {
            if (i.trackStock && i.purchasePrice != null && i.stock > 0) {
              value += (i.purchasePrice!.minor * i.stock).round();
            }
          }
          final low = all.where((i) => i.lowStock).length;
          final list = all.where((i) {
            if (_lowOnly && !i.lowStock) return false;
            final q = _q;
            return q.isEmpty ||
                i.name.toLowerCase().contains(q) ||
                (i.sku ?? '').toLowerCase().contains(q) ||
                (i.hsn ?? '').contains(q);
          }).toList();
          if (_q.isEmpty && list.isNotEmpty) {
            RecordPane.suggest(context, '/items', '/items/${list.first.id}');
          }
          return RefreshIndicator(
            onRefresh: () => ref.refresh(itemsProvider.future),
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
                  // Equal heights, whichever figure is longer.
                  child: IntrinsicHeight(
                    child: Row(
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: [
                        Expanded(
                          child: _Stat(
                            label: 'Stock value',
                            value: Money(value, currency).format(),
                          ),
                        ),
                        const SizedBox(width: Space.m),
                        Expanded(
                          child: InkWell(
                            key: const Key('items.lowFilter'),
                            borderRadius: BorderRadius.circular(Corner.panel),
                            onTap: () => setState(() => _lowOnly = !_lowOnly),
                            child: _Stat(
                              label: _lowOnly
                                  ? 'Low stock (showing)'
                                  : 'Low stock',
                              value: '$low',
                              warn: low > 0,
                              selected: _lowOnly,
                            ),
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
                Padding(
                  padding: const EdgeInsets.fromLTRB(
                    Space.l,
                    Space.m,
                    Space.l,
                    0,
                  ),
                  child: SearchBar(
                    hintText: 'Search name, SKU or HSN',
                    leading: const Icon(Icons.search_rounded),
                    elevation: const WidgetStatePropertyAll(0),
                    onChanged: (v) =>
                        setState(() => _q = v.trim().toLowerCase()),
                  ),
                ),
                SectionHeader(
                  '${list.length} ${list.length == 1 ? 'item' : 'items'}',
                  quiet: true,
                ),
                if (list.isEmpty)
                  EmptyState(
                    icon: Icons.search_off_rounded,
                    title: 'No matches',
                    body: _lowOnly
                        ? 'Nothing here is low on stock.'
                        : 'Try a different name, SKU or HSN.',
                  )
                else
                  Panel(
                    children: [
                      for (final i in list)
                        ListTile(
                          onTap: () => openRecord(context, '/items/${i.id}'),
                          selected: RecordPane.isShown(
                            context,
                            '/items/${i.id}',
                          ),
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: Space.l,
                            vertical: 2,
                          ),
                          leading: IconTile(
                            i.trackStock
                                ? Icons.inventory_2_rounded
                                : Icons.handyman_rounded,
                            color: t.colorScheme.primary,
                          ),
                          title: Text(
                            i.name,
                            style: const TextStyle(fontWeight: FontWeight.w600),
                          ),
                          subtitle: Text(
                            [
                              if (i.hsn != null) 'HSN ${i.hsn}',
                              'GST ${fmtQty(i.gstRate)}%',
                              if (i.salePrice != null) i.salePrice!.format(),
                            ].join(' · '),
                          ),
                          trailing: i.trackStock
                              ? TrailingPair(
                                  children: [
                                    Text(
                                      '${fmtQty(i.stock)} ${i.unit}',
                                      style: t.textTheme.titleSmall?.copyWith(
                                        fontWeight: FontWeight.w800,
                                        color: i.lowStock
                                            ? t.colorScheme.warningColor
                                            : null,
                                      ),
                                    ),
                                    if (i.lowStock)
                                      Text(
                                        'Low',
                                        style: t.textTheme.labelSmall?.copyWith(
                                          color: t.colorScheme.warningColor,
                                        ),
                                      ),
                                  ],
                                )
                              : Text(
                                  'Service',
                                  style: t.textTheme.labelMedium?.copyWith(
                                    color: t.colorScheme.onSurfaceVariant,
                                  ),
                                ),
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

class _Stat extends StatelessWidget {
  const _Stat({
    required this.label,
    required this.value,
    this.warn = false,
    this.selected = false,
  });
  final String label, value;
  final bool warn, selected;
  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Container(
      padding: const EdgeInsets.all(Space.l),
      decoration: BoxDecoration(
        color: t.colorScheme.panel,
        borderRadius: BorderRadius.circular(Corner.panel),
        border: Border.all(
          width: 1.5,
          color: selected ? t.colorScheme.primary : Colors.transparent,
        ),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            label,
            style: t.textTheme.labelMedium?.copyWith(
              color: t.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: 2),
          // A figure is read as one unit: shrink it rather than break it.
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(
              value,
              maxLines: 1,
              style: t.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w800,
                fontFeatures: const [FontFeature.tabularFigures()],
                color: warn ? t.colorScheme.warningColor : null,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
