import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:share_plus/share_plus.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/billing_models.dart';
import 'invoice_pdf.dart';

/// An issued invoice: tax breakdown, share as PDF, cancel with a reason.
class InvoiceDetailScreen extends ConsumerWidget {
  const InvoiceDetailScreen({super.key, required this.id});
  final String id;

  Future<void> _share(BuildContext context, Invoice inv) async {
    try {
      final bytes = await buildInvoicePdf(inv);
      if (!context.mounted) return;
      final name = '${inv.number.replaceAll('/', '-')}.pdf';
      final box = context.findRenderObject() as RenderBox?;
      await SharePlus.instance.share(
        ShareParams(
          files: [
            XFile.fromData(bytes, mimeType: 'application/pdf', name: name),
          ],
          fileNameOverrides: [name],
          subject: '${inv.title} ${inv.number}',
          sharePositionOrigin: box == null
              ? null
              : box.localToGlobal(Offset.zero) & box.size,
        ),
      );
    } catch (_) {
      if (context.mounted) {
        showSnack(
          context,
          'Could not share the invoice. Try again.',
          error: true,
        );
      }
    }
  }

  Future<void> _cancel(BuildContext context, WidgetRef ref, Invoice inv) async {
    final reason = TextEditingController();
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: Text('Cancel ${inv.number}?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              '${inv.total.format()} comes off ${inv.buyerName}’s balance and stock is returned. The invoice number stays used. '
              'Under GST, cancel only before you file GSTR-1 for ${inv.issueDate.length >= 7 ? inv.issueDate.substring(0, 7) : 'that month'}.',
            ),
            const SizedBox(height: Space.m),
            TextField(
              key: const Key('cancel.reason'),
              controller: reason,
              autofocus: true,
              maxLength: 200,
              decoration: const InputDecoration(
                labelText: 'Reason',
                counterText: '',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Keep invoice'),
          ),
          FilledButton(
            key: const Key('cancel.confirm'),
            style: FilledButton.styleFrom(
              backgroundColor: Theme.of(ctx).colorScheme.error,
            ),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Cancel invoice'),
          ),
        ],
      ),
    );
    if (yes != true) return;
    if (reason.text.trim().isEmpty) {
      if (context.mounted) {
        showSnack(context, 'Give a reason for cancelling', error: true);
      }
      return;
    }
    try {
      await ref
          .read(repositoryProvider)
          .cancelInvoice(inv.id, reason.text.trim());
      invalidateBilling(ref, customerId: inv.customerId, invoiceId: inv.id);
      if (context.mounted) {
        showSnack(context, 'Invoice cancelled — balance and stock restored');
      }
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final value = ref.watch(invoiceDetailProvider(id));
    final t = Theme.of(context);
    return Scaffold(
      appBar: AppBar(
        title: Text(value.value?.number ?? 'Invoice'),
        actions: [
          if (value.hasValue) ...[
            IconButton(
              key: const Key('invoice.share'),
              tooltip: 'Share PDF',
              icon: const Icon(Icons.ios_share_rounded),
              onPressed: () => _share(context, value.requireValue),
            ),
            if (!value.requireValue.cancelled)
              PopupMenuButton<String>(
                key: const Key('invoice.menu'),
                onSelected: (_) => _cancel(context, ref, value.requireValue),
                itemBuilder: (_) => const [
                  PopupMenuItem(value: 'cancel', child: Text('Cancel invoice')),
                ],
              ),
          ],
        ],
      ),
      body: AsyncBody<Invoice>(
        value: value,
        onRetry: () => ref.invalidate(invoiceDetailProvider(id)),
        data: (inv) {
          Widget kv(String k, String v, {bool bold = false}) => Padding(
            padding: const EdgeInsets.symmetric(vertical: 3),
            child: Row(
              mainAxisAlignment: MainAxisAlignment.spaceBetween,
              children: [
                Text(
                  k,
                  style: bold
                      ? t.textTheme.titleMedium?.copyWith(
                          fontWeight: FontWeight.w800,
                        )
                      : null,
                ),
                Text(
                  v,
                  style:
                      (bold ? t.textTheme.titleMedium : t.textTheme.bodyMedium)
                          ?.copyWith(
                            fontWeight: bold
                                ? FontWeight.w800
                                : FontWeight.w600,
                          ),
                ),
              ],
            ),
          );
          return ListView(
            padding: const EdgeInsets.all(Space.l),
            children: [
              if (inv.cancelled)
                Card(
                  margin: const EdgeInsets.only(bottom: Space.m),
                  color: t.colorScheme.errorContainer,
                  child: ListTile(
                    leading: const Icon(Icons.block_rounded),
                    title: const Text('Cancelled'),
                    subtitle: Text(inv.cancelReason ?? ''),
                  ),
                ),
              InkHero(
                child: SizedBox(
                  width: double.infinity,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        inv.title,
                        style: t.textTheme.bodyLarge?.copyWith(
                          color: InkHero.muted,
                        ),
                      ),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        child: Text(
                          inv.total.format(),
                          key: const Key('invoice.total'),
                          style: t.textTheme.displaySmall?.copyWith(
                            color: Colors.white,
                            fontSize: 40,
                            fontWeight: FontWeight.w700,
                            letterSpacing: -1.2,
                            decoration: inv.cancelled
                                ? TextDecoration.lineThrough
                                : null,
                            decorationColor: Colors.white,
                          ),
                        ),
                      ),
                      const SizedBox(height: Space.m),
                      Text(
                        inv.buyerName,
                        style: t.textTheme.titleMedium?.copyWith(
                          color: Colors.white,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                      Text(
                        [
                          _prettyDate(inv.issueDate),
                          if (inv.buyer.gstin != null)
                            'GSTIN ${inv.buyer.gstin}',
                        ].join(' · '),
                        style: t.textTheme.bodyMedium?.copyWith(
                          color: InkHero.muted,
                        ),
                      ),
                      if (inv.isGst)
                        Text(
                          'Place of supply: ${gstStates[inv.placeOfSupply] ?? inv.placeOfSupply} · ${inv.interState ? 'IGST' : 'CGST + SGST'}',
                          style: t.textTheme.bodyMedium?.copyWith(
                            color: InkHero.muted,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: Space.l),
              Card(
                child: Column(
                  children: [
                    for (final l in inv.lines)
                      ListTile(
                        title: Text(
                          l.description,
                          style: const TextStyle(fontWeight: FontWeight.w600),
                        ),
                        subtitle: Text(
                          [
                            '${fmtQty(l.quantity)} ${l.unit ?? ''} × ${l.unitPrice.format()}'
                                .trim(),
                            if (l.hsn != null) 'HSN ${l.hsn}',
                            '${inv.isGst ? 'GST' : 'Tax'} ${fmtQty(l.rate)}%',
                          ].join(' · '),
                        ),
                        trailing: Text(
                          l.total.format(),
                          style: const TextStyle(fontWeight: FontWeight.w700),
                        ),
                      ),
                  ],
                ),
              ),
              const SizedBox(height: Space.m),
              Card(
                child: Padding(
                  padding: const EdgeInsets.all(Space.l),
                  child: Column(
                    children: [
                      kv('Taxable value', inv.taxable.format()),
                      if (inv.isGst && inv.interState)
                        kv('IGST', inv.igst.format()),
                      if (inv.isGst && !inv.interState) ...[
                        kv('CGST', inv.cgst.format()),
                        kv('SGST', inv.sgst.format()),
                      ],
                      if (!inv.isGst) kv('Tax', inv.tax.format()),
                      if (!inv.roundOff.isZero)
                        kv(
                          'Round off',
                          '${inv.roundOff.isNegative ? '−' : '+'}${inv.roundOff.abs().format()}',
                        ),
                      const Divider(),
                      kv('Total', inv.total.format(), bold: true),
                      if (inv.amountInWords != null)
                        Padding(
                          padding: const EdgeInsets.only(top: Space.s),
                          child: Text(
                            inv.amountInWords!,
                            style: t.textTheme.bodySmall,
                          ),
                        ),
                    ],
                  ),
                ),
              ),
              const SizedBox(height: Space.l),
              FilledButton.icon(
                onPressed: () => _share(context, inv),
                icon: const Icon(Icons.picture_as_pdf_outlined),
                label: const Text('Share PDF'),
              ),
            ],
          );
        },
      ),
    );
  }
}

/// 2026-12-19 as the phone's own date style; anything else as it came.
String _prettyDate(String ymd) {
  final d = DateTime.tryParse(ymd);
  return d == null ? ymd : DateFormat.yMMMd().format(d);
}
