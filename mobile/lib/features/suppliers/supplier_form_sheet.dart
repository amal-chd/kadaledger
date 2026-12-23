import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/due_chip.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import '../../core/input_formatters.dart';
import '../../core/widgets/contact_pick.dart';

Future<String?> showSupplierForm(BuildContext context, {Supplier? supplier}) =>
    showGlassSheet<String>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      showDragHandle: true,
      builder: (_) => SupplierFormSheet(supplier: supplier),
    );

class SupplierFormSheet extends ConsumerStatefulWidget {
  const SupplierFormSheet({super.key, this.supplier});
  final Supplier? supplier;
  @override
  ConsumerState<SupplierFormSheet> createState() => _SupplierFormSheetState();
}

class _SupplierFormSheetState extends ConsumerState<SupplierFormSheet> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.supplier?.name ?? '');
  late final _phone = TextEditingController(
    text: widget.supplier?.phoneNumber ?? '',
  );
  late DateTime? _due = widget.supplier?.dueDate;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_busy || !_form.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    final repo = ref.read(repositoryProvider);
    try {
      String id;
      if (widget.supplier == null) {
        id = (await repo.addSupplier(
          name: _name.text.trim(),
          phone: _phone.text.trim(),
        )).id;
        if (_due != null) {
          await repo.updateSupplier(
            id,
            name: _name.text.trim(),
            phone: _phone.text.trim(),
            dueDate: _due,
          );
        }
      } else {
        id = widget.supplier!.id;
        await repo.updateSupplier(
          id,
          name: _name.text.trim(),
          phone: _phone.text.trim(),
          dueDate: _due,
        );
      }
      invalidateSuppliers(ref, supplierId: id);
      if (!mounted) return;
      Navigator.pop(context, id);
      showSnack(
        context,
        widget.supplier == null ? 'Supplier added' : 'Supplier updated',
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
                widget.supplier == null ? 'New supplier' : 'Edit supplier',
                style: t.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                ),
              ),
              const SizedBox(height: Space.l),
              TextFormField(
                key: const Key('supplier.name'),
                controller: _name,
                autofocus: widget.supplier == null,
                textCapitalization: TextCapitalization.words,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  labelText: 'Supplier name',
                  hintText: 'e.g. Milma dairy agent',
                  prefixIcon: Icon(Icons.local_shipping_outlined),
                ),
                validator: (v) =>
                    (v ?? '').trim().isEmpty ? 'Enter a name' : null,
              ),
              const SizedBox(height: Space.m),
              TextFormField(
                controller: _phone,
                keyboardType: TextInputType.phone,
                inputFormatters: phoneInputFormatters,
                textInputAction: TextInputAction.done,
                onFieldSubmitted: (_) => _save(),
                decoration: InputDecoration(
                  labelText: 'Phone (optional)',
                  helperText: 'For calls and payment reminders',
                  prefixIcon: const Icon(Icons.phone_outlined),
                  suffixIcon: ContactPickButton(name: _name, phone: _phone),
                ),
              ),
              const SizedBox(height: Space.s),
              DueDateField(
                value: _due,
                label: 'Pay by',
                onChanged: (d) => setState(() => _due = d),
              ),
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
                key: const Key('supplier.save'),
                onPressed: _busy ? null : _save,
                child: _busy
                    ? const SizedBox(
                        width: 22,
                        height: 22,
                        child: CircularProgressIndicator(strokeWidth: 2.5),
                      )
                    : Text(
                        widget.supplier == null
                            ? 'Add supplier'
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
