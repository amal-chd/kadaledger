import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import '../entries/entry_actions.dart';
import '../entries/entry_sheet.dart';
import '../statements/share_statement.dart';
import 'supplier_form_sheet.dart';

class SupplierDetailScreen extends ConsumerWidget {
  const SupplierDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(supplierDetailProvider(id));
    final s = value.value?.supplier;
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: const Text('Supplier'),
        actions: [
          if (s != null) ...[
            PopupMenuButton<String>(
              onSelected: (v) async {
                if (v == 'edit') await showSupplierForm(context, supplier: s);
                if (v == 'delete' && context.mounted) {
                  await _delete(context, ref, s);
                }
              },
              itemBuilder: (ctx) => [
                const PopupMenuItem(
                  value: 'edit',
                  child: ListTile(
                    leading: Icon(Icons.edit_outlined),
                    title: Text('Edit details'),
                  ),
                ),
                PopupMenuItem(
                  value: 'delete',
                  child: ListTile(
                    iconColor: Theme.of(ctx).colorScheme.error,
                    textColor: Theme.of(ctx).colorScheme.error,
                    leading: const Icon(Icons.delete_outline),
                    title: const Text('Delete supplier'),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
      body: AsyncBody<SupplierDetail>(
        value: value,
        loading: const SkeletonList(header: true),
        onRetry: () => ref.invalidate(supplierDetailProvider(id)),
        data: (d) => RefreshIndicator(
          onRefresh: () => ref.refresh(supplierDetailProvider(id).future),
          child: ListView(
            padding: const EdgeInsets.only(bottom: 120),
            children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  Space.l,
                  Space.xs,
                  Space.l,
                  0,
                ),
                child: InkHero(
                  padding: const EdgeInsets.fromLTRB(20, 18, 20, 10),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      PartyHeading(
                        name: d.supplier.name,
                        initials: d.supplier.initials,
                        phone: d.supplier.phoneNumber,
                      ),
                      const SizedBox(height: Space.l),
                      // Label and due date share a row so the card stays short.
                      Row(
                        children: [
                          Expanded(
                            child: Text(
                              d.supplier.payable.isPositive
                                  ? 'You owe'
                                  : d.supplier.payable.isNegative
                                  ? 'Advance paid'
                                  : 'All settled',
                              style: t.textTheme.bodyLarge?.copyWith(
                                color: InkHero.muted,
                              ),
                            ),
                          ),
                          if (d.supplier.due != null)
                            HeroPill(
                              d.supplier.due!.label,
                              icon: Icons.schedule_rounded,
                              color: d.supplier.due!.overdue
                                  ? InkHero.credit
                                  : InkHero.warning,
                            ),
                        ],
                      ),
                      HeroAmount(
                        d.supplier.payable.abs(),
                        size: 38,
                        color: d.supplier.payable.isNegative
                            ? InkHero.payment
                            : Colors.white,
                      ),
                      const SizedBox(height: Space.m),
                      Row(
                        children: [
                          Expanded(
                            child: RoundAction(
                              onInk: true,
                              dense: true,
                              icon: Icons.call_rounded,
                              label: 'Call',
                              onTap: d.supplier.phoneNumber == null
                                  ? null
                                  : () => launchUrl(
                                      Uri(
                                        scheme: 'tel',
                                        path: d.supplier.phoneNumber,
                                      ),
                                    ),
                            ),
                          ),
                          Expanded(
                            child: RoundAction(
                              onInk: true,
                              dense: true,
                              icon: Icons.description_rounded,
                              label: 'Statement',
                              onTap: () => shareStatement(
                                context,
                                ref,
                                kind: PartyKind.supplier,
                                partyId: d.supplier.id,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ],
                  ),
                ),
              ),
              if (d.entries.isEmpty)
                const EmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: 'No entries yet',
                  body: 'Record a purchase on credit or a payment you made.',
                )
              else ...[
                SectionHeader(
                  'Recent entries',
                  trailing: Text(
                    '${d.entries.length}',
                    style: t.textTheme.labelMedium,
                  ),
                ),
                ...groupedEntries(
                  d.entries,
                  showCustomer: false,
                  onTap: (e) => showEntryActions(context, e),
                ),
              ],
            ],
          ),
        ),
      ),
      bottomNavigationBar: s == null
          ? null
          : SafeArea(
              child: Padding(
                padding: const EdgeInsets.fromLTRB(
                  Space.l,
                  Space.s,
                  Space.l,
                  Space.s,
                ),
                child: Row(
                  children: [
                    Expanded(
                      child: FilledButton.icon(
                        key: const Key('supplier.purchase'),
                        // Deep amber + white text: 5:1 contrast in both themes.
                        style: FilledButton.styleFrom(
                          backgroundColor: KadaColors.warning,
                          foregroundColor: Colors.white,
                        ),
                        onPressed: () => showEntrySheet(
                          context,
                          party: PartyRef.supplier(s),
                          type: EntryType.credit,
                        ),
                        icon: const Icon(Icons.shopping_bag_outlined),
                        label: const Text('Purchase'),
                      ),
                    ),
                    const SizedBox(width: Space.m),
                    Expanded(
                      child: FilledButton.icon(
                        key: const Key('supplier.pay'),
                        style: FilledButton.styleFrom(
                          backgroundColor: t.colorScheme.paymentColor,
                          foregroundColor: t.colorScheme.onLedger,
                        ),
                        onPressed: () => showEntrySheet(
                          context,
                          party: PartyRef.supplier(s),
                          type: EntryType.payment,
                        ),
                        icon: const Icon(Icons.payments_outlined),
                        label: const Text('Payment'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
    );
  }

  Future<void> _delete(BuildContext context, WidgetRef ref, Supplier s) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete ${s.name}?'),
        content: Text(
          s.payable.isZero
              ? 'The contact will be removed. Entries stay in backups. Save the statement first if you need a copy.'
              : 'You still owe ${s.payable.abs().format()}. Settle it first.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (yes != true) return;
    try {
      await ref.read(repositoryProvider).deleteSupplier(s.id);
      invalidateSuppliers(ref);
      if (context.mounted) {
        closeRecord(context);
        showSnack(context, '${s.name} deleted');
      }
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }
}
