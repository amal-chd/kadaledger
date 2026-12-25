import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/upgrade_sheet.dart';
import '../../core/gst_math.dart';
import '../../core/money.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/barcode_scan.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import '../../data/models.dart';
import '../customers/customer_picker.dart';
import '../inventory/item_picker.dart';
import '../../core/input_formatters.dart';

/// Issue an invoice. GST tax invoice when the business has a GSTIN (INR); otherwise a plain invoice.
class InvoiceCreateScreen extends ConsumerStatefulWidget {
  const InvoiceCreateScreen({super.key, this.customerId});

  /// Picked up front when the invoice is started from a customer's page.
  final String? customerId;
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

  bool _tried = false;

  /// The customer named in the link is filled in once, when the list arrives.
  bool _seeded = false;

  /// What still stops the invoice from being issued, in the shop's words.
  String? _problem(GstResult? preview) {
    if (_customer == null) return 'Choose who this invoice is for';
    for (var i = 0; i < _lines.length; i++) {
      final l = _lines[i];
      final n = _lines.length == 1 ? 'the line' : 'line ${i + 1}';
      if (l.item == null && l.description.trim().isEmpty) {
        return 'Choose an item or type a description for $n';
      }
      final q = parseQtyMilli(l.quantity);
      if (q == null || q <= 0) return 'Enter a quantity for $n';
      if (l.unitPrice.trim().isEmpty) return 'Enter a price for $n';
    }
    if (preview == null) {
      return 'Check the amounts: use numbers like 2 or 120.50';
    }
    return null;
  }

  /// Puts a chosen item on a new line, or on the empty line that is waiting.
  void _addChoice(ItemChoice c) {
    final line = DraftLine(
      item: c.item,
      description: c.item?.name ?? c.description ?? '',
      hsn: c.item?.hsn ?? '',
      unitPrice: c.item?.salePrice?.toDecimalString() ?? '',
      gstRate: c.item?.gstRate ?? 18,
    );
    final last = _lines.lastOrNull;
    if (last != null && _blank(last)) {
      _lines[_lines.length - 1] = line;
    } else {
      _lines.add(line);
    }
    _changed();
  }

  static bool _blank(DraftLine l) =>
      l.item == null &&
      l.description.trim().isEmpty &&
      l.unitPrice.trim().isEmpty;

