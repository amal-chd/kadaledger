import 'package:flutter/material.dart';

import '../../core/widgets/glass.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:share_plus/share_plus.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import 'statement.dart';
import 'statement_pdf.dart';

enum StatementPeriod { all, thisMonth, lastMonth }

/// Pick a period, fetch the full history, build the PDF on the device, share it.
Future<void> shareStatement(
  BuildContext context,
  WidgetRef ref, {
  required PartyKind kind,
  required String partyId,
}) async {
  final period = await showGlassSheet<StatementPeriod>(
    context: context,
    showDragHandle: true,
    builder: (ctx) => SafeArea(
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          const Padding(
            padding: EdgeInsets.only(bottom: Space.s),
            child: Text(
              'Share statement',
              style: TextStyle(fontSize: 18, fontWeight: FontWeight.w700),
            ),
          ),
          ListTile(
            leading: const Icon(Icons.all_inclusive_rounded),
            title: const Text('Full history'),
            onTap: () => Navigator.pop(ctx, StatementPeriod.all),
          ),
          ListTile(
            leading: const Icon(Icons.calendar_month_outlined),
            title: const Text('This month'),
            onTap: () => Navigator.pop(ctx, StatementPeriod.thisMonth),
          ),
          ListTile(
            leading: const Icon(Icons.history_rounded),
            title: const Text('Last month'),
            onTap: () => Navigator.pop(ctx, StatementPeriod.lastMonth),
          ),
          const SizedBox(height: Space.s),
        ],
      ),
    ),
  );
  if (period == null || !context.mounted) return;

  final now = DateTime.now();
  final (from, to) = switch (period) {
    StatementPeriod.all => (null, now),
    StatementPeriod.thisMonth => (DateTime(now.year, now.month, 1), now),
    StatementPeriod.lastMonth => (
      DateTime(now.year, now.month - 1, 1),
      DateTime(now.year, now.month, 0),
    ),
  };

  showSnack(context, 'Preparing statement…');
  try {
    final repo = ref.read(repositoryProvider);
    final profile = ref.read(authProvider).value;
    late final String name;
    String? phone;
    late final List<Entry> entries;
    late final bool historyMayBeIncomplete;
    if (kind == PartyKind.customer) {
      final d = await repo.customer(partyId, limit: 2000);
      historyMayBeIncomplete = d.historyMayBeIncomplete;
      (name, phone, entries) = (
        d.customer.name,
        d.customer.phoneNumber,
        d.entries,
      );
    } else {
      final d = await repo.supplier(partyId, limit: 2000);
      historyMayBeIncomplete = d.historyMayBeIncomplete;
      (name, phone, entries) = (
        d.supplier.name,
        d.supplier.phoneNumber,
        d.entries,
      );
    }
    if (historyMayBeIncomplete) {
      throw ApiException(
        'The app could not load the complete account history. Export your records from the web dashboard.',
      );
    }
    final st = Statement.compute(
      entries,
      from: from,
      to: to,
      currency: repo.currency,
    );
    final bytes = await buildStatementPdf(
      businessName: profile?.businessName ?? 'Kada Ledger',
      businessPhone: profile?.phoneNumber,
      kind: kind,
      partyName: name,
      partyPhone: phone,
      statement: st,
    );
    if (!context.mounted) return;
    ScaffoldMessenger.of(context).hideCurrentSnackBar();
    final safe = name.replaceAll(RegExp(r'[^A-Za-z0-9]+'), '_');
    final box = context.findRenderObject() as RenderBox?;
    await SharePlus.instance.share(
      ShareParams(
        files: [
          XFile.fromData(
            bytes,
            mimeType: 'application/pdf',
            name: 'Statement_$safe.pdf',
          ),
        ],
        fileNameOverrides: ['Statement_$safe.pdf'],
        subject: 'Statement – $name',
        sharePositionOrigin: box == null
            ? null
            : box.localToGlobal(Offset.zero) & box.size,
      ),
    );
  } on ApiException catch (e) {
    if (context.mounted) showSnack(context, e.message, error: true);
  } catch (_) {
    if (context.mounted) {
      showSnack(
        context,
        'Could not share the statement. Try again.',
        error: true,
      );
    }
  }
}
