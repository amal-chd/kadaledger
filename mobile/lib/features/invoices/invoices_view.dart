import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/glass.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';

/// Issued invoices, newest first. (Billing › Invoices)
class InvoicesView extends ConsumerStatefulWidget {
  const InvoicesView({super.key});
  @override
  ConsumerState<InvoicesView> createState() => _InvoicesViewState();
}

class _InvoicesViewState extends ConsumerState<InvoicesView> {
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final value = ref.watch(invoicesProvider);
    return Scaffold(
      // The empty state carries its own add button.
      floatingActionButton: (value.value?.isEmpty ?? false)
          ? null
          : AboveTabBar(
              child: FloatingActionButton.extended(
                key: const Key('invoices.new'),
                heroTag: 'new-invoice',
                onPressed: () => context.push('/invoices/new'),
                icon: const Icon(Icons.receipt_long_outlined),
                label: const Text('New invoice'),
              ),
            ),
      body: AsyncBody<List<Invoice>>(
        value: value,
        onRetry: () => ref.invalidate(invoicesProvider),
        data: (all) {
          if (all.isEmpty) {
            RecordPane.suggest(context, '/invoices', null);
            return EmptyState(
              icon: Icons.receipt_long_outlined,
              title: 'No invoices yet',
              body:
                  'Issue GST tax invoices with CGST/SGST or IGST. Each invoice is added to the customer’s khata and reduces stock.',
              action: FilledButton.icon(
                onPressed: () => context.push('/invoices/new'),
                icon: const Icon(Icons.add_rounded),
                label: const Text('Issue your first invoice'),
              ),
            );
          }
          final list = all
              .where(
                (i) =>
                    _q.isEmpty ||
                    i.number.toLowerCase().contains(_q) ||
                    i.buyerName.toLowerCase().contains(_q),
              )
              .toList();
          if (_q.isEmpty && list.isNotEmpty) {
            RecordPane.suggest(
              context,
              '/invoices',
              '/invoices/${list.first.id}',
            );
          }
          return RefreshIndicator(
            onRefresh: () => ref.refresh(invoicesProvider.future),
            child: ListView(
              // Room for the add button and the floating tab bar.
              padding: EdgeInsets.only(
                bottom: 96 + MediaQuery.paddingOf(context).bottom,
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
                    hintText: 'Search number or customer',
                    leading: const Icon(Icons.search_rounded),
                    elevation: const WidgetStatePropertyAll(0),
                    onChanged: (v) =>
                        setState(() => _q = v.trim().toLowerCase()),
                  ),
                ),
                SectionHeader(
                  '${list.length} ${list.length == 1 ? 'invoice' : 'invoices'}',
                  quiet: true,
                ),
                if (list.isEmpty)
                  const EmptyState(
                    icon: Icons.search_off_rounded,
                    title: 'No matches',
                    body: 'Try a different invoice number or name.',
                  )
                else
                  Panel(
                    children: [
                      for (final i in list)
                        ListTile(
                          leading: IconTile(
                            i.cancelled
                                ? Icons.block_rounded
                                : Icons.receipt_long_rounded,
                            color: i.cancelled
                                ? t.colorScheme.onSurfaceVariant
                                : t.colorScheme.primary,
                          ),
                          onTap: () => openRecord(context, '/invoices/${i.id}'),
                          selected: RecordPane.isShown(
                            context,
                            '/invoices/${i.id}',
                          ),
                          contentPadding: const EdgeInsets.symmetric(
                            horizontal: Space.l,
                            vertical: 2,
                          ),
                          title: Text(
                            i.number,
                            style: TextStyle(
                              fontWeight: FontWeight.w700,
                              decoration: i.cancelled
                                  ? TextDecoration.lineThrough
                                  : null,
                            ),
                          ),
                          subtitle: Text(
                            '${i.buyerName} · ${DateTime.tryParse(i.issueDate) == null ? i.issueDate : DateFormat.yMMMd().format(DateTime.parse(i.issueDate))}${i.cancelled ? ' · Cancelled' : ''}',
                            maxLines: 2,
                            overflow: TextOverflow.ellipsis,
                          ),
                          trailing: TrailingPair(
                            children: [
                              MoneyText(
                                i.total,
                                color: i.cancelled
                                    ? t.colorScheme.onSurfaceVariant
                                    : null,
                                style: t.textTheme.titleMedium?.copyWith(
                                  fontWeight: FontWeight.w700,
                                ),
                              ),
                              if (i.isGst)
                                Text(
                                  'GST ${i.tax.format()}',
                                  style: t.textTheme.labelSmall?.copyWith(
                                    color: t.colorScheme.onSurfaceVariant,
                                  ),
                                ),
                            ],
                          ),
                        ),
                    ],
                  ),
              ],
            ),
          );
        },
      ),
    );
  }
}
