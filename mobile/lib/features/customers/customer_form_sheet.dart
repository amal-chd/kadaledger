import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/money.dart';
import '../../core/widgets/due_chip.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import '../../core/input_formatters.dart';
import '../../core/widgets/contact_pick.dart';

/// Add (customer == null) or edit a customer. Resolves to the saved customer id.
Future<String?> showCustomerForm(
  BuildContext context, {
  Customer? customer,
  String name = '',
}) => showGlassSheet<String>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  showDragHandle: true,
  builder: (_) => CustomerFormSheet(customer: customer, name: name),
);

class CustomerFormSheet extends ConsumerStatefulWidget {
  const CustomerFormSheet({super.key, this.customer, this.name = ''});
  final Customer? customer;

  /// What the shop already typed while searching, for a new customer.
  final String name;
  @override
  ConsumerState<CustomerFormSheet> createState() => _CustomerFormSheetState();
}

class _CustomerFormSheetState extends ConsumerState<CustomerFormSheet> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(
    text: widget.customer?.name ?? widget.name,
  );
  late final _phone = TextEditingController(
    text: widget.customer?.phoneNumber ?? '',
  );
  late final _limit = TextEditingController(
    text: widget.customer?.creditLimit?.toDecimalString() ?? '',
  );
  late DateTime? _due = widget.customer?.dueDate;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _limit.dispose();
    super.dispose();
  }

  String get _currency => ref.read(repositoryProvider).currency;

  Future<void> _save() async {
    if (_busy || !_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final repo = ref.read(repositoryProvider);
    final limit = _limit.text.trim().isEmpty
        ? null
        : Money.tryParseInput(_limit.text, _currency);
    try {
      String id;
      if (widget.customer == null) {
        id = (await repo.addCustomer(
          name: _name.text.trim(),
          phone: _phone.text.trim(),
          creditLimit: limit,
        )).id;
        if (_due != null) {
          await repo.updateCustomer(
            id,
            name: _name.text.trim(),
            phone: _phone.text.trim(),
            creditLimit: limit,
            dueDate: _due,
          );
        }
      } else {
        id = widget.customer!.id;
        await repo.updateCustomer(
          id,
          name: _name.text.trim(),
          phone: _phone.text.trim(),
          creditLimit: limit,
          dueDate: _due,
        );
      }
      invalidateLedger(ref, customerId: id);
      if (!mounted) return;
      Navigator.of(context).pop(id);
      showSnack(
        context,
        widget.customer == null ? 'Customer added' : 'Customer updated',
      );
    } on ApiException catch (e) {
      setState(() => _error = e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final symbol = NumberFormat.simpleCurrency(name: _currency).currencySymbol;
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SingleChildScrollView(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Form(
          key: _form,
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            mainAxisSize: MainAxisSize.min,
            children: [
              Text(
                widget.customer == null ? 'New customer' : 'Edit customer',
                style: t.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: Space.l),
              TextFormField(
                key: const Key('customer.name'),
                controller: _name,
                autofocus: widget.customer == null && _name.text.isEmpty,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  labelText: 'Name',
                  prefixIcon: Icon(Icons.person_outline),
                ),
                validator: (v) =>
                    (v ?? '').trim().isEmpty ? 'Enter a name' : null,
              ),
              const SizedBox(height: Space.m),
              TextFormField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                inputFormatters: phoneInputFormatters,
                autofocus: widget.customer == null && _name.text.isNotEmpty,
                textInputAction: TextInputAction.next,
                decoration: InputDecoration(
                  labelText: 'Phone (optional)',
                  prefixIcon: const Icon(Icons.phone_outlined),
                  suffixIcon: ContactPickButton(name: _name, phone: _phone),
                ),
                validator: (v) {
                  final digits = (v ?? '').replaceAll(RegExp(r'\D'), '');
                  return digits.isNotEmpty && digits.length < 6
                      ? 'Enter a valid phone number'
                      : null;
                },
              ),
              const SizedBox(height: Space.m),
              TextFormField(
                controller: _limit,
                keyboardType: const TextInputType.numberWithOptions(
                  decimal: true,
                ),
                inputFormatters: amountInputFormatters,
                textInputAction: TextInputAction.done,
                onFieldSubmitted: (_) => _save(),
                decoration: InputDecoration(
                  labelText: 'Credit limit (optional)',
                  prefixText: '$symbol ',
                  helperText:
                      "You'll see a warning when the balance goes above this",
                  prefixIcon: const Icon(Icons.speed_outlined),
                ),
                validator: (v) {
                  if ((v ?? '').trim().isEmpty) return null;
                  final m = Money.tryParseInput(v!, _currency);
                  return m == null || !m.isPositive
                      ? 'Enter an amount like 5000 (no commas)'
                      : null;
                },
              ),
              const SizedBox(height: Space.s),
              DueDateField(
                value: _due,
                onChanged: (d) => setState(() => _due = d),
              ),
              if (_error != null) ...[
                const SizedBox(height: Space.m),
                Text(_error!, style: TextStyle(color: t.colorScheme.error)),
              ],
              const SizedBox(height: Space.xl),
              FilledButton(
                key: const Key('customer.save'),
                onPressed: _busy ? null : _save,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5),
                      )
                    : Text(
                        widget.customer == null
                            ? 'Add customer'
                            : 'Save changes',
                      ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}
