import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:in_app_purchase_android/in_app_purchase_android.dart';
import 'package:in_app_purchase_storekit/in_app_purchase_storekit.dart';
import 'package:in_app_purchase_storekit/store_kit_2_wrappers.dart';

import '../../app/providers.dart';
import '../../core/api_client.dart';

const playProducts = {
  'kada_ledger_pro_monthly': 'monthly',
  'kada_ledger_pro_yearly': 'yearly',
  'kada_ledger_pro_lifetime': 'lifetime',
};
const appleProducts = {
  'com.thekadaledger.pro.monthly': 'monthly',
  'com.thekadaledger.pro.yearly': 'yearly',
};

final nativePurchasesProvider = Provider<NativePurchases>((ref) {
  final purchases = NativePurchases(
    ref.read(apiClientProvider),
    () => ref.read(authProvider).value?.id,
    () async {
      await ref.read(authProvider.notifier).refreshProfile();
    },
  );
  ref.listen(authProvider.select((state) => state.value?.id), (_, account) {
    if (account != null) unawaited(purchases.recover());
  });
  ref.onDispose(purchases.dispose);
  return purchases;
});

class NativePurchases extends ChangeNotifier {
  NativePurchases(
    this._api,
    this._signedInAccount,
    this._refreshProfile, {
    InAppPurchase? store,
    Future<List<PurchaseDetails>> Function(bool restore)? readPurchases,
  }) : _injectedStore = store,
       _injectedReadPurchases = readPurchases {
    if (source == null) return;
    _subscription = _store.purchaseStream.listen(
      _receive,
      onError: (_) {
        _checkoutOpen = false;
        _notice('The store could not update purchases. Try Restore purchases.');
      },
    );
    _lifecycle = AppLifecycleListener(onResume: () => unawaited(recover()));
  }

  final ApiClient _api;
  final String? Function() _signedInAccount;
  final Future<void> Function() _refreshProfile;
  final InAppPurchase? _injectedStore;
  final Future<List<PurchaseDetails>> Function(bool restore)?
  _injectedReadPurchases;
  InAppPurchase get _store => _injectedStore ?? InAppPurchase.instance;
  final _unconfirmed = <String, PurchaseDetails>{};
  final _wrongAccount = <String, String>{};
  StreamSubscription<List<PurchaseDetails>>? _subscription;
  AppLifecycleListener? _lifecycle;
  Future<void>? _retrying;
  bool _retryRequested = false;
  bool _recovering = false;
  bool _checkoutOpen = false;
  bool _disposed = false;
  String? message;

  String? get source => kIsWeb
      ? null
      : switch (defaultTargetPlatform) {
          TargetPlatform.android => 'PLAY_STORE',
          TargetPlatform.iOS => 'APP_STORE',
          _ => null,
        };

  Map<String, String> get products =>
      source == 'PLAY_STORE' ? playProducts : appleProducts;

  void _notice(String value) {
    if (_disposed) return;
    message = value;
    notifyListeners();
  }

  Future<String?> accountToken() async {
    if (source == null) return null;
    final config = await _api.get('/api/payments/store-sync?source=$source');
    return config is Map && config['available'] == true
        ? config['accountToken'] as String?
        : null;
  }

  Future<List<ProductDetails>> availableProducts() async {
    if (source == null || !await _store.isAvailable()) {
      return [];
    }
    final response = await _store.queryProductDetails(products.keys.toSet());
    if (response.error != null && response.productDetails.isEmpty) {
      throw ApiException('Prices could not be loaded from the store.');
    }
    final available = response.productDetails.where((product) {
      if (!products.containsKey(product.id)) return false;
      if (product is! GooglePlayProductDetails) return source == 'APP_STORE';
      if (products[product.id] == 'lifetime') {
        return product.productDetails.oneTimePurchaseOfferDetails != null;
      }
      final index = product.subscriptionIndex;
      final offers = product.productDetails.subscriptionOfferDetails;
      if (index == null || offers == null || index >= offers.length) {
        return false;
      }
      final offer = offers[index];
      return offer.basePlanId == products[product.id] && offer.offerId == null;
    }).toList();
    return available
      ..sort((a, b) => products[a.id]!.compareTo(products[b.id]!));
  }

