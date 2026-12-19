import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import 'entry_attachments.dart';

/// Entry details with "Undo". Undo posts a reversal — the opposite entry —
/// so the history shows both and nothing is silently deleted or edited.
Future<void> showEntryActions(BuildContext context, Entry e) =>
    showGlassSheet<void>(
      context: context,
      showDragHandle: true,
      useSafeArea: true,
      isScrollControlled: true,
      builder: (_) => _EntryActions(e),
    );

class _EntryActions extends ConsumerStatefulWidget {
  const _EntryActions(this.e);
  final Entry e;
  @override
  ConsumerState<_EntryActions> createState() => _EntryActionsState();
}

class _EntryActionsState extends ConsumerState<_EntryActions> {
  bool _busy = false;

  Future<void> _undo() async {
    final reason = TextEditingController();
    final yes = await showDialog<bool>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('Undo this entry?'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              'An opposite entry of ${widget.e.amount.format()} will be added and the balance corrected. '
              'Both stay in the history so the record is never lost.',
            ),
            const SizedBox(height: Space.m),
            TextField(
              controller: reason,
              maxLength: 200,
              decoration: const InputDecoration(
                labelText: 'Reason (optional)',
                counterText: '',
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(ctx, false),
            child: const Text('Cancel'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(minimumSize: const Size(0, 44)),
            onPressed: () => Navigator.pop(ctx, true),
            child: const Text('Undo entry'),
          ),
        ],
      ),
    );
    if (yes != true) return;
    setState(() => _busy = true);
    try {
      await ref
          .read(repositoryProvider)
          .reverseEntry(
            widget.e,
            reason: reason.text.trim().isEmpty ? null : reason.text.trim(),
          );
      if (widget.e.kind == PartyKind.customer) {
        invalidateLedger(ref, customerId: widget.e.customerId);
      } else {
        invalidateSuppliers(ref, supplierId: widget.e.customerId);
      }
      if (!mounted) return;
      Navigator.pop(context);
      showSnack(context, 'Entry undone — a reversal was added');
    } on ApiException catch (err) {
      if (mounted) showSnack(context, err.message, error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final e = widget.e;
    final t = Theme.of(context);
    final color = e.type == EntryType.credit
        ? t.colorScheme.creditColor
        : t.colorScheme.paymentColor;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            e.typeLabel,
            style: t.textTheme.titleMedium?.copyWith(
              color: t.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: Space.xs),
          Text(
            e.amount.format(),
            style: t.textTheme.displaySmall?.copyWith(
              fontWeight: FontWeight.w800,
              color: color,
            ),
          ),
          const SizedBox(height: Space.l),
          _row(context, Icons.person_outline, e.customerName),
          _row(
            context,
            Icons.event_outlined,
            DateFormat.yMMMEd().add_jm().format(e.date),
          ),
          if (e.description != null)
            _row(context, Icons.notes_outlined, e.description!),
          if (e.isReversal)
            _row(
              context,
              Icons.undo_rounded,
              'This is a reversal of an earlier entry',
            ),
          if (e.isReversed)
            _row(
              context,
              Icons.block_outlined,
              'Undone — a reversal entry cancels this one',
            ),
          if (e.isInvoice)
            _row(
              context,
              Icons.receipt_outlined,
              'From an invoice — cancel the invoice to reverse it',
            ),
          const SizedBox(height: Space.m),
          EntryAttachmentsSection(
            entry: e,
            onChanged: () {
              if (e.kind == PartyKind.customer) {
                invalidateLedger(ref, customerId: e.customerId);
              } else {
                invalidateSuppliers(ref, supplierId: e.customerId);
              }
            },
          ),
          const SizedBox(height: Space.l),
          if (e.canUndo)
            OutlinedButton.icon(
              key: const Key('entry.undo'),
              onPressed: _busy ? null : _undo,
              icon: _busy
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2),
                    )
                  : const Icon(Icons.undo_rounded),
              label: const Text('Undo this entry'),
            ),
        ],
      ),
    );
  }

  Widget _row(BuildContext context, IconData icon, String text) => Padding(
    padding: const EdgeInsets.only(bottom: Space.s),
    child: Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Icon(
          icon,
          size: 20,
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
        const SizedBox(width: Space.m),
        Expanded(child: Text(text)),
      ],
    ),
  );
}
