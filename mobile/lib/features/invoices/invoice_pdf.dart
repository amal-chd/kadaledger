import 'dart:typed_data';

import 'package:intl/intl.dart';
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../core/money.dart';
import '../../core/pdf_fonts.dart';
import '../../data/billing_models.dart';
import '../statements/statement_pdf.dart' show pdfSafe;

/// "INR 1,023.76" — ISO code, since the built-in PDF fonts have no ₹ glyph.
String _amt(Money m) {
  final f = NumberFormat.currency(
    name: m.currency,
    symbol: '${m.currency} ',
    decimalDigits: Money.decimalsFor(m.currency),
  );
  final s = f.format(double.parse(m.abs().toDecimalString()));
  return m.isNegative ? '-$s' : s;
}

/// The issued invoice as an A4 PDF, laid out like a GST tax invoice.
Future<Uint8List> buildInvoicePdf(Invoice inv) async {
  final doc = pw.Document(
    theme: await pdfTheme(),
    title: '${inv.title} ${inv.number}',
    author: inv.seller.name ?? '',
    creator: 'Kada Ledger',
  );
  final brand = PdfColor.fromHex('#C4532B');
  final muted = PdfColor.fromHex('#6B7280');
  final line = PdfColor.fromHex('#E5E7EB');
  pw.TextStyle st({double size = 9, bool bold = false, PdfColor? color}) =>
      pw.TextStyle(
        fontSize: size,
        fontWeight: bold ? pw.FontWeight.bold : null,
        color: color,
      );
  String s(String? v) => pdfSafe(v ?? '');

  final gst = inv.isGst;
  final headers = [
    '#',
    'Item',
    if (gst) 'HSN',
    'Qty',
    'Rate',
    'Taxable',
    gst ? (inv.interState ? 'IGST' : 'CGST + SGST') : 'Tax',
    'Amount',
  ];
  final rows = <List<String>>[
    for (var i = 0; i < inv.lines.length; i++)
      () {
        final l = inv.lines[i];
        final tax = !gst
            ? '${_amt(l.tax)} @${fmtQty(l.rate)}%'
            : inv.interState
            ? '${_amt(l.igst)} @${fmtQty(l.rate)}%'
            : '${_amt(l.cgst)} + ${_amt(l.sgst)} @${fmtQty(l.rate / 2)}%+${fmtQty(l.rate / 2)}%';
        return [
          '${i + 1}',
          s(l.description),
          if (gst) l.hsn ?? '-',
          '${fmtQty(l.quantity)} ${l.unit ?? ''}'.trim(),
          _amt(l.unitPrice),
          _amt(l.taxable),
          tax,
          _amt(l.total),
        ];
      }(),
  ];

  pw.Widget kv(String k, String v, {bool bold = false}) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 1.5),
    child: pw.Row(
      mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
      children: [
        pw.Text(
          k,
          style: st(bold: bold, size: bold ? 11 : 9),
        ),
        pw.Text(
          v,
          style: st(bold: bold, size: bold ? 11 : 9),
        ),
      ],
    ),
  );

  doc.addPage(
    pw.MultiPage(
      pageTheme: pw.PageTheme(
        pageFormat: PdfPageFormat.a4,
        margin: const pw.EdgeInsets.all(32),
        buildBackground: inv.cancelled
            ? (_) => pw.Center(
                child: pw.Transform.rotate(
                  angle: -0.3,
                  child: pw.Text(
                    'CANCELLED',
                    style: st(
                      size: 72,
                      bold: true,
                      color: PdfColor.fromHex('#F3C7C7'),
                    ),
                  ),
                ),
              )
            : null,
      ),
      maxPages: 200,
      footer: (ctx) => pw.Align(
        alignment: pw.Alignment.centerRight,
        child: pw.Text(
          'Page ${ctx.pageNumber} of ${ctx.pagesCount}',
          style: st(color: muted, size: 8),
        ),
      ),
      build: (_) => [
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          children: [
            pw.Expanded(
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(s(inv.seller.name), style: st(size: 15, bold: true)),
                  if (inv.seller.address != null)
                    pw.Text(s(inv.seller.address), style: st(color: muted)),
                  if (inv.seller.phone != null)
                    pw.Text(
                      'Phone: ${inv.seller.phone}',
                      style: st(color: muted),
                    ),
                  if (inv.seller.gstin != null)
                    pw.Text(
                      'GSTIN: ${inv.seller.gstin}',
                      style: st(bold: true),
                    ),
                  if (inv.seller.stateCode != null)
                    pw.Text(
                      'State: ${gstStates[inv.seller.stateCode] ?? ''} (${inv.seller.stateCode})',
                      style: st(color: muted),
                    ),
                ],
              ),
            ),
            pw.SizedBox(width: 16),
            pw.Column(
              crossAxisAlignment: pw.CrossAxisAlignment.end,
              children: [
                pw.Text(
                  inv.title.toUpperCase(),
                  style: st(size: 16, bold: true, color: brand),
                ),
                pw.Text('No. ${inv.number}', style: st(bold: true)),
                pw.Text('Date: ${inv.issueDate}', style: st()),
                pw.Text('Due: ${inv.dueDate}', style: st()),
              ],
            ),
          ],
        ),
        pw.Divider(color: line),
        pw.Row(
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  pw.Text(
                    'BILL TO',
                    style: st(size: 8, color: muted, bold: true),
                  ),
                  pw.Text(s(inv.buyerName), style: st(bold: true, size: 10)),
                  if (inv.buyer.address != null)
                    pw.Text(s(inv.buyer.address), style: st(color: muted)),
                  if (inv.buyer.phone != null)
                    pw.Text(inv.buyer.phone!, style: st(color: muted)),
                  if (inv.buyer.gstin != null)
                    pw.Text('GSTIN: ${inv.buyer.gstin}', style: st(bold: true)),
                ],
              ),
            ),
            pw.SizedBox(width: 16),
            if (gst)
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.end,
                children: [
                  pw.Text(
                    'Place of supply: ${gstStates[inv.placeOfSupply] ?? ''} (${inv.placeOfSupply ?? ''})',
                    style: st(),
                  ),
                  pw.Text('Reverse charge: No', style: st()),
                  if (inv.taxInclusive)
                    pw.Text('Prices include GST', style: st(color: muted)),
                ],
              ),
          ],
        ),
        pw.SizedBox(height: 12),
        pw.TableHelper.fromTextArray(
          headers: headers,
          data: rows,
          headerStyle: st(bold: true, size: 8, color: muted),
          cellStyle: st(size: 8.5),
          headerDecoration: pw.BoxDecoration(
            border: pw.Border(bottom: pw.BorderSide(color: line)),
          ),
          rowDecoration: pw.BoxDecoration(
            border: pw.Border(bottom: pw.BorderSide(color: line, width: 0.5)),
          ),
          cellAlignments: {
            for (var i = 3; i < headers.length; i++)
              i: pw.Alignment.centerRight,
          },
          border: null,
        ),
        pw.SizedBox(height: 12),
        pw.Row(
          crossAxisAlignment: pw.CrossAxisAlignment.start,
          children: [
            pw.Expanded(
              child: pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.start,
                children: [
                  if (inv.amountInWords != null)
                    pw.Text(
                      'Amount in words: ${inv.amountInWords}',
                      style: st(bold: true),
                    ),
                  if (inv.notes != null)
                    pw.Padding(
                      padding: const pw.EdgeInsets.only(top: 8),
                      child: pw.Text(s(inv.notes), style: st(color: muted)),
                    ),
                  if (inv.cancelled)
                    pw.Padding(
                      padding: const pw.EdgeInsets.only(top: 8),
                      child: pw.Text(
                        'Cancelled: ${s(inv.cancelReason)}',
                        style: st(color: PdfColors.red800),
                      ),
                    ),
                ],
              ),
            ),
            pw.SizedBox(width: 24),
            pw.SizedBox(
              width: 200,
              child: pw.Column(
                children: [
                  kv('Taxable value', _amt(inv.taxable)),
                  if (gst && inv.interState) kv('IGST', _amt(inv.igst)),
                  if (gst && !inv.interState) ...[
                    kv('CGST', _amt(inv.cgst)),
                    kv('SGST', _amt(inv.sgst)),
                  ],
                  if (!gst) kv('Tax', _amt(inv.tax)),
                  if (!inv.roundOff.isZero)
                    kv(
                      'Round off',
                      '${inv.roundOff.isNegative ? '-' : '+'}${_amt(inv.roundOff.abs())}',
                    ),
                  pw.Divider(color: line),
                  kv('Total', _amt(inv.total), bold: true),
                ],
              ),
            ),
          ],
        ),
        pw.SizedBox(height: 24),
        pw.Row(
          mainAxisAlignment: pw.MainAxisAlignment.spaceBetween,
          children: [
            pw.Text(
              'This is a computer-generated invoice.',
              style: st(size: 8, color: muted),
            ),
            pw.Text(
              'For ${s(inv.seller.name)}\n\nAuthorised signatory',
              style: st(size: 8, color: muted),
              textAlign: pw.TextAlign.right,
            ),
          ],
        ),
      ],
    ),
  );
  return doc.save();
}