  Future<void> buy(ProductDetails product, String accountToken) async {
    final account = _signedInAccount();
    if (account == null || source == null) return;
    if (_checkoutOpen ||
        _unconfirmed.keys.any((proof) => _wrongAccount[proof] != account)) {
      _notice(
        'A purchase is pending. Use Restore purchases to check its status.',
      );
      return;
    }
    _checkoutOpen = true;
    final param = source == 'PLAY_STORE'
        ? GooglePlayPurchaseParam(
            productDetails: product,
            applicationUserName: accountToken,
          )
        : Sk2PurchaseParam(
            productDetails: product,
            applicationUserName: accountToken,
          );
    try {
      final launched = await _store.buyNonConsumable(purchaseParam: param);
      // Android returns when Play opens, before an update is delivered.
      if (source == 'APP_STORE' || !launched) _checkoutOpen = false;
      if (!launched) {
        _notice(
          'The store could not open checkout. If you already paid, use Restore purchases.',
        );
      }
    } catch (_) {
      _checkoutOpen = false;
      rethrow;
    }
  }

  Future<void> restore() async {
    final account = _signedInAccount();
    if (account == null) return;
    if (source == null || !await _store.isAvailable()) {
      _notice('The store is currently unavailable.');
      return;
    }
    _checkoutOpen = false;
    _notice('Checking the store for purchases…');
    final purchases = await _readPurchases(restore: true);
    if (_disposed || account != _signedInAccount()) return;
    _receive(purchases, explicitRestore: true, sync: false);
    await retry();
  }

  Future<void> recover() async {
    final account = _signedInAccount();
    if (_disposed || account == null || source == null || _recovering) return;
    _recovering = true;
    try {
      final purchases = await _readPurchases(restore: false);
      if (!_disposed && account == _signedInAccount()) {
        _receive(purchases, sync: false);
      }
    } catch (_) {
      // A store connection is optional until a user buys or restores.
    } finally {
      _recovering = false;
    }
    await retry();
  }

  Future<List<PurchaseDetails>> _readPurchases({required bool restore}) async {
    final read = _injectedReadPurchases;
    if (read != null) return read(restore);
    if (source == 'PLAY_STORE') {
      final response = await _store
          .getPlatformAddition<InAppPurchaseAndroidPlatformAddition>()
          .queryPastPurchases();
      if (response.error != null && response.pastPurchases.isEmpty) {
        throw ApiException('Google Play could not check purchases. Try again.');
      }
      return response.pastPurchases
          .where(
            (purchase) =>
                restore ||
                purchase.pendingCompletePurchase ||
                purchase.status == PurchaseStatus.pending,
          )
          .toList();
    }
    if (restore) {
      await _store
          .getPlatformAddition<InAppPurchaseStoreKitPlatformAddition>()
          .sync();
    }
    final unfinished = await SK2Transaction.unfinishedTransactions();
    final current = restore
        ? await SK2Transaction.currentEntitlements()
        : <SK2Transaction>[];
    final pending = unfinished.map((item) => item.id).toSet();
    final purchases = {
      for (final item in [...current, ...unfinished]) item.id: item,
    };
    return purchases.values
        .map(
          (purchase) => SK2PurchaseDetails(
            purchaseID: purchase.id,
            productID: purchase.productId,
            verificationData: PurchaseVerificationData(
              localVerificationData: '',
              serverVerificationData: purchase.receiptData ?? '',
              source: 'app_store',
            ),
            transactionDate: purchase.purchaseDate,
            status: pending.contains(purchase.id)
                ? PurchaseStatus.purchased
                : PurchaseStatus.restored,
            appAccountToken: purchase.appAccountToken,
            sk2Transaction: purchase,
          ),
        )
        .toList();
  }

