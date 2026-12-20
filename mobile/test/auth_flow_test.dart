import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:kada_ledger/app/app.dart';
import 'package:kada_ledger/app/providers.dart';
import 'package:kada_ledger/core/api_client.dart';
import 'package:kada_ledger/features/auth/auth_rules.dart';

void main() {
  test('new passwords follow the server rules', () {
    expect(newPasswordProblem('short', ''), 'Use at least 8 characters');
    expect(newPasswordProblem('Merchant!2026', '9876543210'), isNull);
    for (final pw in ['9876543210', '919876543210', '76543210']) {
      expect(
        newPasswordProblem(pw, '+91 98765 43210'),
        contains('phone number'),
        reason: pw,
      );
    }
    for (final pw in ['Password', '12345678', 'aaaaaaaa']) {
      expect(newPasswordProblem(pw, '9876543210'), contains('easy'));
    }
  });

  Future<void> start(
    WidgetTester tester, {
    required Map<String, String> stored,
    MockClientHandler? server,
    Size size = const Size(390, 844),
    double textScale = 1,
  }) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = size;
    addTearDown(tester.view.reset);
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    FlutterSecureStorage.setMockInitialValues(stored);
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          apiClientProvider.overrideWithValue(
            ApiClient(
              client: MockClient(
                server ?? (_) async => http.Response('{}', 404),
              ),
              baseUrl: 'https://test.invalid',
            ),
          ),
        ],
        child: const KadaLedgerApp(),
      ),
    );
    await tester.pumpAndSettle();
  }

  testWidgets('a phone that signed in before opens on sign-in', (t) async {
    await start(t, stored: {'kada.pref.returning': '1'});
    expect(find.text('Welcome back'), findsOneWidget);
    await t.tap(find.text('Forgot password?'));
    await t.pumpAndSettle();
    expect(find.text('Email support'), findsOneWidget);
  });

  testWidgets('a registered number is carried over to sign-in', (t) async {
    await start(
      t,
      stored: {},
      server: (_) async => http.Response(
        jsonEncode({'error': 'This phone number is already registered.'}),
        409,
      ),
    );
    await t.tap(find.byKey(const Key('welcome.register')));
    await t.pumpAndSettle();
    await t.tap(find.text('Continue'));
    await t.pumpAndSettle();
    expect(find.text('Enter your business name'), findsOneWidget);
    await t.enterText(find.byType(TextFormField), 'Asha Stores');
    await t.tap(find.text('Continue'));
    await t.pumpAndSettle();
    await t.enterText(find.byType(TextFormField).first, '9876543210');
    await t.enterText(find.byType(TextFormField).last, 'Merchant!2026');
    await t.tap(find.text('Create account'));
    await t.pumpAndSettle();
    await t.ensureVisible(find.text('Sign in with this number'));
    await t.tap(find.text('Sign in with this number'));
    await t.pumpAndSettle();
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('9876543210'), findsOneWidget);
  });

  for (final scale in [1.0, 2.0]) {
    testWidgets('a small phone fits the whole flow at ${scale}x text', (
      t,
    ) async {
      await start(t, stored: {}, size: const Size(320, 568), textScale: scale);
      for (var i = 2; i <= 3; i++) {
        await t.tap(find.bySemanticsLabel('Page $i of 3'));
        await t.pumpAndSettle();
      }
      await t.tap(find.byKey(const Key('welcome.login')));
      await t.pumpAndSettle();
      await t.ensureVisible(find.text('New to Kada Ledger? Create an account'));
      await t.tap(find.text('New to Kada Ledger? Create an account'));
      await t.pumpAndSettle();
      await t.enterText(find.byType(TextFormField), 'Asha Stores');
      await t.tap(find.text('Continue'));
      await t.pumpAndSettle();
      expect(find.text('Keep it safe'), findsOneWidget);
      await t.binding.handlePopRoute();
      await t.pumpAndSettle();
      expect(find.text('Asha Stores'), findsOneWidget);
    });
  }
}
