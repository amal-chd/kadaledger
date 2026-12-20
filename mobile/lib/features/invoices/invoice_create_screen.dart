import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/gst_math.dart';
import '../../core/money.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/barcode_scan.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import '../../data/models.dart';
import '../customers/customer_picker.dart';
import '../../core/input_formatters.dart';

/// Issue an invoice. GST tax invoice when the business has a GSTIN (INR); otherwise a plain invoice.
class InvoiceCreateScreen extends ConsumerStatefulWidget {
  const InvoiceCreateScreen({super.key});
  @override
  ConsumerState<InvoiceCreateScreen> createState() =>
      _InvoiceCreateScreenState();
}

class _InvoiceCreateScreenState extends ConsumerState<InvoiceCreateScreen> {
  Customer? _customer;
  final _buyerGstin = TextEditingController();
  String? _pos;
  bool _inclusive = false;
  bool? _roundOff;
  final _notes = TextEditingController();
  final List<DraftLine> _lines = [DraftLine()];
  DateTime _date = DateTime.now();
  bool _busy = false;
  String? _error;
  String? _key;

  void _changed() {
    _key = null; // any edit makes it a new action
    setState(() {});
  }

  @override
  void dispose() {
    _buyerGstin.dispose();
    _notes.dispose();
    super.dispose();
  }