  void _receive(
    List<PurchaseDetails> updates, {
    bool explicitRestore = false,
    bool sync = true,
  }) {
    var found = false;
    for (final purchase in updates) {
      final knownProduct = products.containsKey(purchase.productID);
      final checkoutResult =
          _checkoutOpen &&
          purchase.productID.isEmpty &&
          (purchase.status == PurchaseStatus.canceled ||
              purchase.status == PurchaseStatus.error);
      if (!knownProduct && !checkoutResult) continue;
      found = true;
      _checkoutOpen = false;
      final proof = purchase.verificationData.serverVerificationData;
      if (explicitRestore) _wrongAccount.remove(proof);
      switch (purchase.status) {
        case PurchaseStatus.pending:
          if (source == 'PLAY_STORE' && proof.isNotEmpty) {
            _unconfirmed[proof] = purchase;
          }
          _notice(
            'Payment is pending. Access updates after the store confirms it.',
          );
        case PurchaseStatus.canceled:
          _notice('Purchase cancelled.');
        case PurchaseStatus.error:
          _notice(
            'The store could not complete this purchase. Try again or contact support.',
          );
        case PurchaseStatus.purchased:
        case PurchaseStatus.restored:
          if (proof.isNotEmpty) _unconfirmed[proof] = purchase;
      }
    }
    if (explicitRestore && !found && _unconfirmed.isEmpty) {
      _notice('No Kada Ledger purchases were found for this store account.');
    }
    if (found && sync) unawaited(retry());
  }

  Future<void> retry() {
    if (_disposed || source == null || _signedInAccount() == null) {
      return Future.value();
    }
    _retryRequested = true;
    return _retrying ??= _drain().whenComplete(() {
      _retrying = null;
      if (_retryRequested && !_disposed) unawaited(retry());
    });
  }

  Future<void> _drain() async {
    while (_retryRequested && !_disposed) {
      _retryRequested = false;
      final account = _signedInAccount();
      if (account == null) return;
      final queue = Map.of(_unconfirmed);
      var confirmed = false;
      var updated = false;
      for (final entry in queue.entries) {
        if (_wrongAccount[entry.key] == account) continue;
        if (_disposed || _signedInAccount() != account) break;
        try {
          final response = await _api.post('/api/payments/store-sync', {
            'source': source,
            'proof': entry.key,
            if (source == 'PLAY_STORE') 'productId': entry.value.productID,
          });
          if (_disposed || _signedInAccount() != account) break;
          if (response is! Map ||
              response['active'] is! bool ||
              response['pending'] == true) {
            _notice(
              'Payment is pending. Access updates after the store confirms it.',
            );
            continue;
          }
          if (source == 'APP_STORE' &&
              entry.value.pendingCompletePurchase &&
              response['active'] == true) {
            await _store.completePurchase(entry.value);
          }
          if (identical(_unconfirmed[entry.key], entry.value)) {
            _unconfirmed.remove(entry.key);
          }
          _wrongAccount.remove(entry.key);
          updated = true;
          confirmed |= response['active'] == true;
          if (!confirmed) {
            _notice(
              'This store purchase does not currently provide Pro access.',
            );
          }
        } on ApiException catch (error) {
          if (error.status == 403) {
            _wrongAccount[entry.key] = account;
            _notice(
              'This purchase could not be restored to this Kada Ledger account.',
            );
          } else if (error.status == 422) {
            _unconfirmed.remove(entry.key);
            _wrongAccount.remove(entry.key);
            _notice('The store could not verify this purchase.');
          } else {
            _notice(
              'Confirmation is pending. Use Restore purchases before trying to buy again.',
            );
          }
        } catch (_) {
          _notice(
            'Confirmation is pending. Use Restore purchases before trying to buy again.',
          );
        }
      }
      if (updated && !_disposed && _signedInAccount() == account) {
        try {
          await _refreshProfile();
          if (confirmed && _signedInAccount() == account) {
            _notice('Store purchase confirmed. Pro is active.');
          }
        } catch (_) {
          if (confirmed && _signedInAccount() == account) {
            _notice(
              'Store purchase confirmed. Refresh to see your updated plan.',
            );
          }
        }
      }
    }
  }

  @override
  void dispose() {
    _disposed = true;
    unawaited(_subscription?.cancel());
    _lifecycle?.dispose();
    super.dispose();
  }
}
