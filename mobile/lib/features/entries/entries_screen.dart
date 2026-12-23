import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/providers.dart';
import '../../app/router.dart';
import '../../app/theme.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';

class EntriesScreen extends ConsumerStatefulWidget {
  const EntriesScreen({super.key});
  @override
  ConsumerState<EntriesScreen> createState() => _EntriesScreenState();
}

class _EntriesScreenState extends ConsumerState<EntriesScreen> {
  EntryType? _type;
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(recentEntriesProvider);
    return ListDetail(
      root: '/customers',
      detail: recordScreen,
      emptyIcon: Icons.receipt_long_outlined,
      emptyText: 'Pick an entry to see that customer.',
      list: Scaffold(
        appBar: mainAppBar(context, 'Entries'),
        body: Builder(
          builder: (context) => AsyncBody<List<Entry>>(
            value: value,
            onRetry: () => ref.invalidate(recentEntriesProvider),
            data: (all) {
              if (all.isEmpty) {
                RecordPane.suggest(context, '/customers', null);
                return const EmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: 'No entries yet',
                  body:
                      'Open a customer and record credit given or a payment received.',
                );
              }
              final list =
                  all
                      .where((e) => _type == null || e.type == _type)
                      .where(
                        (e) =>
                            _q.isEmpty ||
                            e.customerName.toLowerCase().contains(_q) ||
                            (e.description ?? '').toLowerCase().contains(_q),
                      )
                      .toList()
                    ..sort((a, b) => b.date.compareTo(a.date));
              if (_q.isEmpty &&
                  list.isNotEmpty &&
                  list.first.customerId.isNotEmpty) {
                RecordPane.suggest(
                  context,
                  '/customers',
                  '/customers/${list.first.customerId}',
                );
              }
              return RefreshIndicator(
                onRefresh: () => ref.refresh(recentEntriesProvider.future),
                child: ListView(
                  // Clear the floating tab bar (passed down as bottom padding).
                  padding: EdgeInsets.only(
                    bottom: Space.xxl + MediaQuery.paddingOf(context).bottom,
                  ),
                  children: [
                    Padding(
                      padding: const EdgeInsets.fromLTRB(
                        Space.l,
                        Space.s,
                        Space.l,
                        0,
                      ),
                      child: SearchBar(
                        hintText: 'Search customer or note',
                        leading: const Icon(Icons.search_rounded),
                        elevation: const WidgetStatePropertyAll(0),
                        onChanged: (v) =>
                            setState(() => _q = v.trim().toLowerCase()),
                      ),
                    ),
                    Padding(
                      padding: const EdgeInsets.fromLTRB(
                        Space.l,
                        Space.m,
                        Space.l,
                        0,
                      ),
                      child: Wrap(
                        spacing: Space.s,
                        runSpacing: Space.xs,
                        children: [
                          ChoiceChip(
                            label: const Text('All'),
                            selected: _type == null,
                            onSelected: (_) => setState(() => _type = null),
                          ),
                          ChoiceChip(
                            label: const Text('Credit given'),
                            selected: _type == EntryType.credit,
                            onSelected: (_) =>
                                setState(() => _type = EntryType.credit),
                          ),
                          ChoiceChip(
                            label: const Text('Payments'),
                            selected: _type == EntryType.payment,
                            onSelected: (_) =>
                                setState(() => _type = EntryType.payment),
                          ),
                        ],
                      ),
                    ),
                    if (list.isEmpty)
                      const Padding(
                        padding: EdgeInsets.only(top: Space.xxl),
                        child: EmptyState(
                          icon: Icons.filter_alt_off_outlined,
                          title: 'Nothing matches',
                          body: 'Change the search or filter.',
                        ),
                      )
                    else
                      ...groupedEntries(
                        list,
                        showCustomer: true,
                        onTap: (e) {
                          if (e.customerId.isNotEmpty) {
                            openRecord(context, '/customers/${e.customerId}');
                          }
                        },
                      ),
                    if (all.length >= 100)
                      Padding(
                        padding: const EdgeInsets.all(Space.l),
                        child: Text(
                          'Showing the latest 100 entries. Use Reports for a full date range.',
                          textAlign: TextAlign.center,
                          style: Theme.of(context).textTheme.bodySmall,
                        ),
                      ),
                  ],
                ),
              );
            },
          ),
        ),
      ),
    );
  }
}
