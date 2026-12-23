import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/widgets/glass.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import 'item_form_sheet.dart';

/// What the shop chose for an invoice line: a saved item, or a line it will
/// describe itself.
class ItemChoice {
  const ItemChoice.item(Item this.item) : description = null;
  const ItemChoice.text(this.description) : item = null;
  final Item? item;

  /// What was typed in the search box, for a line without an item.
  final String? description;
}

/// A searchable list of items, with a way out for one-off lines and new items.
Future<ItemChoice?> pickItem(BuildContext context) =>
    showGlassSheet<ItemChoice>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) =>
          const FractionallySizedBox(heightFactor: 0.85, child: _Picker()),
    );

class _Picker extends ConsumerStatefulWidget {
  const _Picker();
  @override
  ConsumerState<_Picker> createState() => _PickerState();
}

class _PickerState extends ConsumerState<_Picker> {
  String _typed = '';
  String get _q => _typed.trim().toLowerCase();

  Future<void> _addNew() async {
    final id = await showItemForm(context, name: _typed.trim());
    if (id == null || !mounted) return;
    final all = await ref.refresh(itemsProvider.future);
    final it = all.where((i) => i.id == id).firstOrNull;
    if (!mounted || it == null) return;
    Navigator.pop(context, ItemChoice.item(it));
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final value = ref.watch(itemsProvider);
    final typed = _typed.trim();
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(Space.l, 0, Space.l, Space.s),
          child: TextField(
            key: const Key('picker.itemSearch'),
            autofocus: true,
            textInputAction: TextInputAction.search,
            decoration: const InputDecoration(
              hintText: 'Search name, SKU or HSN',
              prefixIcon: Icon(Icons.search_rounded),
            ),
            onChanged: (v) => setState(() => _typed = v),
          ),
        ),
        Expanded(
          child: AsyncBody<List<Item>>(
            value: value,
            onRetry: () => ref.invalidate(itemsProvider),
            data: (all) {
              final list =
                  all
                      .where(
                        (i) =>
                            _q.isEmpty ||
                            i.name.toLowerCase().contains(_q) ||
                            (i.sku ?? '').toLowerCase().contains(_q) ||
                            (i.hsn ?? '').contains(_q),
                      )
                      .toList()
                    ..sort(
                      (a, b) =>
                          a.name.toLowerCase().compareTo(b.name.toLowerCase()),
                    );
              final extras = <Widget>[
                ListTile(
                  key: const Key('picker.freeText'),
                  leading: const IconTile(Icons.edit_note_rounded),
                  title: Text(
                    typed.isEmpty
                        ? 'Type a description instead'
                        : 'Bill “$typed” without an item',
                  ),
                  subtitle: const Text('For one-off charges; no stock change'),
                  onTap: () => Navigator.pop(context, ItemChoice.text(typed)),
                ),
                ListTile(
                  key: const Key('picker.addItem'),
                  leading: const IconTile(Icons.add_box_outlined),
                  title: Text(
                    typed.isEmpty
                        ? 'Add a new item'
                        : 'Add “$typed” as an item',
                  ),
                  subtitle: const Text('Saved for next time, with its price'),
                  onTap: _addNew,
                ),
              ];
              return ListView(
                padding: EdgeInsets.only(
                  bottom: MediaQuery.viewInsetsOf(context).bottom + Space.l,
                ),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                children: [
                  for (final it in list)
                    ListTile(
                      leading: IconTile(
                        it.trackStock
                            ? Icons.inventory_2_rounded
                            : Icons.handyman_rounded,
                      ),
                      title: Text(it.name),
                      subtitle: Text(
                        [
                          if (it.salePrice != null) it.salePrice!.format(),
                          'GST ${fmtQty(it.gstRate)}%',
                        ].join(' · '),
                      ),
                      trailing: it.trackStock
                          ? Text(
                              '${fmtQty(it.stock)} ${it.unit}',
                              style: t.textTheme.labelLarge?.copyWith(
                                fontWeight: FontWeight.w700,
                                color: it.stock <= 0 || it.lowStock
                                    ? t.colorScheme.warningColor
                                    : null,
                              ),
                            )
                          : Text(
                              'Service',
                              style: t.textTheme.labelMedium?.copyWith(
                                color: t.colorScheme.onSurfaceVariant,
                              ),
                            ),
                      onTap: () => Navigator.pop(context, ItemChoice.item(it)),
                    ),
                  if (list.isEmpty && all.isNotEmpty)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(
                        Space.xl,
                        Space.m,
                        Space.xl,
                        Space.s,
                      ),
                      child: Text(
                        'No item matches “$typed”.',
                        style: t.textTheme.bodyMedium?.copyWith(
                          color: t.colorScheme.onSurfaceVariant,
                        ),
                      ),
                    ),
                  if (list.isNotEmpty) const Divider(height: Space.l),
                  ...extras,
                ],
              );
            },
          ),
        ),
      ],
    );
  }
}
