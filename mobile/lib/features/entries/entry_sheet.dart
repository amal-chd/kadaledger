import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../core/widgets/premium.dart';
import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/money.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import '../../core/input_formatters.dart';

/// Who an entry is for. Customers: money owed to you. Suppliers: money you owe.
class PartyRef {
  const PartyRef({
    required this.kind,
    required this.id,
    required this.name,
    required this.balance,
  });
  final PartyKind kind;
  final String id;
  final String name;
  final Money balance;

  factory PartyRef.customer(Customer c) => PartyRef(
    kind: PartyKind.customer,
    id: c.id,
    name: c.name,
    balance: c.balance,
  );
  factory PartyRef.supplier(Supplier s) => PartyRef(
    kind: PartyKind.supplier,
    id: s.id,
    name: s.name,
    balance: s.payable,
  );
}

/// Opens the entry sheet. Resolves true when the server confirmed the entry.
Future<bool> showEntrySheet(
  BuildContext context, {
  Customer? customer,
  PartyRef? party,
  required EntryType type,
}) async {
  final p = party ?? PartyRef.customer(customer!);
  final saved = await showGlassSheet<bool>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    showDragHandle: true,
    builder: (_) => EntrySheet(party: p, initialType: type),
  );
  return saved ?? false;
}

class EntrySheet extends ConsumerStatefulWidget {
  EntrySheet({
    super.key,
    Customer? customer,
    PartyRef? party,
    required this.initialType,
  }) : assert(customer != null || party != null),
       party = party ?? PartyRef.customer(customer!);
  final PartyRef party;
  final EntryType initialType;
  @override
  ConsumerState<EntrySheet> createState() => _EntrySheetState();
}

class _EntrySheetState extends ConsumerState<EntrySheet> {
  late EntryType _type = widget.initialType;
  final _amount = TextEditingController();
  final _note = TextEditingController();
  DateTime _date = DateTime.now();
  bool _busy = false;
  String? _error;

  /// One key per entry attempt: reused when retrying the same entry after a
  /// network failure, reset whenever what is being entered changes.
  String? _key;

  String get _currency => widget.party.balance.currency;
  bool get _isSupplier => widget.party.kind == PartyKind.supplier;
  Money? get _parsed => Money.tryParseInput(_amount.text, _currency);

  void _changed() => setState(() {
    _key = null;
    _error = null;
  });

  @override
  void dispose() {
    _amount.dispose();
    _note.dispose();
    super.dispose();
  }

  String? _amountProblem() {
    if (_amount.text.trim().isEmpty) return null;
    final m = _parsed;
    if (m == null) {
      final d = Money.decimalsFor(_currency);
      return d == 0
          ? 'Whole amounts only, no commas'
          : 'Use digits and up to $d decimals, no commas';
    }
    if (!m.isPositive) return 'Amount must be more than zero';
    return null;
  }

