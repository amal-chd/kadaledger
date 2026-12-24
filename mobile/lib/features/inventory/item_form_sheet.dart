import 'package:flutter/material.dart';

import '../../core/widgets/barcode_scan.dart';
import '../../core/widgets/glass.dart';
import '../../core/widgets/premium.dart';
import 'package:intl/intl.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/upgrade_sheet.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import '../../core/input_formatters.dart';

Future<String?> showItemForm(
  BuildContext context, {
  Item? item,
  String name = '',
}) => showGlassSheet<String>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  builder: (_) => ItemFormSheet(item: item, name: name),
);

/// Add / edit an item. Amounts and quantities are sent exactly as typed; the server
/// validates them and points at the field when something is wrong.
class ItemFormSheet extends ConsumerStatefulWidget {
  const ItemFormSheet({super.key, this.item, this.name = ''});
  final Item? item;

  /// What the shop already typed while searching, for a new item.
  final String name;
  @override
  ConsumerState<ItemFormSheet> createState() => _ItemFormSheetState();
}

class _ItemFormSheetState extends ConsumerState<ItemFormSheet> {
  late final _name = TextEditingController(
    text: widget.item?.name ?? widget.name,
  );
  late final _hsn = TextEditingController(text: widget.item?.hsn ?? '');
  late final _sku = TextEditingController(text: widget.item?.sku ?? '');
  late final _sale = TextEditingController(
    text: widget.item?.salePrice?.toDecimalString() ?? '',
  );
  late final _buy = TextEditingController(
    text: widget.item?.purchasePrice?.toDecimalString() ?? '',
  );
  final _opening = TextEditingController();
  late final _low = TextEditingController(
    text: widget.item?.lowStockAlert == null
        ? ''
        : fmtQty(widget.item!.lowStockAlert!),
  );
  late String _unit = widget.item?.unit ?? 'NOS';
  late num _rate = widget.item?.gstRate ?? 18;
  late bool _service = widget.item == null ? false : !widget.item!.trackStock;
  bool _busy = false;
  String? _error;
  String _key = newIdempotencyKey();

