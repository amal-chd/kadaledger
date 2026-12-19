import 'dart:async';
import 'dart:convert';

import 'package:flutter/foundation.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:kada_ledger/core/api_client.dart';
import 'package:kada_ledger/features/subscriptions/native_purchases.dart';

class _Store implements InAppPurchase {
  final updates = StreamController<List<PurchaseDetails>>.broadcast(sync: true);
  int launches = 0;
  int completions = 0;

  @override
  Stream<List<PurchaseDetails>> get purchaseStream => updates.stream;

  @override
  Future<bool> buyNonConsumable({required PurchaseParam purchaseParam}) async {
    launches++;
    return true;
  }

  @override
  Future<bool> isAvailable() async => true;

  @override
  Future<void> completePurchase(PurchaseDetails purchase) async =>
      completions++;

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

PurchaseDetails _purchase(
  String id,
  PurchaseStatus status, {
  String proof = '',
  bool finish = false,
}) => PurchaseDetails(
  productID: id,
  verificationData: PurchaseVerificationData(
    localVerificationData: '',
    serverVerificationData: proof,
    source: 'test',
  ),
  transactionDate: null,
  status: status,
)..pendingCompletePurchase = finish;

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  tearDown(() => debugDefaultTargetPlatformOverride = null);

  test('Play cancellation without a product ID unlocks checkout', () async {
    debugDefaultTargetPlatformOverride = TargetPlatform.android;
    final store = _Store();
    final purchases = NativePurchases(
      ApiClient(),
      () => 'vendor',
      () async {},
      store: store,
    );
    addTearDown(() async {
      purchases.dispose();
      await store.updates.close();
    });
    final product = ProductDetails(
      id: playProducts.keys.first,
      title: 'Monthly',
      description: '',
      price: '₹100',
      rawPrice: 100,
      currencyCode: 'INR',
    );
    await purchases.buy(product, 'account');
    store.updates.add([_purchase('', PurchaseStatus.canceled)]);
    expect(purchases.message, 'Purchase cancelled.');
    await purchases.buy(product, 'account');
    expect(store.launches, 2);
  });

  test(
    'foreground recovery retries an unfinished iOS purchase and finishes it after verification',
    () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.iOS;
      final store = _Store();
      var attempts = 0;
      var refreshed = 0;
      final api = ApiClient(
        client: MockClient((request) async {
          expect(jsonDecode(request.body), {
            'source': 'APP_STORE',
            'proof': 'signed',
          });
          attempts++;
          return attempts == 1
              ? http.Response('{"pending":true}', 202)
              : http.Response('{"active":true}', 200);
        }),
      );
      final purchases = NativePurchases(
        api,
        () => 'vendor',
        () async {
          refreshed++;
        },
        store: store,
        readPurchases: (_) async => [
          _purchase(
            appleProducts.keys.first,
            PurchaseStatus.purchased,
            proof: 'signed',
            finish: true,
          ),
        ],
      );
      addTearDown(() async {
        purchases.dispose();
        await store.updates.close();
      });

      await purchases.recover();
      expect(store.completions, 0);
      expect(refreshed, 0);
      await purchases.recover();
      expect(store.completions, 1);
      expect(refreshed, 1);
    },
  );

  test(
    'restore waits for backend confirmation and reloads access when a purchase has expired',
    () async {
      debugDefaultTargetPlatformOverride = TargetPlatform.android;
      final store = _Store();
      var refreshed = 0;
      final request = Completer<http.Response>();
      final api = ApiClient(client: MockClient((_) => request.future));
      final purchases = NativePurchases(
        api,
        () => 'vendor',
        () async {
          refreshed++;
        },
        store: store,
        readPurchases: (restore) async {
          expect(restore, true);
          return [
            _purchase(
              playProducts.keys.first,
              PurchaseStatus.restored,
              proof: 'token',
            ),
          ];
        },
      );
      addTearDown(() async {
        purchases.dispose();
        await store.updates.close();
      });
      final restore = purchases.restore();
      await Future<void>.delayed(Duration.zero);
      expect(refreshed, 0);
      request.complete(http.Response('{"active":false}', 200));
      await restore;
      expect(refreshed, 1);
      expect(
        purchases.message,
        'This store purchase does not currently provide Pro access.',
      );
    },
  );
}