  Future<void> _save() async {
    final amount = _parsed;
    if (_busy || amount == null || !amount.isPositive) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    _key ??= newIdempotencyKey();
    final isToday = DateUtils.isSameDay(_date, DateTime.now());
    try {
      final date = isToday
          ? null
          : DateTime(_date.year, _date.month, _date.day, 12);
      final repo = ref.read(repositoryProvider);
      if (_isSupplier) {
        await repo.addSupplierEntry(
          supplierId: widget.party.id,
          type: _type,
          amount: amount,
          note: _note.text,
          date: date,
          idempotencyKey: _key!,
        );
        invalidateSuppliers(ref, supplierId: widget.party.id);
      } else {
        await repo.addEntry(
          customerId: widget.party.id,
          type: _type,
          amount: amount,
          note: _note.text,
          date: date,
          idempotencyKey: _key!,
        );
        invalidateLedger(ref, customerId: widget.party.id);
      }
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      Navigator.of(context).pop(true);
      showSnack(context, '${_label(_type)} of ${amount.format()} saved');
    } on ApiException catch (e) {
      // Keep the key on retryable failures: the entry may already be saved,
      // and retrying with the same key can never post it twice.
      if (!e.retryable) _key = null;
      setState(
        () => _error = e.retryable
            ? '${e.message} Your entry was not confirmed — tap Save to retry safely.'
            : e.message,
      );
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _pickDate() async {
    final now = DateTime.now();
    final picked = await showDatePicker(
      context: context,
      initialDate: _date,
      firstDate: DateTime(now.year - 2),
      lastDate: now,
    );
    if (picked != null) {
      _date = picked;
      _changed();
    }
  }

  (String, String) get _labels => _isSupplier
      ? ('Purchase on credit', 'Payment made')
      : ('Credit given', 'Payment received');
  String _label(EntryType t) => t == EntryType.credit ? _labels.$1 : _labels.$2;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final isCredit = _type == EntryType.credit;
    final accent = isCredit
        ? t.colorScheme.creditColor
        : t.colorScheme.paymentColor;
    final problem = _amountProblem();
    final amount = _parsed;
    final newBalance = amount == null
        ? null
        : isCredit
        ? widget.party.balance + amount
        : widget.party.balance - amount;

    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          mainAxisSize: MainAxisSize.min,
          children: [
            Text(
              widget.party.name,
              style: t.textTheme.titleLarge?.copyWith(
                fontWeight: FontWeight.w700,
              ),
            ),
            const SizedBox(height: Space.l),
            PillSegments<EntryType>(
              options: [
                (
                  value: EntryType.credit,
                  label: _labels.$1,
                  icon: Icons.north_east_rounded,
                ),
                (
                  value: EntryType.payment,
                  label: _labels.$2,
                  icon: Icons.south_west_rounded,
                ),
              ],
              selected: _type,
              accent: accent,
              onChanged: _busy
                  ? null
                  : (type) {
                      _type = type;
                      _changed();
                    },
            ),
            const SizedBox(height: Space.xl),
            TextField(
              key: const Key('entry.amount'),
              controller: _amount,
              autofocus: true,
              enabled: !_busy,
              keyboardType: const TextInputType.numberWithOptions(
                decimal: true,
              ),
              inputFormatters: amountInputFormatters,
              style: t.textTheme.displaySmall?.copyWith(
                fontWeight: FontWeight.w700,
                letterSpacing: -1,
                fontFeatures: const [FontFeature.tabularFigures()],
                color: accent,
              ),
              onChanged: (_) => _changed(),
              decoration: InputDecoration(
                labelText: 'Amount',
                prefixText:
                    '${NumberFormat.simpleCurrency(name: _currency).currencySymbol} ',
                errorText: problem,
              ),
            ),
            // Settling up is the most common payment: one tap fills it in.
            if (!isCredit && widget.party.balance.isPositive)
              Align(
                alignment: AlignmentDirectional.centerStart,
                child: Padding(
                  padding: const EdgeInsets.only(top: Space.s),
                  child: ActionChip(
                    key: const Key('entry.fullBalance'),
                    avatar: const Icon(Icons.done_all_rounded, size: 18),
                    label: Text(
                      'Full balance ${widget.party.balance.format()}',
                    ),
                    onPressed: _busy
                        ? null
                        : () {
                            _amount.text = widget.party.balance
                                .toDecimalString();
                            _changed();
                          },
                  ),
                ),
              ),
            const SizedBox(height: Space.m),
            TextField(
              controller: _note,
              enabled: !_busy,
              maxLength: 200,
              textCapitalization: TextCapitalization.sentences,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) {
                if (_parsed != null && _amountProblem() == null) _save();
              },
              onChanged: (_) => setState(() => _error = null),
              decoration: const InputDecoration(
                labelText: 'Note (optional)',
                hintText: 'e.g. Rice, oil, dal',
                counterText: '',
              ),
            ),
            const SizedBox(height: Space.s),
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.event_outlined),
              title: Text(
                DateUtils.isSameDay(_date, DateTime.now())
                    ? 'Today'
                    : DateFormat.yMMMEd().format(_date),
              ),
              trailing: TextButton(
                onPressed: _busy ? null : _pickDate,
                child: const Text('Change'),
              ),
            ),
            if (newBalance != null && problem == null)
              Container(
                margin: const EdgeInsets.only(bottom: Space.s),
                padding: const EdgeInsets.symmetric(
                  horizontal: Space.l,
                  vertical: Space.m,
                ),
                decoration: BoxDecoration(
                  color: accent.withValues(alpha: 0.10),
                  borderRadius: BorderRadius.circular(Corner.control),
                ),
                child: Text(
                  newBalance.isPositive
                      ? (_isSupplier
                            ? "New balance: you'll owe ${newBalance.format()}"
                            : 'New balance: ${newBalance.format()} to collect')
                      : newBalance.isNegative
                      ? 'New balance: ${newBalance.abs().format()} advance'
                      : 'This settles the account',
                  style: t.textTheme.bodyMedium?.copyWith(
                    color: t.colorScheme.onSurface,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ),
            if (_error != null)
              Semantics(
                liveRegion: true,
                child: Padding(
                  padding: const EdgeInsets.only(bottom: Space.m),
                  child: Text(
                    _error!,
                    style: TextStyle(color: t.colorScheme.error),
                  ),
                ),
              ),
            const SizedBox(height: Space.s),
            FilledButton(
              key: const Key('entry.save'),
              style: FilledButton.styleFrom(
                backgroundColor: accent,
                foregroundColor: t.colorScheme.onLedger,
              ),
              onPressed: _busy || amount == null || problem != null
                  ? null
                  : _save,
              child: _busy
                  ? const SizedBox(
                      width: 22,
                      height: 22,
                      child: CircularProgressIndicator(strokeWidth: 2.5),
                    )
                  : Text(
                      _isSupplier
                          ? (isCredit ? 'Save purchase' : 'Save payment')
                          : (isCredit ? 'Save credit' : 'Save payment'),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}
