import 'dart:convert';

import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/pdf_fonts.dart';
import 'package:kada_ledger/data/billing_models.dart';
import 'package:kada_ledger/data/models.dart';
import 'package:kada_ledger/features/invoices/invoice_pdf.dart';
import 'package:kada_ledger/features/statements/statement.dart';
import 'package:kada_ledger/features/statements/statement_pdf.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();

  test('PDF theme loads the bundled Unicode fonts', () async {
    final theme = await pdfTheme();
    expect(theme, isNotNull);
    expect(theme!.defaultTextStyle.fontFallback, hasLength(8));
  });

  test(
    'statement with Hindi and Malayalam names embeds those scripts',
    () async {
      final s = Statement.compute(
        const [],
        to: DateTime(2026, 12, 31),
        currency: 'INR',
      );
      final pdf = latin1.decode(
        await buildStatementPdf(
          businessName: 'ശ്രീ സ്റ്റോർ',
          kind: PartyKind.customer,
          partyName: 'राम कुमार',
          statement: s,
        ),
      );
      expect(pdf, contains('NotoSansMalayalam'));
      expect(pdf, contains('NotoSansDevanagari'));
    },
  );

  test('invoice with a Tamil buyer embeds the Tamil font', () async {
    final inv = Invoice.fromJson({
      'id': 'i',
      'invoiceNumber': 'INV/1',
      'issueDate': '2026-12-08',
      'currency': 'INR',
      'documentType': 'INVOICE',
      'taxMode': 'NONE',
      'status': 'ISSUED',
      'seller': {'name': 'Kirana'},
      'buyer': {'name': 'முருகன்'},
      'lines': [
        {
          'description': 'அரிசி',
          'quantity': 1,
          'unitPrice': 50,
          'lineTotal': 50,
        },
      ],
    });
    final pdf = latin1.decode(await buildInvoicePdf(inv));
    expect(pdf, contains('NotoSansTamil'));
  });
}