  @override
  void dispose() {
    for (final c in [_name, _hsn, _sku, _sale, _buy, _opening, _low]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _save() async {
    if (_name.text.trim().isEmpty) {
      return setState(() => _error = 'Enter a name');
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    final body = <String, dynamic>{
      'name': _name.text.trim(),
      'hsn': _hsn.text.trim(),
      'sku': _sku.text.trim(),
      'unit': _unit,
      'gstRate': _rate,
      'salePrice': _sale.text.trim(),
      'purchasePrice': _buy.text.trim(),
      'trackStock': !_service,
      'lowStockAlert': _service ? null : _low.text.trim(),
      if (widget.item == null && !_service)
        'openingStock': _opening.text.trim(),
    };
    try {
      final repo = ref.read(repositoryProvider);
      final item = widget.item == null
          ? await repo.addItem(body, idempotencyKey: _key)
          : await repo.updateItem(widget.item!.id, body);
      ref.invalidate(itemsProvider);
      if (widget.item != null) ref.invalidate(itemDetailProvider(item.id));
      if (!mounted) return;
      Navigator.pop(context, item.id);
      showSnack(context, widget.item == null ? 'Item added' : 'Item updated');
    } on ApiException catch (e) {
      if (!e.retryable) _key = newIdempotencyKey();
      if (e.proRequired) {
        if (mounted) await showUpgradeSheet(context, e.message);
        return;
      }
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _field(
    TextEditingController c,
    String label, {
    Key? key,
    String? hint,
    String? prefix,
    String? helper,
    bool decimal = false,
    bool digits = false,
    Widget? suffix,
  }) => TextField(
    key: key,
    controller: c,
    keyboardType: decimal
        ? const TextInputType.numberWithOptions(decimal: true)
        : digits
        ? TextInputType.number
        : null,
    inputFormatters: decimal
        ? amountInputFormatters
        : digits
        ? digitInputFormatters
        : null,
    textInputAction: TextInputAction.next,
    decoration: InputDecoration(
      labelText: label,
      hintText: hint,
      prefixText: prefix,
      helperText: helper,
      helperMaxLines: 2,
      suffixIcon: suffix,
    ),
  );

  Widget _pair(Widget a, Widget b) => Row(
    crossAxisAlignment: CrossAxisAlignment.start,
    children: [
      Expanded(child: a),
      const SizedBox(width: Space.m),
      Expanded(child: b),
    ],
  );

  Widget _heading(ThemeData t, String text) => Padding(
    padding: const EdgeInsets.only(top: Space.l, bottom: Space.s),
    child: Text(
      text,
      style: t.textTheme.titleSmall?.copyWith(
        fontWeight: FontWeight.w700,
        color: t.colorScheme.onSurfaceVariant,
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final currency = ref.read(repositoryProvider).currency;
    final symbol =
        '${NumberFormat.simpleCurrency(name: currency).currencySymbol} ';
    final isNew = widget.item == null;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              isNew ? 'New item' : 'Edit item',
              style: t.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: Space.l),
            TextField(
              key: const Key('item.name'),
              controller: _name,
              autofocus: isNew && _name.text.isEmpty,
              textCapitalization: TextCapitalization.sentences,
              textInputAction: TextInputAction.next,
              decoration: const InputDecoration(
                labelText: 'Name',
                hintText: 'e.g. Matta rice 5 kg',
                prefixIcon: Icon(Icons.inventory_2_outlined),
              ),
            ),
            const SizedBox(height: Space.m),
            PillSegments<bool>(
              key: const Key('item.kind'),
              options: const [
                (
                  value: false,
                  label: 'Product',
                  icon: Icons.inventory_2_rounded,
                ),
                (value: true, label: 'Service', icon: Icons.handyman_rounded),
              ],
              selected: _service,
              onChanged: (v) => setState(() => _service = v),
            ),
            Padding(
              padding: const EdgeInsets.only(top: Space.xs, left: 4),
              child: Text(
                _service
                    ? 'No stock is kept, e.g. delivery or repair.'
                    : 'Stock goes down with every invoice.',
                style: t.textTheme.bodySmall?.copyWith(
                  color: t.colorScheme.onSurfaceVariant,
                ),
              ),
            ),
            _heading(t, 'Price'),
            _pair(
              _field(
                _sale,
                'Sale price',
                key: const Key('item.sale'),
                prefix: symbol,
                decimal: true,
              ),
              _field(_buy, 'Purchase price', prefix: symbol, decimal: true),
            ),
            if (!_service) ...[
              _heading(t, 'Stock'),
              _pair(
                isNew
                    ? _field(
                        _opening,
                        'Opening stock',
                        key: const Key('item.opening'),
                        hint: '0',
                        decimal: true,
                      )
                    : _field(_low, 'Low-stock alert at', decimal: true),
                DropdownButtonFormField<String>(
                  borderRadius: BorderRadius.circular(18),
                  initialValue: _unit,
                  isExpanded: true,
                  decoration: const InputDecoration(labelText: 'Unit'),
                  selectedItemBuilder: (_) => [
                    for (final e in gstUnits.entries)
                      Text(e.key, overflow: TextOverflow.ellipsis),
                  ],
                  items: [
                    for (final e in gstUnits.entries)
                      DropdownMenuItem(
                        value: e.key,
                        child: Text(
                          '${e.key} · ${e.value}',
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                  ],
                  onChanged: (v) => setState(() => _unit = v ?? _unit),
                ),
              ),
              if (isNew) ...[
                const SizedBox(height: Space.m),
                _field(
                  _low,
                  'Low-stock alert at (optional)',
                  helper: 'We flag the item when stock falls to this.',
                  decimal: true,
                ),
              ],
            ],
            _heading(t, 'Tax and code'),
            _pair(
              _field(
                _hsn,
                _service ? 'SAC' : 'HSN',
                key: const Key('item.hsn'),
                hint: '4, 6 or 8 digits',
                digits: true,
              ),
              DropdownButtonFormField<num>(
                borderRadius: BorderRadius.circular(18),
                key: const Key('item.gst'),
                initialValue: gstRates.contains(_rate) ? _rate : 18,
                decoration: const InputDecoration(labelText: 'GST'),
                items: [
                  for (final r in gstRates)
                    DropdownMenuItem(value: r, child: Text('${fmtQty(r)}%')),
                ],
                onChanged: (v) => setState(() => _rate = v ?? _rate),
              ),
            ),
            const SizedBox(height: Space.m),
            _field(
              _sku,
              'SKU or barcode (optional)',
              helper: 'Scan it on a new invoice to add this item.',
              suffix: ScanFieldButton(controller: _sku),
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: Space.m),
                child: Text(
                  _error!,
                  style: TextStyle(color: t.colorScheme.error),
                ),
              ),
            const SizedBox(height: Space.xl),
            FilledButton(
              key: const Key('item.save'),
              onPressed: _busy ? null : _save,
              child: _busy
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5),
                    )
                  : Text(isNew ? 'Add item' : 'Save changes'),
            ),
          ],
        ),
      ),
    );
  }
}
