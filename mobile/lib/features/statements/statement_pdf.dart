import 'dart:typed_data';

import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../core/money.dart';
import '../../core/pdf_fonts.dart';
import '../../data/models.dart';
import 'statement.dart';

/// Amounts as "INR 1,212.50": the ISO code reads correctly in every market
/// and avoids glyphs (₹, ﷼) missing from the built-in PDF fonts.
String _amt(Money m) {
  final d = Money.decimalsFor(m.currency);
  final f = NumberFormat.currency(
    name: m.currency,
    symbol: '${m.currency} ',
    decimalDigits: d,
  );
  final s = f.format(double.parse(m.abs().toDecimalString()));
  return m.isNegative ? '-$s' : s;
}

/// The built-in PDF fonts cover Latin-1 only. Map common typographic
/// punctuation to ASCII so it never renders as missing-glyph boxes.
/// (Non-Latin scripts — Devanagari, Malayalam, Arabic — need bundled Unicode
/// fonts; tracked as an open item.)
String pdfSafe(String s) => s
    .replaceAll(RegExp('[\u201C\u201D\u201E\u2033]'), '"')
    .replaceAll(RegExp('[\u2018\u2019\u201A\u2032]'), "'")
    .replaceAll(RegExp('[\u2013\u2014]'), '-')
    .replaceAll('\u2026', '...')
    .replaceAll('\u20B9', 'INR ');

String _balanceText(Money m, PartyKind kind) {
  if (m.isZero) return 'Settled';
  if (kind == PartyKind.customer) {
    return m.isPositive ? '${_amt(m)} due' : '${_amt(m.abs())} advance';
  }
  return m.isPositive ? '${_amt(m)} payable' : '${_amt(m.abs())} advance';
}