  Future<void> _submit(GstProfile gst, String currency) async {
    if (_customer == null) return setState(() => _error = 'Choose a customer');
    setState(() {
      _busy = true;
      _error = null;
    });
    _key ??= newIdempotencyKey();
    final gstMode = currency == 'INR' && gst.registered;
    final ymd = DateFormat('yyyy-MM-dd').format(_date);
    try {
      final inv = await ref.read(repositoryProvider).createInvoice({
        'customerId': _customer!.id,
        'issueDate': ymd,
        'dueDate': ymd,
        'taxInclusive': _inclusive,
        'roundOff': _roundOff ?? gst.roundOff,
        if (_notes.text.trim().isNotEmpty) 'notes': _notes.text.trim(),
        if (gstMode) ...{
          if (_buyerGstin.text.trim().isNotEmpty)
            'buyerGstin': _buyerGstin.text.trim(),
          'placeOfSupply': _placeOfSupply(gst),
        },
        'lines': [for (final l in _lines) l.toJson(gst: gstMode)],
      }, idempotencyKey: _key!);
      invalidateBilling(ref, customerId: _customer!.id, invoiceId: inv.id);
      if (!mounted) return;
      showSnack(context, 'Invoice ${inv.number} issued');
      context.pushReplacement('/invoices/${inv.id}');
    } on ApiException catch (e) {
      if (!e.retryable) _key = null;
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  String _placeOfSupply(GstProfile gst) =>
      _pos ?? gstinState(_buyerGstin.text) ?? gst.stateCode ?? '32';

  GstResult? _preview(GstProfile gst, String currency) {
    final ins = <GstLineIn>[];
    for (final l in _lines) {
      final q = parseQtyMilli(l.quantity);
      final p = Money.tryParseInput(
        l.unitPrice.isEmpty ? '0' : l.unitPrice,
        currency,
      );
      final d = Money.tryParseInput(
        l.discount.isEmpty ? '0' : l.discount,
        currency,
      );
      if (q == null || p == null || d == null) return null;
      ins.add(
        GstLineIn(
          qtyMilli: q,
          unitPriceMinor: p.minor,
          discountMinor: d.minor,
          rateBp: (l.gstRate * 100).round(),
        ),
      );
    }
    final gstMode = currency == 'INR' && gst.registered;
    final seller = gst.stateCode ?? '32';
    return computeGst(
      ins,
      sellerState: seller,
      placeOfSupply: gstMode ? _placeOfSupply(gst) : seller,
      taxInclusive: _inclusive,
      roundOff: _roundOff ?? gst.roundOff,
      decimals: Money.decimalsFor(currency),
    );
  }

  /// Scans a barcode and adds the item with that SKU: a new line, or one more
  /// on the line that already has it.
  Future<void> _scanItem(List<Item> items) async {
    final code = await scanBarcode(context);
    if (code == null || !mounted) return;
    final it = items.where((i) => (i.sku ?? '').trim() == code).firstOrNull;
    if (it == null) {
      showSnack(
        context,
        'No item has barcode $code. Add it to an item first.',
        error: true,
      );
      return;
    }
    final i = _lines.indexWhere((l) => l.item?.id == it.id);
    if (i >= 0) {
      final old = _lines[i];
      // A fresh object gives the line card fresh text fields.
      _lines[i] = DraftLine(
        item: old.item,
        description: old.description,
        hsn: old.hsn,
        quantity: fmtQty((double.tryParse(old.quantity) ?? 0) + 1),
        unitPrice: old.unitPrice,
        discount: old.discount,
        gstRate: old.gstRate,
      );
    } else {
      final line = DraftLine(
        item: it,
        description: it.name,
        hsn: it.hsn ?? '',
        unitPrice: it.salePrice?.toDecimalString() ?? '',
        gstRate: it.gstRate,
      );
      final last = _lines.lastOrNull;
      final blank =
          last != null &&
          last.item == null &&
          last.description.trim().isEmpty &&
          last.unitPrice.trim().isEmpty;
      if (blank) {
        _lines[_lines.length - 1] = line;
      } else {
        _lines.add(line);
      }
    }
    _changed();
    showSnack(context, 'Added ${it.name}');
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final currency = ref.read(repositoryProvider).currency;
    return Scaffold(
      appBar: AppBar(title: const Text('New invoice')),
      body: AsyncBody<GstProfile>(
        value: ref.watch(gstProfileProvider),
        onRetry: () => ref.invalidate(gstProfileProvider),
        data: (gst) {
          final gstMode = currency == 'INR' && gst.registered;
          final items = ref.watch(itemsProvider).value ?? const <Item>[];
          final preview = _preview(gst, currency);
          final gstinTyped = _buyerGstin.text.trim();
          final gstinBad =
              gstinTyped.length >= 15 && gstinState(gstinTyped) == null;
          final pos = _placeOfSupply(gst);
          Money m(int v) => Money(v, currency);
          final form = <Widget>[
            if (!gstMode && currency == 'INR')
              Card(
                color: t.colorScheme.warningColor.withValues(alpha: 0.08),
                child: ListTile(
                  leading: Icon(
                    Icons.info_outline_rounded,
                    color: t.colorScheme.warningColor,
                  ),
                  title: const Text('Add your GSTIN to issue GST tax invoices'),
                  subtitle: const Text(
                    'Settings › GST details. Without it this is a plain invoice.',
                  ),
                  onTap: () => context.push('/settings/gst'),
                ),
              ),
            Panel(
              margin: EdgeInsets.zero,
              children: [
                ListTile(
                  key: const Key('invoice.customer'),
                  leading: const IconTile(Icons.person_rounded),
                  title: Text(
                    _customer?.name ?? 'Choose customer',
                    style: TextStyle(
                      fontWeight: _customer == null
                          ? FontWeight.w400
                          : FontWeight.w700,
                    ),
                  ),
                  subtitle: _customer?.phoneNumber == null
                      ? null
                      : Text(_customer!.phoneNumber!),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () async {
                    final c = await pickCustomer(context);
                    if (c != null) {
                      _customer = c;
                      _changed();
                    }
                  },
                ),
                ListTile(
                  leading: const IconTile(Icons.event_rounded),
                  title: Text(DateFormat.yMMMd().format(_date)),
                  subtitle: const Text('Invoice date'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () async {
                    final d = await showDatePicker(
                      context: context,
                      initialDate: _date,
                      firstDate: DateTime(DateTime.now().year - 1),
                      lastDate: DateTime.now(),
                    );
                    if (d != null) {
                      _date = d;
                      _changed();
                    }
                  },
                ),
              ],
            ),
            const SizedBox(height: Space.m),
            if (gstMode) ...[
              TextField(
                key: const Key('invoice.gstin'),
                controller: _buyerGstin,
                maxLength: 15,
                textCapitalization: TextCapitalization.characters,
                onChanged: (_) {
                  _pos = null;
                  _changed();
                },
                decoration: InputDecoration(
                  labelText: 'Customer GSTIN (B2B, optional)',
                  counterText: '',
                  errorText: gstinBad
                      ? 'GSTIN check digit doesn’t match — please re-check'
                      : null,
                ),
              ),
              const SizedBox(height: Space.m),
              DropdownButtonFormField<String>(
                borderRadius: BorderRadius.circular(18),
                initialValue: gstStates.containsKey(pos) ? pos : null,
                isExpanded: true,
                decoration: InputDecoration(
                  labelText: 'Place of supply',
                  helperText: pos == (gst.stateCode ?? '32')
                      ? 'Same state → CGST + SGST'
                      : 'Other state → IGST',
                ),
                items: [
                  for (final e in gstStates.entries)
                    DropdownMenuItem(
                      value: e.key,
                      child: Text(
                        '${e.key} · ${e.value}',
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                ],
                onChanged: (v) {
                  _pos = v;
                  _changed();
                },
              ),
              const SizedBox(height: Space.m),
            ],
            Panel(
              margin: EdgeInsets.zero,
              indent: Space.l,
              children: [
                if (gstMode)
                  SwitchListTile(
                    title: const Text('Prices include GST'),
                    value: _inclusive,
                    onChanged: (v) {
                      _inclusive = v;
                      _changed();
                    },
                  ),
                SwitchListTile(
                  title: const Text('Round off to the rupee'),
                  value: _roundOff ?? gst.roundOff,
                  onChanged: (v) {
                    _roundOff = v;
                    _changed();
                  },
                ),
              ],
            ),
            const SectionHeader('Items', inset: 4),
            for (var i = 0; i < _lines.length; i++)
              _LineCard(
                key: ObjectKey(_lines[i]),
                line: _lines[i],
                index: i,
                items: items,
                gstMode: gstMode,
                currency: currency,
                onChanged: _changed,
                onRemove: _lines.length == 1
                    ? null
                    : () {
                        _lines.removeAt(i);
                        _changed();
                      },
              ),
            Wrap(
              spacing: Space.s,
              children: [
                TextButton.icon(
                  key: const Key('invoice.addLine'),
                  onPressed: () {
                    _lines.add(DraftLine());
                    _changed();
                  },
                  icon: const Icon(Icons.add_rounded),
                  label: const Text('Add line'),
                ),
                if (items.any((i) => (i.sku ?? '').trim().isNotEmpty))
                  TextButton.icon(
                    key: const Key('invoice.scan'),
                    onPressed: () => _scanItem(items),
                    icon: const Icon(Icons.qr_code_scanner_rounded),
                    label: const Text('Scan item'),
                  ),
              ],
            ),
            TextField(
              controller: _notes,
              maxLines: 2,
              maxLength: 2000,
              decoration: const InputDecoration(
                labelText: 'Notes / terms (optional)',
                counterText: '',
              ),
            ),
          ];
          final totals = <Widget>[
            Card(
              child: Padding(
                padding: const EdgeInsets.all(Space.l),
                child: preview == null
                    ? const Text(
                        'Enter quantities and prices like 2 or 120.50 to see the total.',
                      )
                    : Column(
                        children: [
                          _row('Taxable value', m(preview.taxable).format()),
                          if (gstMode && preview.interState)
                            _row('IGST', m(preview.igst).format()),
                          if (gstMode && !preview.interState) ...[
                            _row('CGST', m(preview.cgst).format()),
                            _row('SGST', m(preview.sgst).format()),
                          ],
                          if (!gstMode) _row('Tax', m(preview.tax).format()),
                          if (preview.roundOff != 0)
                            _row(
                              'Round off',
                              '${preview.roundOff > 0 ? '+' : '−'}${m(preview.roundOff.abs()).format()}',
                            ),
                          const Divider(),
                          _row('Total', m(preview.total).format(), bold: true),
                        ],
                      ),
              ),
            ),
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(top: Space.m),
                child: Text(
                  _error!,
                  key: const Key('invoice.error'),
                  style: TextStyle(
                    color: t.colorScheme.error,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
          ];
          return LayoutBuilder(
            builder: (_, box) {
              final beside = box.maxWidth >= 760;
              return Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Expanded(
                    key: const ValueKey('form'),
                    child: ListView(
                      padding: const EdgeInsets.fromLTRB(
                        Space.l,
                        Space.s,
                        Space.l,
                        120,
                      ),
                      children: [
                        ...form,
                        if (!beside) ...[
                          const SizedBox(height: Space.l),
                          ...totals,
                        ],
                      ],
                    ),
                  ),
                  // The total stays in view while lines are added.
                  if (beside)
                    SizedBox(
                      width: 340,
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.fromLTRB(
                          0,
                          Space.s,
                          Space.l,
                          Space.l,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: totals,
                        ),
                      ),
                    ),
                ],
              );
            },
          );
        },
      ),
      bottomNavigationBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(
            Space.l,
            Space.s,
            Space.l,
            Space.s,
          ),
          child: FilledButton(
            key: const Key('invoice.issue'),
            onPressed: _busy || ref.watch(gstProfileProvider).value == null
                ? null
                : () => _submit(
                    ref.read(gstProfileProvider).requireValue,
                    currency,
                  ),
            child: _busy
                ? const SizedBox(
                    width: 22,
                    height: 22,
                    child: CircularProgressIndicator(strokeWidth: 2.5),
                  )
                : const Text('Issue invoice'),
          ),
        ),
      ),
    );
  }

  Widget _row(String k, String v, {bool bold = false}) => Padding(
    padding: const EdgeInsets.symmetric(vertical: 3),
    child: Row(
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(
          k,
          style: TextStyle(
            fontWeight: bold ? FontWeight.w800 : FontWeight.w400,
            fontSize: bold ? 18 : null,
          ),
        ),
        Text(
          v,
          style: TextStyle(
            fontWeight: bold ? FontWeight.w800 : FontWeight.w600,
            fontSize: bold ? 18 : null,
          ),
        ),
      ],
    ),
  );
}

class _LineCard extends StatefulWidget {
  const _LineCard({
    super.key,
    required this.line,
    required this.index,
    required this.items,
    required this.gstMode,
    required this.currency,
    required this.onChanged,
    this.onRemove,
  });
  final DraftLine line;
  final int index;
  final List<Item> items;
  final bool gstMode;
  final String currency;
  final VoidCallback onChanged;
  final VoidCallback? onRemove;

