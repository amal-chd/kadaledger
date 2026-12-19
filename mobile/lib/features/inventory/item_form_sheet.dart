import 'package:flutter/material.dart';

import '../../core/widgets/barcode_scan.dart';
import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import '../../core/input_formatters.dart';

Future<String?> showItemForm(BuildContext context, {Item? item}) =>
    showGlassSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => ItemFormSheet(item: item),
    );

/// Add / edit an item. Amounts and quantities are sent exactly as typed; the server
/// validates them and points at the field when something is wrong.
class ItemFormSheet extends ConsumerStatefulWidget {
  const ItemFormSheet({super.key, this.item});
  final Item? item;
  @override
  ConsumerState<ItemFormSheet> createState() => _ItemFormSheetState();
}

class _ItemFormSheetState extends ConsumerState<ItemFormSheet> {
  late final _name = TextEditingController(text: widget.item?.name ?? '');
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
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  InputDecoration _dec(String label, {String? hint, IconData? icon}) =>
      InputDecoration(
        labelText: label,
        hintText: hint,
        prefixIcon: icon == null ? null : Icon(icon),
      );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final currency = ref.read(repositoryProvider).currency;
    const decimalKb = TextInputType.numberWithOptions(decimal: true);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              widget.item == null ? 'New item' : 'Edit item',
              style: t.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: Space.l),
            TextField(
              key: const Key('item.name'),
              controller: _name,
              autofocus: widget.item == null,
              textCapitalization: TextCapitalization.sentences,
              decoration: _dec('Name', icon: Icons.inventory_2_outlined),
            ),
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('This is a service'),
              subtitle: const Text(
                'No stock is tracked (e.g. delivery, repair)',
              ),
              value: _service,
              onChanged: (v) => setState(() => _service = v),
            ),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('item.hsn'),
                    controller: _hsn,
                    keyboardType: TextInputType.number,
                    inputFormatters: digitInputFormatters,
                    decoration: _dec('HSN / SAC', hint: '4, 6 or 8 digits'),
                  ),
                ),
                const SizedBox(width: Space.m),
                Expanded(
                  child: DropdownButtonFormField<num>(
                    borderRadius: BorderRadius.circular(18),
                    key: const Key('item.gst'),
                    initialValue: gstRates.contains(_rate) ? _rate : 18,
                    decoration: _dec('GST'),
                    items: [
                      for (final r in gstRates)
                        DropdownMenuItem(
                          value: r,
                          child: Text('${fmtQty(r)}%'),
                        ),
                    ],
                    onChanged: (v) => setState(() => _rate = v ?? _rate),
                  ),
                ),
              ],
            ),
            const SizedBox(height: Space.m),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: const Key('item.sale'),
                    controller: _sale,
                    keyboardType: decimalKb,
                    inputFormatters: amountInputFormatters,
                    decoration: _dec('Sale price ($currency)'),
                  ),
                ),
                const SizedBox(width: Space.m),
                Expanded(
                  child: TextField(
                    controller: _buy,
                    keyboardType: decimalKb,
                    inputFormatters: amountInputFormatters,
                    decoration: _dec('Purchase price'),
                  ),
                ),
              ],
            ),
            const SizedBox(height: Space.m),
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String>(
                    borderRadius: BorderRadius.circular(18),
                    initialValue: _unit,
                    isExpanded: true,
                    decoration: _dec('Unit'),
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
                const SizedBox(width: Space.m),
                Expanded(
                  child: TextField(
                    controller: _sku,
                    decoration: _dec(
                      'SKU / barcode',
                    ).copyWith(suffixIcon: ScanFieldButton(controller: _sku)),
                  ),
                ),
              ],
            ),
            if (!_service) ...[
              const SizedBox(height: Space.m),
              Row(
                children: [
                  if (widget.item == null) ...[
                    Expanded(
                      child: TextField(
                        key: const Key('item.opening'),
                        controller: _opening,
                        keyboardType: decimalKb,
                        inputFormatters: amountInputFormatters,
                        decoration: _dec('Opening stock'),
                      ),
                    ),
                    const SizedBox(width: Space.m),
                  ],
                  Expanded(
                    child: TextField(
                      controller: _low,
                      keyboardType: decimalKb,
                      inputFormatters: amountInputFormatters,
                      decoration: _dec('Low-stock alert at'),
                    ),
                  ),
                ],
              ),
            ],
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: Space.m),
                child: Text(
                  _error!,
                  style: TextStyle(color: t.colorScheme.error),
                ),
              ),
            const SizedBox(height: Space.l),
            FilledButton(
              key: const Key('item.save'),
              onPressed: _busy ? null : _save,
              child: _busy
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5),
                    )
                  : Text(widget.item == null ? 'Add item' : 'Save changes'),
            ),
          ],
        ),
      ),
    );
  }
}
