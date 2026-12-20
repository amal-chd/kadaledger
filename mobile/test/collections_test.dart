import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:kada_ledger/app/providers.dart';
import 'package:kada_ledger/core/api_client.dart';
import 'package:kada_ledger/data/ledger_repository.dart';
import 'package:kada_ledger/features/collections/collections_screen.dart';

void main() {
  testWidgets('edits a Pro follow-up and refreshes the saved note', (
    tester,
  ) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(420, 1000);
    addTearDown(tester.view.reset);
    Map<String, dynamic>? written;
    final mock = MockClient((request) async {
      expect(request.url.path, '/api/collections');
      if (request.method == 'PATCH') {
        written = jsonDecode(request.body) as Map<String, dynamic>;
        return http.Response('{}', 200);
      }
      return http.Response(
        jsonEncode({
          'currency': 'INR',
          'today': '2026-12-04',
          'isPro': true,
          'outstanding': {'amountMinor': '12025', 'count': 1},
          'overdue': {'amountMinor': '12025', 'count': 1},
          'followUpsDue': 1,
          'aging': [],
          'customers': [
            {
              'id': 'customer',
              'name': 'Asha',
              'balanceMinor': '12025',
              'dueDate': '2026-12-01',
              'daysOverdue': 3,
              'followUp': {
                'nextDate': '2026-12-04',
                'note': written?['note'] ?? 'Call after lunch',
                'revision': 'r1',
              },
            },
          ],
        }),
        200,
      );
    });
    final repository = LedgerRepository(
      ApiClient(client: mock, baseUrl: 'https://test.invalid'),
      'INR',
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [repositoryProvider.overrideWithValue(repository)],
        child: const MaterialApp(home: CollectionsScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Call after lunch'), findsOneWidget);
    await tester.tap(find.text('Edit follow-up'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextField, 'Private note'),
      'Call tomorrow',
    );
    await tester.tap(find.text('Save follow-up'));
    await tester.pumpAndSettle();
    expect(written, {
      'customerId': 'customer',
      'nextDate': '2026-12-04',
      'note': 'Call tomorrow',
      'revision': 'r1',
    });
    expect(find.text('Call tomorrow'), findsOneWidget);
    expect(find.text('Save follow-up'), findsNothing);
  });
}