  @override
  State<_LineCard> createState() => _LineCardState();
}

class _LineCardState extends State<_LineCard> {
  late final _desc = TextEditingController(text: widget.line.description);
  late final _qty = TextEditingController(text: widget.line.quantity);
  late final _price = TextEditingController(text: widget.line.unitPrice);
  late final _disc = TextEditingController(text: widget.line.discount);
  late final _hsn = TextEditingController(text: widget.line.hsn);

  @override
  void dispose() {
    for (final c in [_desc, _qty, _price, _disc, _hsn]) {
      c.dispose();
    }
    super.dispose();
  }

  void _pickItem(Item? it) {
    final l = widget.line;
    l.item = it;
    if (it != null) {
      l.description = it.name;
      l.hsn = it.hsn ?? '';
      l.unitPrice = it.salePrice?.toDecimalString() ?? '';
      l.gstRate = it.gstRate;
      _desc.text = l.description;
      _hsn.text = l.hsn;
      _price.text = l.unitPrice;
    }
    widget.onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.line;
    final t = Theme.of(context);
    const dec = TextInputType.numberWithOptions(decimal: true);
    final it = l.item;
    final short =
        it != null &&
        it.trackStock &&
        (double.tryParse(l.quantity) ?? 0) > it.stock;
    return Card(
      margin: const EdgeInsets.symmetric(vertical: Space.s),
      child: Padding(
        padding: const EdgeInsets.all(Space.m),
        child: Column(
          children: [
            Row(
              children: [
                Expanded(
                  child: DropdownButtonFormField<String?>(
                    borderRadius: BorderRadius.circular(18),
                    key: Key('line${widget.index}.item'),
                    initialValue: it?.id,
                    isExpanded: true,
                    decoration: const InputDecoration(
                      labelText: 'Item',
                      isDense: true,
                    ),
                    items: [
                      const DropdownMenuItem<String?>(
                        value: null,
                        child: Text('Free text line'),
                      ),
                      for (final i in widget.items)
                        DropdownMenuItem<String?>(
                          value: i.id,
                          child: Text(
                            i.trackStock
                                ? '${i.name} (${fmtQty(i.stock)} ${i.unit})'
                                : i.name,
                            overflow: TextOverflow.ellipsis,
                          ),
                        ),
                    ],
                    onChanged: (id) => _pickItem(
                      widget.items.where((i) => i.id == id).firstOrNull,
                    ),
                  ),
                ),
                if (widget.onRemove != null)
                  IconButton(
                    tooltip: 'Remove line',
                    onPressed: widget.onRemove,
                    icon: const Icon(Icons.delete_outline_rounded),
                  ),
              ],
            ),
            if (it == null) ...[
              const SizedBox(height: Space.s),
              TextField(
                controller: _desc,
                decoration: const InputDecoration(
                  labelText: 'Description',
                  isDense: true,
                ),
                onChanged: (v) {
                  l.description = v;
                  widget.onChanged();
                },
              ),
            ],
            const SizedBox(height: Space.s),
            Row(
              children: [
                Expanded(
                  child: TextField(
                    key: Key('line${widget.index}.qty'),
                    controller: _qty,
                    keyboardType: dec,
                    inputFormatters: amountInputFormatters,
                    decoration: const InputDecoration(
                      labelText: 'Qty',
                      isDense: true,
                    ),
                    onChanged: (v) {
                      l.quantity = v;
                      widget.onChanged();
                    },
                  ),
                ),
                const SizedBox(width: Space.s),
                Expanded(
                  child: TextField(
                    key: Key('line${widget.index}.price'),
                    controller: _price,
                    keyboardType: dec,
                    inputFormatters: amountInputFormatters,
                    decoration: const InputDecoration(
                      labelText: 'Price',
                      isDense: true,
                    ),
                    onChanged: (v) {
                      l.unitPrice = v;
                      widget.onChanged();
                    },
                  ),
                ),
                const SizedBox(width: Space.s),
                Expanded(
                  child: TextField(
                    controller: _disc,
                    keyboardType: dec,
                    inputFormatters: amountInputFormatters,
                    decoration: const InputDecoration(
                      labelText: 'Discount',
                      isDense: true,
                    ),
                    onChanged: (v) {
                      l.discount = v;
                      widget.onChanged();
                    },
                  ),
                ),
              ],
            ),
            const SizedBox(height: Space.s),
            Row(
              children: [
                if (widget.gstMode) ...[
                  Expanded(
                    child: TextField(
                      controller: _hsn,
                      keyboardType: TextInputType.number,
                      inputFormatters: digitInputFormatters,
                      decoration: const InputDecoration(
                        labelText: 'HSN',
                        isDense: true,
                      ),
                      onChanged: (v) {
                        l.hsn = v;
                        widget.onChanged();
                      },
                    ),
                  ),
                  const SizedBox(width: Space.s),
                ],
                Expanded(
                  child: DropdownButtonFormField<num>(
                    borderRadius: BorderRadius.circular(18),
                    initialValue: gstRates.contains(l.gstRate) ? l.gstRate : 18,
                    decoration: InputDecoration(
                      labelText: widget.gstMode ? 'GST' : 'Tax',
                      isDense: true,
                    ),
                    items: [
                      for (final r in gstRates)
                        DropdownMenuItem(
                          value: r,
                          child: Text('${fmtQty(r)}%'),
                        ),
                    ],
                    onChanged: (v) {
                      l.gstRate = v ?? l.gstRate;
                      widget.onChanged();
                    },
                  ),
                ),
              ],
            ),
            if (short)
              Padding(
                padding: const EdgeInsets.only(top: Space.s),
                child: Text(
                  'Only ${fmtQty(it.stock)} ${it.unit} in stock',
                  style: TextStyle(color: t.colorScheme.warningColor),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
