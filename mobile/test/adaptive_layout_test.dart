import 'dart:convert';
import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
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
import 'package:kada_ledger/features/home/app_frame.dart';

/// Responses recorded from the local demo shop.
final _shop =
    jsonDecode(File('test/fixtures/shop.json').readAsStringSync()) as Map;

/// `SHOTS=<folder> flutter test test/adaptive_layout_test.dart` also saves a
/// picture of every screen at every size.
final _shots = Platform.environment['SHOTS'];

const _sizes = <String, Size>{
  'small phone': Size(320, 640),
  'phone': Size(390, 844),
  'phone on its side': Size(844, 390),
  'foldable, open': Size(673, 841),
  'tablet upright': Size(820, 1180),
  'tablet': Size(1180, 820),
  'large tablet': Size(1366, 1024),
};

const _pages = [
  '/home',
  '/customers',
  '/billing',
  '/entries',
  '/reports',
  '/collections',
  '/expenses',
  '/settings',
  '/settings/gst',
  '/invoices/new',
  '/customers/cust_ravi',
  '/suppliers/sup_dairy',
  '/items/item_rice',
];

final _boundary = GlobalKey();

Future<GoRouter> _open(
  WidgetTester tester,
  Size size, {
  bool signedIn = true,
  double text = 1,
  Brightness brightness = Brightness.light,
}) async {
  tester.view
    ..devicePixelRatio = 1
    ..physicalSize = size;
  tester.platformDispatcher
    ..textScaleFactorTestValue = text
    ..platformBrightnessTestValue = brightness;
  addTearDown(tester.view.reset);
  addTearDown(tester.platformDispatcher.clearAllTestValues);
  FlutterSecureStorage.setMockInitialValues({
    if (signedIn) 'kada.session.token': 'token',
  });
  final client = MockClient((req) async {
    final key = '${req.method} ${req.url.path}';
    final body = req.url.path == '/api/transactions/report'
        ? {'transactions': _shop['GET /api/transactions']}
        : _shop[key];
    return http.Response.bytes(
      utf8.encode(jsonEncode(body ?? {'error': 'Not found'})),
      body == null ? 404 : 200,
    );
  });
  final container = ProviderContainer(
    overrides: [
      apiClientProvider.overrideWithValue(
        ApiClient(client: client, baseUrl: 'https://test.invalid'),
      ),
    ],
  );
  addTearDown(container.dispose);
  await tester.pumpWidget(
    UncontrolledProviderScope(
      container: container,
      child: RepaintBoundary(key: _boundary, child: const KadaLedgerApp()),
    ),
  );
  await tester.pumpAndSettle();
  return container.read(routerProvider);
}

Future<void> _shoot(WidgetTester tester, String name) async {
  if (_shots == null) return;
  await tester.runAsync(() async {
    final box =
        _boundary.currentContext!.findRenderObject()! as RenderRepaintBoundary;
    final image = await box.toImage();
    final png = await image.toByteData(format: ui.ImageByteFormat.png);
    await File(
      '$_shots/${name.replaceAll(RegExp(r'[^a-z0-9.]+'), '_')}.png',
    ).writeAsBytes(png!.buffer.asUint8List());
  });
}

