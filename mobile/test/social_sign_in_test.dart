import 'dart:convert';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:kada_ledger/app/app.dart';
import 'package:kada_ledger/app/providers.dart';
import 'package:kada_ledger/core/api_client.dart';
import 'package:kada_ledger/core/config.dart';
import 'package:kada_ledger/core/social_sign_in.dart';

class _Sheets extends SocialSignIn {
  /// What the next sheet returns; null is a closed sheet.
  SocialCredential? next = const SocialCredential(
    SocialProvider.google,
    'token',
  );

  @override
  List<SocialProvider> get offered => SocialProvider.values;

  @override
  Future<SocialCredential?> ask(SocialProvider provider) async => next;
}

void main() {
  test('Google needs its reversed client id in Info.plist', () {
    final id = AppConfig.googleIosClientId;
    if (id.isEmpty) return;
    expect(
      File('ios/Runner/Info.plist').readAsStringSync(),
      contains('<string>${id.split('.').reversed.join('.')}</string>'),
    );
  });

  late _Sheets sheets;
  late List<http.Request> sent;
  late bool known;

  Future<void> start(
    WidgetTester tester, {
    Map<String, String> stored = const {'kada.pref.returning': '1'},
    Map<String, bool> methods = const {'google': true},
    Size size = const Size(390, 844),
    double textScale = 1,
  }) async {
    sheets = _Sheets();
    sent = [];
    known = true;
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = size;
    addTearDown(tester.view.reset);
    tester.platformDispatcher.textScaleFactorTestValue = textScale;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    FlutterSecureStorage.setMockInitialValues({...stored});
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          socialSignInProvider.overrideWithValue(sheets),
          apiClientProvider.overrideWithValue(
            ApiClient(
              baseUrl: 'https://test.invalid',
              client: MockClient((r) async {
                sent.add(r);
                http.Response json(Object body, [int status = 200]) =>
                    http.Response(
                      jsonEncode(body),
                      status,
                      headers: {'content-type': 'application/json'},
                    );
                if (r.url.path == '/api/auth/social') {
                  final named = jsonDecode(r.body)['businessName'] != null;
                  if (!known && !named) return json({'error': 'None yet'}, 404);
                  return json({
                    'access_token': 't',
                    'role': 'VENDOR',
                    'created': !known,
                    'vendor': {'id': 'v1'},
                  });
                }
                if (r.url.path == '/api/auth/social/link') {
                  return r.method == 'DELETE'
                      ? json({'error': 'It has to stay.'}, 409)
                      : json({
                          'signInMethods': {'password': true, 'google': true},
                        });
                }
                if (r.url.path == '/api/vendor/profile') {
                  return json({
                    'id': 'v1',
                    'businessName': 'Asha Stores',
                    'phoneNumber': methods['password'] == true
                        ? '9876543210'
                        : null,
                    'currency': 'INR',
                    'signInMethods': methods,
                  });
                }
                return json({});
              }),
            ),
          ),
        ],
        child: const KadaLedgerApp(),
      ),
    );
    await tester.pumpAndSettle();
  }

  Iterable<http.Request> social() =>
      sent.where((r) => r.url.path == '/api/auth/social');

  testWidgets('a known Google account signs straight in', (t) async {
    await start(t);
    await t.tap(find.byKey(const Key('social.google')));
    await t.pump(const Duration(seconds: 1));
    await t.pump(const Duration(seconds: 1));
    expect(social(), hasLength(1));
    expect(find.text('Welcome back'), findsNothing);
  });

  testWidgets('a closed sheet changes nothing', (t) async {
    await start(t);
    sheets.next = null;
    await t.tap(find.byKey(const Key('social.apple')));
    await t.pumpAndSettle();
    expect(sent, isEmpty);
    expect(find.text('Welcome back'), findsOneWidget);
    expect(find.text('Signing in…'), findsNothing);
  });

  testWidgets('a new Google account only has to name the ledger', (t) async {
    await start(t);
    known = false;
    await t.tap(find.byKey(const Key('social.google')));
    await t.pumpAndSettle();
    expect(find.text('Name your ledger'), findsOneWidget);
    expect(find.textContaining('connect Google in Settings'), findsOneWidget);
    await t.enterText(find.byKey(const Key('register.name')), 'Asha Stores');
    await t.tap(find.text('Open my ledger'));
    await t.pumpAndSettle();
    expect(jsonDecode(social().last.body), {
      'provider': 'google',
      'idToken': 'token',
      'businessName': 'Asha Stores',
    });
    expect(find.text('Skip for now'), findsOneWidget); // setup, as a new shop
  });

  testWidgets('signup can finish with Apple instead of a password', (t) async {
    await start(t, stored: {});
    known = false;
    await t.tap(find.byKey(const Key('welcome.register')));
    await t.pumpAndSettle();
    await t.enterText(find.byKey(const Key('register.name')), 'Asha Stores');
    await t.tap(find.text('Continue'));
    await t.pumpAndSettle();
    await t.tap(find.byKey(const Key('social.apple')));
    await t.pumpAndSettle();
    expect(jsonDecode(social().single.body)['businessName'], 'Asha Stores');
    expect(find.text('Skip for now'), findsOneWidget);
  });

  testWidgets('settings connects an account and keeps the only way in', (
    t,
  ) async {
    await start(
      t,
      stored: {'kada.session.token': 't'},
      methods: {'password': true},
    );
    Future<void> openRow() async {
      await t.tap(find.byTooltip('Settings').first);
      await t.pumpAndSettle();
      await t.scrollUntilVisible(
        find.byKey(const Key('settings.google')),
        300,
        scrollable: find.byType(Scrollable).last,
      );
      await t.ensureVisible(find.byKey(const Key('settings.google')));
      await t.pumpAndSettle();
      await t.tap(find.byKey(const Key('settings.google')));
      await t.pumpAndSettle();
    }

    await openRow();
    expect(find.text('Google connected'), findsOneWidget);
    expect(find.text('Opens this ledger'), findsOneWidget);
    await t.tap(find.byKey(const Key('settings.google')));
    await t.pumpAndSettle();
    await t.tap(find.widgetWithText(TextButton, 'Disconnect').last);
    await t.pumpAndSettle(const Duration(milliseconds: 100));
    expect(sent.last.url.query, 'provider=google');
    expect(find.text('Opens this ledger'), findsOneWidget);
  });

  for (final scale in [1.0, 2.0]) {
    testWidgets('sign-in fits a small phone at ${scale}x text', (t) async {
      await start(t, size: const Size(320, 568), textScale: scale);
      expect(find.text('Continue with Google'), findsOneWidget);
      expect(t.takeException(), isNull);
    });
  }
}
