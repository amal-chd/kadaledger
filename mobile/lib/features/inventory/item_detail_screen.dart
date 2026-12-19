import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import 'item_form_sheet.dart';
import '../../core/input_formatters.dart';

/// One item: stock on hand, stock in / adjust, and every movement.
class ItemDetailScreen extends ConsumerWidget {
  const ItemDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(itemDetailProvider(id));
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(value.value?.item.name ?? 'Item'),
        actions: [
          if (value.hasValue)
            IconButton(
              tooltip: 'Edit',
              icon: const Icon(Icons.edit_outlined),
              onPressed: () =>
                  showItemForm(context, item: value.requireValue.item),
            ),
        ],
      ),
      body: AsyncBody<ItemDetail>(
        value: value,
        onRetry: () => ref.invalidate(itemDetailProvider(id)),
        data: (d) {
          final i = d.item;
          return RefreshIndicator(
            onRefresh: () => ref.refresh(itemDetailProvider(id).future),
            child: ListView(
              padding: const EdgeInsets.only(bottom: Space.xxl),
              children: [
                Container(
                  margin: const EdgeInsets.all(Space.l),
                  padding: const EdgeInsets.all(Space.xl),
                  decoration: BoxDecoration(
                    color: i.lowStock
                        ? t.colorScheme.warningColor.withValues(alpha: 0.1)
                        : t.colorScheme.panel,
                    borderRadius: BorderRadius.circular(Corner.hero),
                  ),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        i.trackStock ? 'In stock' : 'Service',
                        style: t.textTheme.titleSmall?.copyWith(
                          color: t.colorScheme.onSurfaceVariant,
                        ),
                      ),
                      if (i.trackStock) ...[
                        Text(
                          '${fmtQty(i.stock)} ${i.unit}',
                          key: const Key('item.stock'),
                          style: t.textTheme.displaySmall?.copyWith(
                            fontWeight: FontWeight.w700,
                            letterSpacing: -1.2,
                          ),
                        ),
                        if (i.lowStock)
                          Text(
                            'Low — alert at ${fmtQty(i.lowStockAlert ?? 0)}',
                            style: TextStyle(
                              color: t.colorScheme.warningColor,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                      ] else
                        const Text('No stock is tracked for services.'),
                      const SizedBox(height: Space.m),
                      Wrap(
                        spacing: Space.l,
                        runSpacing: Space.xs,
                        children: [
                          if (i.hsn != null) Text('HSN ${i.hsn}'),
                          Text('GST ${fmtQty(i.gstRate)}%'),
                          if (i.salePrice != null)
                            Text('Sells at ${i.salePrice!.format()}'),
                          if (i.purchasePrice != null)
                            Text('Buys at ${i.purchasePrice!.format()}'),
                        ],
                      ),
                      if (i.trackStock) ...[
                        const SizedBox(height: Space.l),
                        Row(
                          children: [
                            Expanded(
                              child: FilledButton.icon(
                                key: const Key('item.stockIn'),
                                onPressed: () => _move(context, i, 'PURCHASE'),
                                icon: const Icon(Icons.add_rounded),
                                label: const Text('Stock in'),
                              ),
                            ),
                            const SizedBox(width: Space.m),
                            Expanded(
                              child: OutlinedButton.icon(
                                key: const Key('item.adjust'),
                                onPressed: () =>
                                    _move(context, i, 'ADJUST_OUT'),
                                icon: const Icon(Icons.tune_rounded),
                                label: const Text('Adjust'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ],
                  ),
                ),
                const SectionHeader('Stock history'),
                if (d.movements.isEmpty)
                  const Padding(
                    padding: EdgeInsets.all(Space.l),
                    child: Text('No movements yet.'),
                  )
                else
                  Panel(
                    indent: Space.l,
                    children: [
                      for (final m in d.movements)
                        ListTile(
                          title: Text(m.label),
                          subtitle: Text(
                            [
                              DateFormat.yMMMd().add_jm().format(m.date),
                              if (m.note != null) m.note!,
                            ].join(' · '),
                          ),
                          trailing: Column(
                            mainAxisSize: MainAxisSize.min,
                            crossAxisAlignment: CrossAxisAlignment.end,
                            children: [
                              Text(
                                '${m.quantity > 0 ? '+' : ''}${fmtQty(m.quantity)}',
                                style: TextStyle(
                                  fontWeight: FontWeight.w800,
                                  color: m.quantity < 0
                                      ? t.colorScheme.creditColor
                                      : t.colorScheme.paymentColor,
                                ),
                              ),
                              Text(
                                '→ ${fmtQty(m.balance)}',
                                style: t.textTheme.labelSmall?.copyWith(
                                  color: t.colorScheme.onSurfaceVariant,
                                ),
                              ),
                            ],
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

  Future<void> _move(BuildContext context, Item item, String initialType) =>
      showGlassSheet<void>(
        context: context,
        isScrollControlled: true,
        useSafeArea: true,
        showDragHandle: true,
        builder: (_) => _StockMoveSheet(item: item, initialType: initialType),
      );
}

class _StockMoveSheet extends ConsumerStatefulWidget {
  const _StockMoveSheet({required this.item, required this.initialType});
  final Item item;
  final String initialType;
  @override
  ConsumerState<_StockMoveSheet> createState() => _StockMoveSheetState();
}

class _StockMoveSheetState extends ConsumerState<_StockMoveSheet> {
  late String _type = widget.initialType;
  final _qty = TextEditingController();
  final _note = TextEditingController();
  bool _busy = false;
  String? _error;
  String _key = newIdempotencyKey();

  Future<void> _save() async {
    if (_qty.text.trim().isEmpty) {
      return setState(() => _error = 'Enter a quantity');
    }
    if (_type != 'PURCHASE' && _note.text.trim().isEmpty) {
      return setState(() => _error = 'Add a reason for the adjustment');
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(repositoryProvider)
          .moveStock(
            widget.item.id,
            type: _type,
            quantity: _qty.text.trim(),
            note: _note.text,
            idempotencyKey: _key,
          );
      ref.invalidate(itemDetailProvider(widget.item.id));
      ref.invalidate(itemsProvider);
      if (!mounted) return;
      Navigator.pop(context);
      showSnack(context, 'Stock updated');
    } on ApiException catch (e) {
      if (!e.retryable) _key = newIdempotencyKey();
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              widget.item.name,
              style: t.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: Space.m),
            PillSegments<String>(
              options: const [
                (value: 'PURCHASE', label: 'Received', icon: null),
                (value: 'ADJUST_IN', label: 'Adjust +', icon: null),
                (value: 'ADJUST_OUT', label: 'Adjust −', icon: null),
              ],
              selected: _type,
              onChanged: (type) => setState(() {
                _type = type;
                _key = newIdempotencyKey();
              }),
            ),
            const SizedBox(height: Space.l),
            TextField(
              key: const Key('stock.qty'),
              controller: _qty,
              autofocus: true,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: amountInputFormatters,
              onChanged: (_) => _key = newIdempotencyKey(),
              decoration: InputDecoration(
                labelText: 'Quantity (${widget.item.unit})',
              ),
            ),
            const SizedBox(height: Space.m),
            TextField(
              controller: _note,
              maxLength: 200,
              decoration: InputDecoration(
                labelText: _type == 'PURCHASE'
                    ? 'Note (optional, e.g. supplier)'
                    : 'Reason (damaged, expired, count correction)',
              ),
            ),
            if (_error != null)
              Text(_error!, style: TextStyle(color: t.colorScheme.error)),
            const SizedBox(height: Space.m),
            FilledButton(
              key: const Key('stock.save'),
              onPressed: _busy ? null : _save,
              child: _busy
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5),
                    )
                  : const Text('Save'),
            ),
          ],
        ),
      ),
    );
  }
}