  Future<void> _addLine() async {
    final c = await pickItem(context);
    if (c != null && mounted) _addChoice(c);
  }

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
    final problem = _problem(_preview(gst, currency));
    if (problem != null) {
      return setState(() {
        _tried = true;
        _error = problem;
      });
    }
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
      if (e.proRequired) {
        if (mounted) await showUpgradeSheet(context, e.message);
        return;
      }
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
      if (last != null && _blank(last)) {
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
    final wanted = widget.customerId;
    if (wanted != null && !_seeded) {
      final all = ref.watch(customersProvider).value;
      if (all != null) {
        _seeded = true;
        _customer ??= all.where((c) => c.id == wanted).firstOrNull;
      }
    }
    final profile = ref.watch(gstProfileProvider);
    final gstNow = profile.value;
    final previewNow = gstNow == null ? null : _preview(gstNow, currency);
    return Scaffold(
      appBar: AppBar(
        title: Text(
          gstNow != null && currency == 'INR' && gstNow.registered
              ? 'New tax invoice'
              : 'New invoice',
        ),
      ),
      body: AsyncBody<GstProfile>(
        value: profile,
        onRetry: () => ref.invalidate(gstProfileProvider),
        data: (gst) {
          final gstMode = currency == 'INR' && gst.registered;
          final items = ref.watch(itemsProvider).value ?? const <Item>[];
          final preview = _preview(gst, currency);
          final gstinTyped = _buyerGstin.text.trim();
          final gstinBad =
              gstinTyped.length >= 15 && gstinState(gstinTyped) == null;
          final pos = _placeOfSupply(gst);
          final seller = gst.stateCode ?? '32';
          Money m(int v) => Money(v, currency);
          final missingCustomer = _tried && _customer == null;
          final form = <Widget>[
            if (!gstMode && currency == 'INR')
              Padding(
                padding: const EdgeInsets.only(bottom: Space.m),
                child: Material(
                  color: t.colorScheme.warningColor.withValues(alpha: 0.08),
                  borderRadius: BorderRadius.circular(Corner.panel),
                  clipBehavior: Clip.antiAlias,
                  child: ListTile(
                    leading: Icon(
                      Icons.info_outline_rounded,
                      color: t.colorScheme.warningColor,
                    ),
                    title: const Text('Add your GSTIN for tax invoices'),
                    subtitle: const Text(
                      'Until then this is a plain invoice. Tap to add it.',
                    ),
                    trailing: const Icon(Icons.chevron_right_rounded),
                    onTap: () => context.push('/settings/gst'),
                  ),
                ),
              ),
            const SectionHeader('Bill to', inset: 4),
            Panel(
              margin: EdgeInsets.zero,
              children: [
                ListTile(
                  key: const Key('invoice.customer'),
                  leading: _customer == null
                      ? IconTile(
                          Icons.person_add_alt_1_rounded,
                          color: missingCustomer ? t.colorScheme.error : null,
                        )
                      : CustomerAvatar(
                          name: _customer!.name,
                          initials: _customer!.initials,
                          size: 40,
                        ),
                  title: Text(
                    _customer?.name ?? 'Choose customer',
                    style: TextStyle(
                      fontWeight: FontWeight.w700,
                      color: _customer == null
                          ? (missingCustomer
                                ? t.colorScheme.error
                                : t.colorScheme.primary)
                          : null,
                    ),
                  ),
                  subtitle: Text(
                    _customer == null
                        ? 'Search, or add someone new'
                        : [
                            if (_customer!.phoneNumber != null)
                              _customer!.phoneNumber!,
                            if (_customer!.balance.isPositive)
                              'Owes ${_customer!.balance.format()}',
                          ].join(' · '),
                  ),
                  trailing: Text(
                    _customer == null ? '' : 'Change',
                    style: TextStyle(
                      color: t.colorScheme.primary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                  onTap: () async {
                    final c = await pickCustomer(context);
                    if (c != null) {
                      _customer = c;
                      _error = null;
                      _changed();
                    }
                  },
                ),
                ListTile(
                  leading: const IconTile(Icons.event_rounded),
                  title: Text(
                    DateUtils.isSameDay(_date, DateTime.now())
                        ? 'Today, ${DateFormat.MMMd().format(_date)}'
                        : DateFormat.yMMMEd().format(_date),
                  ),
                  subtitle: const Text('Invoice date'),
                  trailing: Text(
                    'Change',
                    style: TextStyle(
                      color: t.colorScheme.primary,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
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
            SectionHeader(
              'Items',
              inset: 4,
              trailing: Text(
                '${_lines.length}',
                style: t.textTheme.labelMedium,
              ),
            ),
            for (var i = 0; i < _lines.length; i++)
              _LineCard(
                key: ObjectKey(_lines[i]),
                line: _lines[i],
                index: i,
                gstMode: gstMode,
                currency: currency,
                showProblems: _tried,
                onChanged: () {
                  _error = null;
                  _changed();
                },
                onRemove: _lines.length == 1
                    ? null
                    : () {
                        _lines.removeAt(i);
                        _changed();
                      },
              ),
            const SizedBox(height: Space.xs),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    key: const Key('invoice.addLine'),
                    onPressed: _addLine,
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Add item'),
                  ),
                ),
                if (items.any((i) => (i.sku ?? '').trim().isNotEmpty)) ...[
                  const SizedBox(width: Space.s),
                  OutlinedButton.icon(
                    key: const Key('invoice.scan'),
                    onPressed: () => _scanItem(items),
                    icon: const Icon(Icons.qr_code_scanner_rounded),
                    label: const Text('Scan'),
                  ),
                ],
              ],
            ),
            SectionHeader(gstMode ? 'Tax and notes' : 'Notes', inset: 4),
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
                  labelText: 'Customer GSTIN (optional)',
                  helperText: 'Only for business buyers (B2B)',
                  counterText: '',
                  errorText: gstinBad
                      ? 'This GSTIN doesn’t check out. Please re-check it.'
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
                  helperText: pos == seller
                      ? 'Same state, so CGST and SGST'
                      : 'Another state, so IGST',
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
                    subtitle: Text(
                      _inclusive
                          ? 'Tax is taken out of the prices'
                          : 'Tax is added on top of the prices',
                    ),
                    value: _inclusive,
                    onChanged: (v) {
                      _inclusive = v;
                      _changed();
                    },
                  ),
                SwitchListTile(
                  title: const Text('Round off the total'),
                  value: _roundOff ?? gst.roundOff,
                  onChanged: (v) {
                    _roundOff = v;
                    _changed();
                  },
                ),
              ],
            ),
            const SizedBox(height: Space.m),
            TextField(
              controller: _notes,
              minLines: 2,
              maxLines: 4,
              maxLength: 2000,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(
                labelText: 'Notes or terms (optional)',
                hintText: 'Printed at the bottom of the invoice',
                counterText: '',
              ),
            ),
          ];
          final totals = Container(
            padding: const EdgeInsets.all(Space.l),
            decoration: BoxDecoration(
              color: t.colorScheme.panel,
              borderRadius: BorderRadius.circular(Corner.panel),
            ),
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
                      const Divider(height: Space.l),
                      _row('Total', m(preview.total).format(), bold: true),
                    ],
                  ),
          );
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
                        0,
                        Space.l,
                        Space.xl,
                      ),
                      keyboardDismissBehavior:
                          ScrollViewKeyboardDismissBehavior.onDrag,
                      children: [
                        ...form,
                        if (!beside) ...[
                          const SectionHeader('Summary', inset: 4),
                          totals,
                        ],
                      ],
                    ),
                  ),
                  // The breakdown stays in view while lines are added.
                  if (beside)
                    SizedBox(
                      width: 340,
                      child: SingleChildScrollView(
                        padding: const EdgeInsets.fromLTRB(
                          0,
                          0,
                          Space.l,
                          Space.l,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            const SectionHeader('Summary', inset: 4),
                            totals,
                          ],
                        ),
                      ),
                    ),
                ],
              );
            },
          );
        },
      ),
      // Total and the button together, always in reach.
      bottomNavigationBar: gstNow == null
          ? null
          : SafeArea(
              child: Container(
                padding: const EdgeInsets.fromLTRB(
                  Space.l,
                  Space.s,
                  Space.l,
                  Space.s,
                ),
                decoration: BoxDecoration(
                  border: Border(
                    top: BorderSide(color: t.colorScheme.outlineVariant),
                  ),
                ),
                child: Column(
                  mainAxisSize: MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    if (_error != null)
                      Semantics(
                        liveRegion: true,
                        child: Padding(
                          padding: const EdgeInsets.only(bottom: Space.s),
                          child: Text(
                            _error!,
                            key: const Key('invoice.error'),
                            style: TextStyle(
                              color: t.colorScheme.error,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                        ),
                      ),
                    LayoutBuilder(
                      builder: (context, box) {
                        final total = Column(
                          mainAxisSize: MainAxisSize.min,
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              switch (_lines
                                  .where(
                                    (l) =>
                                        l.item != null ||
                                        l.description.trim().isNotEmpty,
                                  )
                                  .length) {
                                0 => 'Total',
                                1 => 'Total · 1 item',
                                final n => 'Total · $n items',
                              },
                              style: t.textTheme.labelMedium?.copyWith(
                                color: t.colorScheme.onSurfaceVariant,
                              ),
                            ),
                            FittedBox(
                              fit: BoxFit.scaleDown,
                              alignment: AlignmentDirectional.centerStart,
                              child: MoneyText(
                                Money(previewNow?.total ?? 0, currency),
                                key: const Key('invoice.total'),
                                style: t.textTheme.headlineSmall?.copyWith(
                                  fontWeight: FontWeight.w800,
                                  letterSpacing: -0.5,
                                ),
                              ),
                            ),
                          ],
                        );
                        final button = FilledButton.icon(
                          key: const Key('invoice.issue'),
                          style: FilledButton.styleFrom(
                            minimumSize: const Size(0, 52),
                            padding: const EdgeInsets.symmetric(
                              horizontal: Space.xl,
                            ),
                          ),
                          onPressed: _busy
                              ? null
                              : () => _submit(gstNow, currency),
                          icon: _busy
                              ? const SizedBox(
                                  width: 18,
                                  height: 18,
                                  child: CircularProgressIndicator(
                                    strokeWidth: 2.5,
                                  ),
                                )
                              : const Icon(Icons.check_rounded),
                          label: const Text('Issue invoice'),
                        );
                        // Side by side when both fit; otherwise the button
                        // takes the full width under the total.
                        final roomy =
                            box.maxWidth >=
                            MediaQuery.textScalerOf(context).scale(350);
                        return roomy
                            ? Row(
                                children: [
                                  Expanded(child: total),
                                  const SizedBox(width: Space.m),
                                  button,
                                ],
                              )
                            : Column(
                                crossAxisAlignment: CrossAxisAlignment.stretch,
                                children: [
                                  total,
                                  const SizedBox(height: Space.s),
                                  button,
                                ],
                              );
                      },
                    ),
                  ],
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
            fontFeatures: const [FontFeature.tabularFigures()],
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
    required this.gstMode,
    required this.currency,
    required this.onChanged,
    this.showProblems = false,
    this.onRemove,
  });
  final DraftLine line;
  final int index;
  final bool gstMode;
  final String currency;
  final VoidCallback onChanged;
  final bool showProblems;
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
  final _descFocus = FocusNode();
  late bool _more =
      widget.line.discount.trim().isNotEmpty ||
      (widget.gstMode &&
          widget.line.item == null &&
          widget.line.description.trim().isNotEmpty);

  /// A new line is only its "Choose an item" row until something is chosen.
  late bool _open =
      widget.line.item != null ||
      widget.line.description.trim().isNotEmpty ||
      widget.line.unitPrice.trim().isNotEmpty;

  @override
  void dispose() {
    for (final c in [_desc, _qty, _price, _disc, _hsn]) {
      c.dispose();
    }
    _descFocus.dispose();
    super.dispose();
  }

  Future<void> _choose() async {
    final c = await pickItem(context);
    if (c == null || !mounted) return;
    final l = widget.line;
    final it = c.item;
    l.item = it;
    if (it != null) {
      l.description = it.name;
      l.hsn = it.hsn ?? '';
      l.unitPrice = it.salePrice?.toDecimalString() ?? '';
      l.gstRate = it.gstRate;
      _hsn.text = l.hsn;
      _price.text = l.unitPrice;
    } else {
      l.description = c.description ?? l.description;
      if (widget.gstMode) _more = true;
    }
    _open = true;
    _desc.text = l.description;
    widget.onChanged();
    if (it == null) _descFocus.requestFocus();
  }

  void _step(int by) {
    final now = double.tryParse(_qty.text.trim()) ?? 0;
    final next = (now + by).clamp(1, 1e9);
    _qty.text = fmtQty(next);
    widget.line.quantity = _qty.text;
    widget.onChanged();
  }

  /// Quantity × price less discount, before tax; null until both are numbers.
  Money? _amount() {
    final l = widget.line;
    final q = parseQtyMilli(l.quantity);
    final p = Money.tryParseInput(
      l.unitPrice.trim().isEmpty ? '0' : l.unitPrice,
      widget.currency,
    );
    final d = Money.tryParseInput(
      l.discount.trim().isEmpty ? '0' : l.discount,
      widget.currency,
    );
    if (q == null || p == null || d == null) return null;
    return Money((q * p.minor / 1000).round() - d.minor, widget.currency);
  }

  @override
  Widget build(BuildContext context) {
    final l = widget.line;
    final t = Theme.of(context);
    const dec = TextInputType.numberWithOptions(decimal: true);
    final symbol =
        '${NumberFormat.simpleCurrency(name: widget.currency).currencySymbol} ';
    final it = l.item;
    final freeText = it == null;
    final empty = freeText && l.description.trim().isEmpty && !_open;
    final short =
        it != null &&
        it.trackStock &&
        (double.tryParse(l.quantity) ?? 0) > it.stock;
    final amount = _amount();
    final flagEmpty =
        widget.showProblems && freeText && l.description.trim().isEmpty;
    final flagPrice =
        widget.showProblems && _open && l.unitPrice.trim().isEmpty;
    final details = [
      if (widget.gstMode && l.hsn.trim().isNotEmpty) 'HSN ${l.hsn.trim()}',
      '${widget.gstMode ? 'GST' : 'Tax'} ${fmtQty(l.gstRate)}%',
      if (l.discount.trim().isNotEmpty) 'Discount $symbol${l.discount.trim()}',
    ].join(' · ');
    return Container(
      margin: const EdgeInsets.only(bottom: Space.s),
      decoration: BoxDecoration(
        color: t.colorScheme.panel,
        borderRadius: BorderRadius.circular(Corner.panel),
        border: flagEmpty
            ? Border.all(color: t.colorScheme.error, width: 1.5)
            : null,
      ),
      padding: const EdgeInsets.fromLTRB(Space.m, Space.s, Space.xs, Space.m),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(
                child: InkWell(
                  key: Key('line${widget.index}.item'),
                  borderRadius: BorderRadius.circular(14),
                  onTap: _choose,
                  child: Padding(
                    padding: const EdgeInsets.symmetric(vertical: Space.s),
                    child: Row(
                      children: [
                        IconTile(
                          empty
                              ? Icons.add_shopping_cart_rounded
                              : freeText
                              ? Icons.edit_note_rounded
                              : it.trackStock
                              ? Icons.inventory_2_rounded
                              : Icons.handyman_rounded,
                        ),
                        const SizedBox(width: Space.m),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(
                                empty
                                    ? 'Choose an item'
                                    : freeText
                                    ? (l.description.trim().isEmpty
                                          ? 'One-off line'
                                          : l.description.trim())
                                    : it.name,
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: t.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                  color: empty
                                      ? (flagEmpty
                                            ? t.colorScheme.error
                                            : t.colorScheme.primary)
                                      : null,
                                ),
                              ),
                              Text(
                                empty
                                    ? 'Tap to search your items'
                                    : freeText
                                    ? 'Tap to pick a saved item instead'
                                    : it.trackStock
                                    ? '${fmtQty(it.stock)} ${it.unit} in stock'
                                    : 'Service',
                                style: t.textTheme.bodySmall?.copyWith(
                                  color: t.colorScheme.onSurfaceVariant,
                                ),
                              ),
                            ],
                          ),
                        ),
                      ],
                    ),
                  ),
                ),
              ),
              if (amount != null && !empty)
                Padding(
                  padding: const EdgeInsets.only(left: Space.s),
                  child: MoneyText(
                    amount,
                    style: t.textTheme.titleMedium?.copyWith(
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              if (widget.onRemove != null)
                IconButton(
                  tooltip: 'Remove line',
                  onPressed: widget.onRemove,
                  icon: const Icon(Icons.close_rounded),
                )
              else
                const SizedBox(width: Space.s),
            ],
          ),
          if (_open)
            Padding(
              padding: const EdgeInsets.only(right: Space.s),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  if (freeText) ...[
                    const SizedBox(height: Space.xs),
                    TextField(
                      controller: _desc,
                      focusNode: _descFocus,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: InputDecoration(
                        labelText: 'Description',
                        hintText: 'e.g. Delivery charge',
                        isDense: true,
                        errorText: flagEmpty ? 'Describe what you sold' : null,
                      ),
                      onChanged: (v) {
                        l.description = v;
                        widget.onChanged();
                      },
                    ),
                  ],
                  const SizedBox(height: Space.s),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Expanded(
                        child: _Stepper(
                          controller: _qty,
                          fieldKey: Key('line${widget.index}.qty'),
                          unit: it?.unit,
                          onStep: _step,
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
                          decoration: InputDecoration(
                            labelText: 'Price each',
                            prefixText: symbol,
                            isDense: true,
                            errorText: flagPrice ? 'Enter a price' : null,
                          ),
                          onChanged: (v) {
                            l.unitPrice = v;
                            widget.onChanged();
                          },
                        ),
                      ),
                    ],
                  ),
                  if (!_more)
                    Align(
                      alignment: AlignmentDirectional.centerStart,
                      child: TextButton.icon(
                        key: Key('line${widget.index}.more'),
                        style: TextButton.styleFrom(
                          padding: const EdgeInsets.symmetric(horizontal: 4),
                          foregroundColor: t.colorScheme.onSurfaceVariant,
                        ),
                        onPressed: () => setState(() => _more = true),
                        icon: const Icon(Icons.tune_rounded, size: 18),
                        label: Text('$details · Edit'),
                      ),
                    )
                  else ...[
                    const SizedBox(height: Space.s),
                    Row(
                      children: [
                        Expanded(
                          child: TextField(
                            controller: _disc,
                            keyboardType: dec,
                            inputFormatters: amountInputFormatters,
                            decoration: InputDecoration(
                              labelText: 'Discount',
                              prefixText: symbol,
                              isDense: true,
                            ),
                            onChanged: (v) {
                              l.discount = v;
                              widget.onChanged();
                            },
                          ),
                        ),
                        const SizedBox(width: Space.s),
                        Expanded(
                          child: DropdownButtonFormField<num>(
                            borderRadius: BorderRadius.circular(18),
                            isExpanded: true,
                            initialValue: gstRates.contains(l.gstRate)
                                ? l.gstRate
                                : 18,
                            decoration: InputDecoration(
                              labelText: widget.gstMode
                                  ? 'GST rate'
                                  : 'Tax rate',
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
                    if (widget.gstMode) ...[
                      const SizedBox(height: Space.s),
                      TextField(
                        controller: _hsn,
                        keyboardType: TextInputType.number,
                        inputFormatters: digitInputFormatters,
                        decoration: const InputDecoration(
                          labelText: 'HSN or SAC code',
                          hintText: '4, 6 or 8 digits',
                          isDense: true,
                        ),
                        onChanged: (v) {
                          l.hsn = v;
                          widget.onChanged();
                        },
                      ),
                    ],
                  ],
                  if (short)
                    Padding(
                      padding: const EdgeInsets.only(top: Space.s),
                      child: Row(
                        children: [
                          Icon(
                            Icons.warning_amber_rounded,
                            size: 16,
                            color: t.colorScheme.warningColor,
                          ),
                          const SizedBox(width: Space.xs),
                          Expanded(
                            child: Text(
                              'Only ${fmtQty(it.stock)} ${it.unit} in stock. You can still bill it.',
                              style: TextStyle(
                                color: t.colorScheme.warningColor,
                                fontWeight: FontWeight.w600,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

/// Quantity with − and + either side, for the common "one more" tap.
class _Stepper extends StatelessWidget {
  const _Stepper({
    required this.controller,
    required this.fieldKey,
    required this.onStep,
    required this.onChanged,
    this.unit,
  });
  final TextEditingController controller;
  final Key fieldKey;
  final ValueChanged<int> onStep;
  final ValueChanged<String> onChanged;
  final String? unit;

  @override
  Widget build(BuildContext context) {
    final q = double.tryParse(controller.text.trim()) ?? 0;
    return TextField(
      key: fieldKey,
      controller: controller,
      textAlign: TextAlign.center,
      keyboardType: const TextInputType.numberWithOptions(decimal: true),
      inputFormatters: amountInputFormatters,
      style: const TextStyle(
        fontWeight: FontWeight.w700,
        fontFeatures: [FontFeature.tabularFigures()],
      ),
      decoration: InputDecoration(
        labelText: unit == null ? 'Qty' : 'Qty ($unit)',
        isDense: true,
        prefixIcon: IconButton(
          tooltip: 'One less',
          visualDensity: VisualDensity.compact,
          onPressed: q > 1 ? () => onStep(-1) : null,
          icon: const Icon(Icons.remove_rounded),
        ),
        suffixIcon: IconButton(
          tooltip: 'One more',
          visualDensity: VisualDensity.compact,
          onPressed: () => onStep(1),
          icon: const Icon(Icons.add_rounded),
        ),
      ),
      onChanged: onChanged,
    );
  }
}
