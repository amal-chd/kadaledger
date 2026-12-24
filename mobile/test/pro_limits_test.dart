import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:kada_ledger/core/api_client.dart';
import 'package:kada_ledger/core/widgets/upgrade_sheet.dart';

void main() {
  test('a Pro limit is recognised by its code, not its wording', () async {
    final api = ApiClient(
      baseUrl: 'https://test.invalid',
      client: MockClient(
        (_) async => http.Response(
          jsonEncode({
            'error': 'The Free plan includes 20 invoices a month.',
            'code': 'PRO_REQUIRED',
            'feature': 'invoices',
          }),
          403,
        ),
      ),
    );
    await expectLater(
      api.post('/api/invoices', {}),
      throwsA(
        isA<ApiException>()
            .having((e) => e.proRequired, 'proRequired', isTrue)
            .having((e) => e.message, 'message', contains('20 invoices')),
      ),
    );
  });

  test('other refusals are not mistaken for a Pro limit', () async {
    final api = ApiClient(
      baseUrl: 'https://test.invalid',
      client: MockClient(
        (_) async => http.Response(jsonEncode({'error': 'Not allowed'}), 403),
      ),
    );
    await expectLater(
      api.post('/api/invoices', {}),
      throwsA(isA<ApiException>().having((e) => e.proRequired, 'pro', isFalse)),
    );
  });

  testWidgets('the upgrade sheet explains the limit and opens the plans', (
    tester,
  ) async {
    final router = GoRouter(
      routes: [
        GoRoute(
          path: '/',
          builder: (context, _) => Scaffold(
            body: Builder(
              builder: (context) => TextButton(
                onPressed: () => showUpgradeSheet(
                  context,
                  'The Free plan includes 50 items.',
                ),
                child: const Text('Add item'),
              ),
            ),
          ),
        ),
        GoRoute(
          path: '/settings/subscription',
          builder: (_, _) => const Scaffold(body: Text('Plans screen')),
        ),
      ],
    );
    await tester.pumpWidget(MaterialApp.router(routerConfig: router));
    await tester.tap(find.text('Add item'));
    await tester.pumpAndSettle();
    expect(find.text('The Free plan includes 50 items.'), findsOneWidget);
    await tester.tap(find.byKey(const Key('upgrade.plans')));
    await tester.pumpAndSettle();
    expect(find.text('Plans screen'), findsOneWidget);
  });
}
