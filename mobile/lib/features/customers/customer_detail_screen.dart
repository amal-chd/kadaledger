import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:share_plus/share_plus.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import '../../core/widgets/glass.dart';
import '../entries/entry_actions.dart';
import '../entries/entry_sheet.dart';
import '../statements/share_statement.dart';
import 'reminder.dart';
import 'customer_form_sheet.dart';

class CustomerDetailScreen extends ConsumerWidget {
  const CustomerDetailScreen({super.key, required this.id});
  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(customerDetailProvider(id));
    final customer = value.value?.customer;
    return Scaffold(
      appBar: AppBar(
        title: const Text('Customer'),
        actions: [
          if (customer != null)
            PopupMenuButton<String>(
              tooltip: 'More',
              onSelected: (v) async {
                if (v == 'edit') {
                  await showCustomerForm(context, customer: customer);
                }
                if (v == 'delete' && context.mounted) {
                  await _confirmDelete(context, ref, customer);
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
                    title: const Text('Delete customer'),
                  ),
                ),
              ],
            ),
        ],
      ),
      body: AsyncBody<CustomerDetail>(
        value: value,
        loading: const SkeletonList(header: true),
        onRetry: () => ref.invalidate(customerDetailProvider(id)),
        data: (d) => RefreshIndicator(
          onRefresh: () => ref.refresh(customerDetailProvider(id).future),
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
                child: _BalanceCard(
                  d.customer,
                  onCall: d.customer.phoneNumber == null
                      ? null
                      : () => _call(context, d.customer),
                  onRemind:
                      d.customer.phoneNumber == null ||
                          !d.customer.balance.isPositive
                      ? null
                      : () => _remind(context, ref, d.customer),
                  onInvoice: () => context.push(
                    '/invoices/new?customer=${Uri.encodeComponent(d.customer.id)}',
                  ),
                  onStatement: () => shareStatement(
                    context,
                    ref,
                    kind: PartyKind.customer,
                    partyId: d.customer.id,
                  ),
                ),
              ),
              if (d.entries.isEmpty)
                const Padding(
                  padding: EdgeInsets.only(top: Space.xxl),
                  child: EmptyState(
                    icon: Icons.receipt_long_outlined,
                    title: 'No entries yet',
                    body: 'Record credit given or a payment received below.',
                  ),
                )
              else ...[
                SectionHeader(
                  'Recent entries',
                  trailing: Text(
                    '${d.entries.length}',
                    style: Theme.of(context).textTheme.labelMedium,
                  ),
                ),
                ...groupedEntries(
                  d.entries,
                  showCustomer: false,
                  onTap: (e) => showEntryActions(context, e),
                ),
                if (d.entries.length >= 20)
                  Padding(
                    padding: const EdgeInsets.all(Space.l),
                    child: Text(
                      'Showing the latest 20 entries. See Reports for the full history.',
                      textAlign: TextAlign.center,
                      style: Theme.of(context).textTheme.bodySmall,
                    ),
                  ),
              ],
            ],
          ),
        ),
      ),
      bottomNavigationBar: customer == null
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
                        key: const Key('detail.credit'),
                        style: FilledButton.styleFrom(
                          backgroundColor: Theme.of(
                            context,
                          ).colorScheme.creditColor,
                          foregroundColor: Theme.of(
                            context,
                          ).colorScheme.onLedger,
                        ),
                        onPressed: () => showEntrySheet(
                          context,
                          customer: customer,
                          type: EntryType.credit,
                        ),
                        icon: const Icon(Icons.north_east_rounded),
                        label: const Text('Credit'),
                      ),
                    ),
                    const SizedBox(width: Space.m),
                    Expanded(
                      child: FilledButton.icon(
                        key: const Key('detail.payment'),
                        style: FilledButton.styleFrom(
                          backgroundColor: Theme.of(
                            context,
                          ).colorScheme.paymentColor,
                          foregroundColor: Theme.of(
                            context,
                          ).colorScheme.onLedger,
                        ),
                        onPressed: () => showEntrySheet(
                          context,
                          customer: customer,
                          type: EntryType.payment,
                        ),
                        icon: const Icon(Icons.south_west_rounded),
                        label: const Text('Payment'),
                      ),
                    ),
                  ],
                ),
              ),
            ),
    );
  }

  Future<void> _call(BuildContext context, Customer c) async {
    final ok = await launchUrl(Uri(scheme: 'tel', path: c.phoneNumber));
    if (!ok && context.mounted) {
      showSnack(
        context,
        'Calling is not available on this device',
        error: true,
      );
    }
  }

  Future<void> _remind(BuildContext context, WidgetRef ref, Customer c) async {
    final profile = ref.read(authProvider).value;
    final text = buildReminder(
      business: profile?.businessName ?? 'us',
      customer: c,
      upiId: profile?.upiId,
    );
    final via = await showGlassSheet<String>(
      context: context,
      builder: (ctx) => SafeArea(
        top: false,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Padding(
              padding: const EdgeInsets.fromLTRB(20, Space.s, 20, Space.s),
              child: Align(
                alignment: Alignment.centerLeft,
                child: Text(
                  'Send reminder to ${c.name}',
                  style: Theme.of(ctx).textTheme.titleLarge?.copyWith(
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.3,
                  ),
                ),
              ),
            ),
            ListTile(
              key: const Key('remind.whatsapp'),
              leading: const IconTile(
                Icons.chat_rounded,
                color: Color(0xFF1FA855),
              ),
              title: const Text('WhatsApp'),
              onTap: () => Navigator.pop(ctx, 'wa'),
            ),
            ListTile(
              key: const Key('remind.sms'),
              leading: const IconTile(Icons.sms_rounded),
              title: const Text('SMS'),
              onTap: () => Navigator.pop(ctx, 'sms'),
            ),
            ListTile(
              key: const Key('remind.share'),
              leading: const IconTile(Icons.ios_share_rounded),
              title: const Text('Other apps'),
              onTap: () => Navigator.pop(ctx, 'share'),
            ),
            const SizedBox(height: Space.s),
          ],
        ),
      ),
    );
    if (via == null || !context.mounted) return;
    if (via == 'share') {
      await SharePlus.instance.share(ShareParams(text: text));
      return;
    }
    final phone = c.phoneNumber!;
    final uri = via == 'wa'
        ? Uri.parse(
            'https://wa.me/${whatsAppNumber(phone)}?text=${Uri.encodeComponent(text)}',
          )
        // Messages on iOS takes `&body=`; Android takes `?body=`.
        : Uri.parse(
            'sms:$phone${Theme.of(context).platform == TargetPlatform.iOS ? '&' : '?'}'
            'body=${Uri.encodeComponent(text)}',
          );
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && context.mounted) {
      showSnack(
        context,
        via == 'wa' ? 'Could not open WhatsApp' : 'Could not open Messages',
        error: true,
      );
    }
  }

  Future<void> _confirmDelete(
    BuildContext context,
    WidgetRef ref,
    Customer c,
  ) async {
    // A customer with a balance is a money record: never one tap away from
    // deletion. Settle (or undo entries) first — same rule as suppliers.
    if (!c.balance.isZero) {
      await showDialog<void>(
        context: context,
        builder: (ctx) => AlertDialog(
          title: Text("Can't delete ${c.name} yet"),
          content: Text(
            c.balance.isPositive
                ? '${c.name} still owes ${c.balance.format()}. Record the payment first, then delete.'
                : '${c.name} has an advance of ${c.balance.abs().format()}. Settle it first, then delete.',
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.pop(ctx),
              child: const Text('OK'),
            ),
          ],
        ),
      );
      return;
    }
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Delete ${c.name}?'),
        content: const Text(
          'The balance is settled. The contact will be removed. Entries and notes stay in reports under Removed customer.',
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(ctx).colorScheme.error,
              minimumSize: const Size(0, 44),
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Delete'),
          ),
        ],
      ),
    );
    if (yes != true || !context.mounted) return;
    try {
      await ref.read(repositoryProvider).deleteCustomer(c.id);
      invalidateLedger(ref);
      if (!context.mounted) return;
      closeRecord(context);
      showSnack(context, '${c.name} deleted');
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }
}

