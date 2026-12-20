import 'dart:async';
import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:go_router/go_router.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:kada_ledger/app/app.dart';
import 'package:kada_ledger/app/providers.dart';
import 'package:kada_ledger/app/router.dart';
import 'package:kada_ledger/core/api_client.dart';
import 'package:kada_ledger/core/app_lock.dart';
import 'package:kada_ledger/core/session_store.dart';
import 'package:kada_ledger/data/billing_models.dart';
import 'package:kada_ledger/features/invoices/invoice_pdf.dart';

http.Response jsonResponse(Object body, [int status = 200]) =>
    http.Response.bytes(utf8.encode(jsonEncode(body)), status);

void main() {
  test('a 200-line cancelled invoice generates multiple PDF pages', () async {
    final invoice = Invoice.fromJson({
      'id': 'invoice',
      'invoiceNumber': 'INV/26-27/0001',
      'issueDate': '2026-12-08',
      'dueDate': '2026-12-15',
      'currency': 'INR',
      'documentType': 'TAX_INVOICE',
      'taxMode': 'GST',
      'status': 'CANCELLED',
      'cancelReason': 'Test correction',
      'seller': {'name': 'Kirana Store'},
      'buyer': {'name': 'Asha Nair'},
      'lines': List.generate(
        200,
        (i) => {
          'description': 'Stock item ${i + 1} for the test invoice',
          'quantity': 1,
          'unitPrice': 125,
          'lineTotal': 125,
        },
      ),
    });
    final pdf = latin1.decode(await buildInvoicePdf(invoice));
    expect(pdf, startsWith('%PDF-'));
    expect(RegExp(r'/Type\s*/Page\b').allMatches(pdf).length, greaterThan(1));
  });

  testWidgets('signup recovers from a failed profile load and saves onboarding', (
    tester,
  ) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(360, 800);
    addTearDown(tester.view.reset);
    FlutterSecureStorage.setMockInitialValues({});
    var registrations = 0;
    var failProfile = true;
    String? upi;
    final submittedUpi = <String>[];
    final store = SessionStore();
    final mock = MockClient((req) async {
      switch ((req.method, req.url.path)) {
        case ('POST', '/api/auth/register'):
          registrations++;
          expect(jsonDecode(req.body), {
            'businessName': 'ആശ Store',
            'phoneNumber': '9876543210',
            'password': 'Merchant!2026',
          });
          return jsonResponse({
            'access_token': 'signup-token',
            'vendor': {'id': 'shop'},
          }, 201);
        case ('GET', '/api/vendor/profile'):
          expect(req.headers['Authorization'], 'Bearer signup-token');
          if (failProfile) return jsonResponse({}, 503);
          return jsonResponse({
            'id': 'shop',
            'businessName': 'ആശ Store',
            'upiId': upi,
          });
        case ('PATCH', '/api/vendor/profile'):
          final value = (jsonDecode(req.body) as Map)['upiId'] as String;
          submittedUpi.add(value);
          if (!value.contains('@')) {
            return jsonResponse({
              'error': 'Enter a UPI ID like yourname@bank',
            }, 400);
          }
          upi = value;
          return jsonResponse({});
        case ('GET', '/api/vendor/dashboard'):
          return jsonResponse({});
        default:
          return jsonResponse({}, 404);
      }
    });
    final container = ProviderContainer(
      overrides: [
        sessionStoreProvider.overrideWithValue(store),
        apiClientProvider.overrideWithValue(
          ApiClient(client: mock, baseUrl: 'https://test.invalid'),
        ),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const KadaLedgerApp(),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('Know who owes you'), findsOneWidget);
    await tester.tap(find.byKey(const Key('welcome.register')));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Business name'),
      'ആശ Store',
    );
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Phone number'),
      '९८७६५४३२१०',
    );
    await tester.enterText(
      find.widgetWithText(TextFormField, 'Password'),
      'Merchant!2026',
    );
    await tester.ensureVisible(find.text('Create account'));
    await tester.tap(find.text('Create account'));
    await tester.pumpAndSettle();
    expect(
      find.text('Try again'),
      findsOneWidget,
      reason:
          'Auth after signup: ${container.read(authProvider)} on ${container.read(routerProvider).routeInformationProvider.value.uri} ($registrations registrations)',
    );
    expect(await store.readToken(), 'signup-token');

    failProfile = false;
    await tester.tap(find.text('Try again'));
    await tester.pumpAndSettle();
    expect(registrations, 1);
    expect(find.textContaining('reminder from ആശ Store'), findsOneWidget);
    expect(
      container.read(appLockProvider).ready,
      isTrue,
      reason: 'App lock must release its startup cover',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'UPI ID (optional)'),
      'invalid',
    );
    await tester.pump();
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(
      find.text('Enter a UPI ID like yourname@bank'),
      findsOneWidget,
      reason:
          'Submitted $submittedUpi; ${tester.widgetList<Text>(find.byType(Text)).map((t) => t.data).toList()}',
    );
    await tester.enterText(
      find.widgetWithText(TextField, 'UPI ID (optional)'),
      'asha@bank',
    );
    await tester.pump();
    await tester.tap(find.text('Continue'));
    await tester.pumpAndSettle();
    expect(upi, 'asha@bank');
    expect(find.text('ആശ Store'), findsOneWidget);
    expect(await store.needsOnboarding('shop'), isTrue);
    await tester.tap(find.text('Open my ledger'));
    await tester.pumpAndSettle();
    expect(await store.needsOnboarding('shop'), isFalse);
    expect(find.text('Billing'), findsOneWidget);
  });

  testWidgets('returning account opens each main section on a compact screen', (
    tester,
  ) async {
    tester.view
      ..devicePixelRatio = 1
      ..physicalSize = const Size(320, 700);
    final previousErrorHandler = FlutterError.onError;
    FlutterError.onError = (details) {
      debugPrint(details.toString());
      previousErrorHandler?.call(details);
    };
    addTearDown(() => FlutterError.onError = previousErrorHandler);
    addTearDown(tester.view.reset);
    FlutterSecureStorage.setMockInitialValues({});
    final mock = MockClient((req) async {
      switch (req.url.path) {
        case '/api/auth/login':
          return jsonResponse({'access_token': 'login-token'});
        case '/api/vendor/profile':
          return jsonResponse({
            'id': 'existing',
            'businessName': 'Returning Store',
          });
        case '/api/customers' ||
            '/api/suppliers' ||
            '/api/transactions' ||
            '/api/invoices' ||
            '/api/items' ||
            '/api/plans':
          return jsonResponse([]);
        default:
          return jsonResponse({});
      }
    });
    final container = ProviderContainer(
      overrides: [
        apiClientProvider.overrideWithValue(
          ApiClient(client: mock, baseUrl: 'https://test.invalid'),
        ),
      ],
    );
    addTearDown(container.dispose);
    await tester.pumpWidget(
      UncontrolledProviderScope(
        container: container,
        child: const KadaLedgerApp(),
      ),
    );
    await tester.pumpAndSettle();
    await tester.tap(find.byKey(const Key('welcome.login')));
    await tester.pumpAndSettle();
    await tester.enterText(find.byKey(const Key('login.phone')), '9876543210');
    await tester.enterText(
      find.byKey(const Key('login.password')),
      'Merchant!2026',
    );
    await tester.tap(find.byKey(const Key('login.submit')));
    await tester.pumpAndSettle();
    expect(find.text('Open my ledger'), findsNothing);

    for (final (path, label) in [
      ('/customers', 'Khata'),
      ('/billing', 'Billing'),
      ('/entries', 'Entries'),
      ('/reports', 'Reports'),
      ('/collections', 'Collections'),
      ('/settings', 'Settings'),
      ('/settings/gst', 'GST details'),
      ('/settings/subscription', 'Plan and billing'),
    ]) {
      final router = container.read(routerProvider);
      router.go(path);
      await tester.pumpAndSettle();
      expect(
        GoRouterState.of(tester.element(find.byType(Scaffold).last)).uri.path,
        path,
      );
      expect(find.text(label), findsWidgets);
      final error = tester.takeException();
      expect(
        error,
        isNull,
        reason:
            'Rendering $path at 320 dp: ${error is FlutterError ? error.toStringDeep() : error}',
      );
    }
  });

  test(
    'late unauthorized response belongs only to the token that sent it',
    () async {
      final response = Completer<http.Response>();
      var expirations = 0;
      final api = ApiClient(
        client: MockClient((_) => response.future),
        baseUrl: 'https://test.invalid',
        onUnauthorized: () => expirations++,
      )..token = 'old-token';
      final request = api.get('/api/vendor/profile');
      api.token = 'new-token';
      response.complete(jsonResponse({'error': 'Unauthorized'}, 401));
      await expectLater(request, throwsA(isA<ApiException>()));
      expect(expirations, 0);

      await expectLater(
        api.get('/api/vendor/profile'),
        throwsA(isA<ApiException>()),
      );
      expect(expirations, 1);
    },
  );
}
