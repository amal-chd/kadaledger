import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import 'customer_form_sheet.dart';

/// Bottom sheet to choose a customer (e.g. before recording an entry).
Future<Customer?> pickCustomer(BuildContext context) =>
    showGlassSheet<Customer>(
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
  String _q = '';
  String _typed = '';

  /// A customer made here is picked straight away, so a sale to someone new
  /// never sends the shop back to the Customers tab.
  Future<void> _addNew() async {
    final id = await showCustomerForm(context, name: _typed.trim());
    if (id == null || !mounted) return;
    final all = await ref.refresh(customersProvider.future);
    if (!mounted) return;
    Navigator.pop(context, all.where((c) => c.id == id).firstOrNull);
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(customersProvider);
    return Column(
      children: [
        Padding(
          padding: const EdgeInsets.fromLTRB(Space.l, 0, Space.l, Space.s),
          child: TextField(
            autofocus: true,
            decoration: const InputDecoration(
              hintText: 'Search customer',
              prefixIcon: Icon(Icons.search_rounded),
            ),
            onChanged: (v) => setState(() {
              _typed = v;
              _q = v.trim().toLowerCase();
            }),
          ),
        ),
        Expanded(
          child: AsyncBody<List<Customer>>(
            value: value,
            onRetry: () => ref.invalidate(customersProvider),
            data: (all) {
              final list =
                  all
                      .where(
                        (c) =>
                            _q.isEmpty ||
                            c.name.toLowerCase().contains(_q) ||
                            (c.phoneNumber ?? '').contains(_q),
                      )
                      .toList()
                    ..sort(
                      (a, b) =>
                          a.name.toLowerCase().compareTo(b.name.toLowerCase()),
                    );
              final add = ListTile(
                key: const Key('picker.addCustomer'),
                leading: const IconTile(Icons.person_add_alt_1_rounded),
                title: Text(
                  _q.isEmpty ? 'Add a new customer' : 'Add “${_typed.trim()}”',
                  style: const TextStyle(fontWeight: FontWeight.w700),
                ),
                onTap: _addNew,
              );
              if (list.isEmpty) {
                return ListView(
                  children: [
                    add,
                    const SizedBox(height: Space.xl),
                    EmptyState(
                      icon: Icons.person_search_outlined,
                      title: all.isEmpty
                          ? 'No customers yet'
                          : 'No customer matches “${_typed.trim()}”',
                      body: 'Add them here and they’re picked straight away.',
                    ),
                  ],
                );
              }
              return ListView.builder(
                // Let the last customers scroll clear of the keyboard.
                padding: EdgeInsets.only(
                  bottom: MediaQuery.viewInsetsOf(context).bottom + Space.l,
                ),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                itemCount: list.length + 1,
                itemBuilder: (_, n) {
                  if (n == 0) return add;
                  final i = n - 1;
                  return ListTile(
                    leading: CustomerAvatar(
                      name: list[i].name,
                      initials: list[i].initials,
                      size: 40,
                    ),
                    title: Text(list[i].name),
                    subtitle: Text(list[i].phoneNumber ?? 'No phone'),
                    trailing: BalanceText(list[i].balance, showLabel: false),
                    onTap: () => Navigator.pop(context, list[i]),
                  );
                },
              );
            },
          ),
        ),
      ],
    );
  }
}