Future<Uint8List> buildStatementPdf({
  required String businessName,
  String? businessPhone,
  required PartyKind kind,
  required String partyName,
  String? partyPhone,
  required Statement statement,
  DateTime? generatedAt,
}) async {
  final doc = pw.Document(
    theme: await pdfTheme(),
    title: 'Statement – $partyName',
    author: businessName,
    creator: 'Kada Ledger',
  );
  final df = DateFormat('d MMM yyyy');
  final brand = PdfColor.fromHex('#C4532B');
  final muted = PdfColor.fromHex('#6B7280');
  final upLabel = kind == PartyKind.customer ? 'Credit given' : 'Purchases';
  final downLabel = kind == PartyKind.customer
      ? 'Payments received'
      : 'Payments made';
  final period = statement.from == null
      ? 'Up to ${df.format(statement.to)}'
      : '${df.format(statement.from!)} - ${df.format(statement.to)}';

  pw.Widget kv(String k, String v, {bool bold = false}) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 2),
    child: pw.Row(
      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
      children: [
        pw.Text(k, style: pw.TextStyle(color: muted)),
        pw.Text(
          v,
          style: pw.TextStyle(
            fontWeight: bold ? pw.FontWeight.bold : pw.FontWeight.normal,
          ),
        ),
      ],
    ),
  );

  doc.addPage(
    pw.MultiPage(
      pageFormat: PdfPageFormat.a4,
      maxPages: 200,
      margin: const pw.EdgeInsets.all(36),
      header: (ctx) => ctx.pageNumber == 1
          ? pw.SizedBox()
          : pw.Text(
              pdfSafe('$businessName - Statement for $partyName'),
              style: pw.TextStyle(color: muted, fontSize: 9),
            ),
      footer: (ctx) => pw.Row(
        mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
        children: [
          pw.Text(
            'Generated ${DateFormat('d MMM yyyy, HH:mm').format(generatedAt ?? DateTime.now())} with Kada Ledger',
            style: pw.TextStyle(color: muted, fontSize: 8),
          ),
          pw.Text(
            'Page ${ctx.pageNumber} of ${ctx.pagesCount}',
            style: pw.TextStyle(color: muted, fontSize: 8),
          ),
        ],
      ),
      build: (ctx) => [
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          children: [
            pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.start,
              children: [
                pw.Text(
                  pdfSafe(businessName),
                  style: pw.TextStyle(
                    fontSize: 18,
                    fontWeight: pw.FontWeight.bold,
                    color: brand,
                  ),
                ),
                if (businessPhone != null)
                  pw.Text(businessPhone, style: pw.TextStyle(color: muted)),
              ],
            ),
            pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.end,
              children: [
                pw.Text(
                  'ACCOUNT STATEMENT',
                  style: pw.TextStyle(
                    fontSize: 12,
                    fontWeight: pw.FontWeight.bold,
                  ),
                ),
                pw.Text(period, style: pw.TextStyle(color: muted)),
              ],
            ),
          ],
        ),
        pw.SizedBox(height: 18),
        pw.Container(
          padding: const pw.EdgeInsets.all(12),
          decoration: pw.BoxDecoration(
            border: pw.Border.all(color: PdfColors.grey300),
            borderRadius: pw.BorderRadius.circular(6),
          ),
          child: pw.Row(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Expanded(
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(
                      kind == PartyKind.customer ? 'CUSTOMER' : 'SUPPLIER',
                      style: pw.TextStyle(color: muted, fontSize: 8),
                    ),
                    pw.Text(
                      pdfSafe(partyName),
                      style: pw.TextStyle(
                        fontSize: 13,
                        fontWeight: pw.FontWeight.bold,
                      ),
                    ),
                    if (partyPhone != null) pw.Text(partyPhone),
                  ],
                ),
              ),
              pw.SizedBox(width: 24),
              pw.Expanded(
                child: pw.Column(
                  children: [
                    kv(
                      'Opening balance',
                      _balanceText(statement.opening, kind),
                    ),
                    kv(upLabel, _amt(statement.totalUp)),
                    kv(downLabel, _amt(statement.totalDown)),
                    pw.Divider(color: PdfColors.grey300),
                    kv(
                      'Closing balance',
                      _balanceText(statement.closing, kind),
                      bold: true,
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
        pw.SizedBox(height: 16),
        if (statement.rows.isEmpty)
          pw.Text(
            'No entries in this period.',
            style: pw.TextStyle(color: muted),
          )
        else
          pw.TableHelper.fromTextArray(
            headers: [
              'Date',
              'Details',
              upLabel,
              kind == PartyKind.customer ? 'Received' : 'Paid',
              'Balance',
            ],
            headerStyle: pw.TextStyle(
              fontWeight: pw.FontWeight.bold,
              fontSize: 9,
            ),
            headerDecoration: const pw.BoxDecoration(color: PdfColors.grey200),
            cellStyle: const pw.TextStyle(fontSize: 9),
            cellAlignments: {
              0: pw.Alignment.centerLeft,
              1: pw.Alignment.centerLeft,
              2: pw.Alignment.centerRight,
              3: pw.Alignment.centerRight,
              4: pw.Alignment.centerRight,
            },
            columnWidths: {
              0: const pw.FixedColumnWidth(62),
              1: const pw.FlexColumnWidth(3),
              2: const pw.FlexColumnWidth(2),
              3: const pw.FlexColumnWidth(2),
              4: const pw.FlexColumnWidth(2),
            },
            data: [
              for (final r in statement.rows)
                [
                  df.format(r.entry.date),
                  pdfSafe(
                    [
                      r.entry.description ?? r.entry.typeLabel,
                      if (r.entry.isReversal) '(reversal)',
                      if (r.entry.isReversed) '(undone)',
                    ].join(' '),
                  ),
                  r.entry.type == EntryType.credit ? _amt(r.entry.amount) : '',
                  r.entry.type == EntryType.payment ? _amt(r.entry.amount) : '',
                  _amt(r.balanceAfter),
                ],
            ],
          ),
      ],
    ),
  );
  return doc.save();
}