void main() {
  // Real letter shapes: the default test font is far wider than any phone's.
  setUpAll(() async {
    final root = Platform.environment['FLUTTER_ROOT'];
    final icons = File(
      '$root/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf',
    );
    Future<ByteData> read(File f) async =>
        ByteData.sublistView(await f.readAsBytes());
    await (FontLoader('MaterialIcons')..addFont(read(icons))).load();
    final text = FontLoader('Roboto');
    for (final w in ['Regular', 'Medium', 'Bold', 'Black']) {
      text.addFont(read(File('${icons.parent.path}/Roboto-$w.ttf')));
    }
    await text.load();
  });

  for (final MapEntry(key: name, value: size) in _sizes.entries) {
    testWidgets('every screen fits a $name', (tester) async {
      final router = await _open(tester, size);
      for (final page in _pages) {
        router.go('/home');
        await tester.pumpAndSettle();
        if (page != '/home') {
          page.lastIndexOf('/') == 0 &&
                  AppSection.tabs.any((s) => s.path == page)
              ? router.go(page)
              : router.push(page);
          await tester.pumpAndSettle();
        }
        expect(tester.takeException(), isNull, reason: page);
        expect(
          find.byKey(const Key('side.new')),
          size.width >= 600 ? findsOneWidget : findsNothing,
          reason: page,
        );
        await _shoot(tester, '$name$page');
      }
    });

    testWidgets('large text fits a $name', (tester) async {
      final router = await _open(
        tester,
        size,
        text: 2,
        brightness: Brightness.dark,
      );
      for (final page in _pages) {
        router.go('/home');
        await tester.pumpAndSettle();
        if (page != '/home') {
          router.push(page);
          await tester.pumpAndSettle();
        }
        expect(tester.takeException(), isNull, reason: page);
        await _shoot(tester, 'big text $name$page');
      }
    });

    testWidgets('signing in fits a $name', (tester) async {
      final router = await _open(tester, size, signedIn: false);
      for (final page in ['/welcome', '/welcome/login', '/welcome/register']) {
        router.go(page);
        await tester.pumpAndSettle();
        expect(tester.takeException(), isNull, reason: page);
        await _shoot(tester, '$name$page');
      }
    });
  }

  testWidgets('a phone opens a customer as a page', (tester) async {
    final router = await _open(tester, _sizes['phone']!);
    router.go('/customers');
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('detail.credit')), findsNothing);
    await tester.tap(find.text('Ravi Kumar'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('detail.credit')), findsOneWidget);
    expect(find.byType(BackButton), findsOneWidget);
  });

  testWidgets('a tablet opens a customer beside the list', (tester) async {
    final router = await _open(tester, _sizes['tablet']!);
    router.go('/customers');
    await tester.pumpAndSettle();
    // The first customer is already open, and picking another swaps it.
    expect(find.byKey(const Key('detail.credit')), findsOneWidget);
    await tester.tap(find.text('Asha Nair').first);
    await tester.pumpAndSettle();
    expect(find.text('Asha Nair'), findsNWidgets(2));
    expect(find.byKey(const Key('customers.search')), findsOneWidget);
    expect(find.byType(BackButton), findsNothing);
    // Suppliers keep their own choice.
    await tester.tap(find.byKey(const Key('tab.suppliers')));
    await tester.pumpAndSettle();
    expect(find.text('Malabar Wholesale Traders'), findsNWidgets(2));
  });

  testWidgets('folding keeps the open customer on screen', (tester) async {
    final router = await _open(tester, _sizes['tablet']!);
    router.go('/customers');
    await tester.pumpAndSettle();
    await tester.tap(find.text('Asha Nair').first);
    await tester.pumpAndSettle();
    tester.view.physicalSize = _sizes['phone']!;
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.text('Asha Nair'), findsWidgets);
    expect(find.byType(BackButton), findsOneWidget);
  });

  testWidgets('unfolding keeps what was typed', (tester) async {
    final router = await _open(tester, _sizes['phone']!, signedIn: false);
    router.go('/welcome/register');
    await tester.pumpAndSettle();
    await tester.enterText(find.byType(TextFormField), 'Asha Stores');
    tester.view.physicalSize = _sizes['tablet']!;
    await tester.pumpAndSettle();
    expect(find.text('Asha Stores'), findsWidgets);
    expect(tester.takeException(), isNull);
  });

  testWidgets('list and record part at the hinge', (tester) async {
    tester.view.displayFeatures = const [
      ui.DisplayFeature(
        bounds: Rect.fromLTRB(400, 0, 424, 700),
        type: ui.DisplayFeatureType.hinge,
        state: ui.DisplayFeatureState.postureFlat,
      ),
    ];
    final router = await _open(tester, const Size(824, 700));
    router.go('/customers');
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    final search = tester.getRect(find.byKey(const Key('customers.search')));
    final credit = tester.getRect(find.byKey(const Key('detail.credit')));
    expect(search.right, lessThanOrEqualTo(400));
    expect(credit.left, greaterThanOrEqualTo(424));
  });

  testWidgets('the side bar moves between sections', (tester) async {
    final router = await _open(tester, _sizes['tablet']!);
    String at() => router.state.matchedLocation;
    await tester.tap(find.byKey(const Key('side.expenses')));
    await tester.pumpAndSettle();
    expect(at(), '/expenses');
    await tester.tap(find.byKey(const Key('side.settings')));
    await tester.pumpAndSettle();
    expect(at(), '/settings');
    await tester.tap(find.byKey(const Key('side.reports')));
    await tester.pumpAndSettle();
    expect(at(), '/reports');
    await tester.tap(find.byKey(const Key('side.new')));
    await tester.pumpAndSettle();
    await tester.tap(find.widgetWithText(MenuItemButton, 'Credit given'));
    await tester.pumpAndSettle();
    expect(tester.takeException(), isNull);
    expect(find.byType(Dialog), findsOneWidget);
  });
}