/// International number for wa.me: keeps an explicit +country code, else
/// prefixes the device region's code. (Phones are stored as local numbers today.)
String whatsAppNumber(String phone, {String? region}) {
  final raw = phone.trim();
  final digits = raw.replaceAll(RegExp(r'\D'), '');
  if (raw.startsWith('+')) return digits;
  const dial = {
    'IN': '91',
    'AE': '971',
    'SA': '966',
    'QA': '974',
    'OM': '968',
    'KW': '965',
    'BH': '973',
    'GB': '44',
    'US': '1',
    'SG': '65',
    'MY': '60',
  };
  final code =
      dial[(region ?? ui.PlatformDispatcher.instance.locale.countryCode ?? 'IN')
          .toUpperCase()] ??
      '91';
  final local = digits.startsWith('0') ? digits.substring(1) : digits;
  return local.length > 10 && local.startsWith(code) ? local : '$code$local';
}

class _BalanceCard extends StatelessWidget {
  const _BalanceCard(
    this.c, {
    required this.onCall,
    required this.onRemind,
    required this.onStatement,
    required this.onInvoice,
  });
  final Customer c;
  final VoidCallback? onCall;
  final VoidCallback? onRemind;
  final VoidCallback onStatement;
  final VoidCallback onInvoice;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final color = c.balance.isNegative ? InkHero.payment : Colors.white;
    final limit = c.creditLimit;
    final used = limit == null || !c.balance.isPositive
        ? 0.0
        : (c.balance.minor / limit.minor).clamp(0.0, 1.0);
    return InkHero(
      padding: const EdgeInsets.fromLTRB(20, 18, 20, 10),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          PartyHeading(
            name: c.name,
            initials: c.initials,
            phone: c.phoneNumber,
          ),
          const SizedBox(height: Space.l),
          // Label and due date share a row so the card stays short.
          Row(
            children: [
              Expanded(
                child: Text(
                  c.balance.isPositive
                      ? 'To collect'
                      : c.balance.isNegative
                      ? 'Advance received'
                      : 'All settled',
                  style: t.textTheme.bodyLarge?.copyWith(color: InkHero.muted),
                ),
              ),
              if (c.due != null)
                HeroPill(
                  c.due!.label,
                  icon: Icons.schedule_rounded,
                  color: c.due!.overdue ? InkHero.credit : InkHero.warning,
                ),
            ],
          ),
          HeroAmount(c.balance.abs(), color: color, size: 38),
          if (limit != null) ...[
            const SizedBox(height: Space.s),
            ClipRRect(
              borderRadius: BorderRadius.circular(4),
              child: LinearProgressIndicator(
                value: used,
                minHeight: 4,
                color: c.isOverLimit ? InkHero.warning : Colors.white,
                backgroundColor: Colors.white.withValues(alpha: 0.14),
                semanticsLabel: 'Credit limit used',
              ),
            ),
            const SizedBox(height: 6),
            Text(
              c.isOverLimit
                  ? 'Over the ${limit.format()} credit limit by ${(c.balance - limit).format()}'
                  : '${(used * 100).round()}% of ${limit.format()} credit limit used',
              style: t.textTheme.bodySmall?.copyWith(
                color: c.isOverLimit ? InkHero.warning : InkHero.muted,
              ),
            ),
          ],
          const SizedBox(height: Space.m),
          Row(
            children: [
              Expanded(
                child: RoundAction(
                  onInk: true,
                  dense: true,
                  icon: Icons.call_rounded,
                  label: 'Call',
                  onTap: onCall,
                ),
              ),
              Expanded(
                child: RoundAction(
                  onInk: true,
                  dense: true,
                  icon: Icons.chat_rounded,
                  label: 'Remind',
                  onTap: onRemind,
                ),
              ),
              Expanded(
                child: RoundAction(
                  key: const Key('detail.invoice'),
                  onInk: true,
                  dense: true,
                  icon: Icons.receipt_long_rounded,
                  label: 'Invoice',
                  onTap: onInvoice,
                ),
              ),
              Expanded(
                child: RoundAction(
                  key: const Key('detail.statement'),
                  onInk: true,
                  dense: true,
                  icon: Icons.description_rounded,
                  label: 'Statement',
                  onTap: onStatement,
                ),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
