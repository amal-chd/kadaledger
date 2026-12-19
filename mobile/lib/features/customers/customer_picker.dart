import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';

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
            onChanged: (v) => setState(() => _q = v.trim().toLowerCase()),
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
              if (list.isEmpty) {
                return const EmptyState(
                  icon: Icons.person_search_outlined,
                  title: 'No customers found',
                  body: 'Add the customer from the Customers tab first.',
                );
              }
              return ListView.builder(
                // Let the last customers scroll clear of the keyboard.
                padding: EdgeInsets.only(
                  bottom: MediaQuery.viewInsetsOf(context).bottom + Space.l,
                ),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                itemCount: list.length,
                itemBuilder: (_, i) => ListTile(
                  leading: CustomerAvatar(
                    name: list[i].name,
                    initials: list[i].initials,
                    size: 40,
                  ),
                  title: Text(list[i].name),
                  subtitle: Text(list[i].phoneNumber ?? 'No phone'),
                  trailing: BalanceText(list[i].balance, showLabel: false),
                  onTap: () => Navigator.pop(context, list[i]),
                ),
              );
            },
          ),
        ),
      ],
    );
  }
}
