import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../core/api_client.dart';
import '../core/session_store.dart';
import '../core/social_sign_in.dart';
import '../data/ledger_repository.dart';
import '../data/billing_models.dart';
import '../data/collection_models.dart';
import '../data/expense_models.dart';
import '../data/models.dart';
import 'reminders.dart';

final sessionStoreProvider = Provider<SessionStore>((ref) => SessionStore());
final apiClientProvider = Provider<ApiClient>((ref) => ApiClient());

final socialSignInProvider = Provider<SocialSignIn>((ref) => SocialSignIn());

/// Signed-in state. `null` = signed out. Loading = restoring a saved session.
class AuthController extends AsyncNotifier<Profile?> {
  /// Someone has signed in on this phone before.
  bool returning = false;

  @override
  Future<Profile?> build() async {
    final api = ref.read(apiClientProvider);
    api.onUnauthorized = () => _expire();
    final store = ref.read(sessionStoreProvider);
    final token = await store.readToken();
    returning = token != null || await store.hasSignedInBefore();
    api.token = token;
    if (token == null) return null;
    try {
      return await _fetchProfile();
    } on ApiException catch (e) {
      if (e.isUnauthorized || e.status == 404) {
        await _clear();
        return null;
      }
      rethrow; // offline etc.: shown as an error with Retry, token kept
    }
  }

  Future<Profile> _fetchProfile() async {
    final j = await ref.read(apiClientProvider).get('/api/vendor/profile');
    final profile = Profile.fromJson((j as Map).cast<String, dynamic>());
    final pending = await ref
        .read(sessionStoreProvider)
        .needsOnboarding(profile.id);
    return profile.copyWith(onboardingPending: pending);
  }

  Future<void> signIn(String phone, String password) async {
    final j = await ref.read(apiClientProvider).post('/api/auth/login', {
      'phoneNumber': phone,
      'password': password,
    });
    await _adopt(j);
  }

  Future<void> register(
    String businessName,
    String phone,
    String password,
  ) async {
    final j = await ref.read(apiClientProvider).post('/api/auth/register', {
      'businessName': businessName,
      'phoneNumber': phone,
      'password': password,
    });
    await _adopt(j, registered: true);
  }

  /// Signs in with Google or Apple. False means no ledger uses that account
  /// yet: call again with the name of the business to open one.
  Future<bool> signInWith(SocialCredential c, {String? businessName}) async {
    final dynamic j;
    try {
      j = await ref.read(apiClientProvider).post('/api/auth/social', {
        ...c.toJson(),
        'businessName': ?businessName,
      });
    } on ApiException catch (e) {
      if (e.status == 404 && businessName == null) return false;
      rethrow;
    }
    await _adopt(j, registered: j is Map && j['created'] == true);
    return true;
  }

  Future<void> connect(SocialCredential c) async => _setMethods(
    await ref.read(apiClientProvider).post('/api/auth/social/link', c.toJson()),
  );

  Future<void> disconnect(SocialProvider p) async => _setMethods(
    await ref
        .read(apiClientProvider)
        .delete('/api/auth/social/link?provider=${p.name}'),
  );

  void _setMethods(dynamic j) {
    final profile = state.value;
    if (profile == null || j is! Map) return;
    updateProfile(
      profile.copyWith(signInWith: Profile.signInMethods(j['signInMethods'])),
    );
  }

  Future<void> _adopt(dynamic j, {bool registered = false}) async {
    final map = j is Map ? j : const {};
    if (map['role'] == 'ADMIN') {
      throw ApiException('Admin accounts use the web admin console.');
    }
    final token = map['access_token'];
    if (token is! String || token.isEmpty) {
      throw ApiException('Sign-in failed. Please try again.');
    }
    final store = ref.read(sessionStoreProvider);
    final vendor = map['vendor'];
    final id = vendor is Map ? vendor['id'] : null;
    if (registered && id is String) await store.startOnboarding(id);
    await store.writeToken(token);
    await store.markSignedInBefore();
    // Use the same recovery path as a cold start. If loading the profile is
    // interrupted, retry that request without submitting signup again.
    state = const AsyncLoading();
    ref.invalidateSelf();
  }

  Future<Profile?> refreshProfile() async {
    final api = ref.read(apiClientProvider);
    final token = api.token;
    if (token == null) return null;
    final profile = await _fetchProfile();
    if (api.token != token) return null;
    state = AsyncData(profile);
    return profile;
  }

  void updateProfile(Profile p) {
    if (state.value?.id == p.id && ref.read(apiClientProvider).token != null) {
      state = AsyncData(p);
    }
  }

  Future<void> completeOnboarding(String? upiId) async {
    final profile = state.value;
    if (profile == null || !profile.onboardingPending) return;
    final api = ref.read(apiClientProvider);
    final token = api.token;
    final store = ref.read(sessionStoreProvider);
    final updated = upiId == null || upiId == profile.upiId
        ? profile
        : await LedgerRepository(
            api,
            profile.currency,
          ).updateUpiId(profile, upiId);
    if (api.token != token) return;
    await store.finishOnboarding(profile.id);
    if (api.token == token) {
      updateProfile(updated.copyWith(onboardingPending: false));
    }
  }

  Future<void> signOut() async {
    await ref.read(reminderSyncProvider).clear();
    await _clear();
    // Sessions from before this was recorded.
    await ref.read(sessionStoreProvider).markSignedInBefore();
    state = const AsyncData(null);
  }

  Future<void> _clear() async {
    ref.read(apiClientProvider).token = null;
    await ref.read(sessionStoreProvider).clearToken();
  }

  void _expire() {
    if (state.value != null) {
      signOut().catchError((Object error, StackTrace stack) {
        state = AsyncError(error, stack);
      });
    }
  }
}

final authProvider = AsyncNotifierProvider<AuthController, Profile?>(
  AuthController.new,
  retry: (_, _) => null,
);

/// The repository for the signed-in business (currency from its profile).
final repositoryProvider = Provider<LedgerRepository>((ref) {
  final (_, currency) = ref.watch(
    authProvider.select((auth) {
      final p = auth.value;
      return (p?.id, p?.currency ?? 'INR');
    }),
  );
  return LedgerRepository(ref.watch(apiClientProvider), currency);
});

class ThemeModeController extends Notifier<ThemeMode> {
  @override
  ThemeMode build() {
    ref.read(sessionStoreProvider).readTheme().then((v) {
      final m = ThemeMode.values.where((t) => t.name == v).firstOrNull;
      if (m != null) state = m;
    });
    return ThemeMode.system;
  }

  void set(ThemeMode mode) {
    state = mode;
    ref.read(sessionStoreProvider).writeTheme(mode.name);
  }
}

final themeModeProvider = NotifierProvider<ThemeModeController, ThemeMode>(
  ThemeModeController.new,
);

/// Masks the totals on Home, for when the phone faces a customer.
class HideAmounts extends Notifier<bool> {
  @override
  bool build() {
    ref.read(sessionStoreProvider).readHideAmounts().then((v) {
      if (v && ref.mounted) state = true;
    }, onError: (_) {});
    return false;
  }

  void toggle() {
    state = !state;
    ref.read(sessionStoreProvider).writeHideAmounts(state);
  }
}

final hideAmountsProvider = NotifierProvider<HideAmounts, bool>(
  HideAmounts.new,
);

final dashboardProvider = FutureProvider.autoDispose<Dashboard>(
  (ref) => ref.watch(repositoryProvider).dashboard(),
);
final collectionsProvider = FutureProvider.autoDispose<CollectionsOverview>(
  (ref) => ref.watch(repositoryProvider).collections(),
);
final customersProvider = FutureProvider.autoDispose<List<Customer>>(
  (ref) => ref.watch(repositoryProvider).customers(),
);
final customerDetailProvider = FutureProvider.autoDispose
    .family<CustomerDetail, String>(
      (ref, id) => ref.watch(repositoryProvider).customer(id),
    );
final suppliersProvider = FutureProvider.autoDispose<List<Supplier>>(
  (ref) => ref.watch(repositoryProvider).suppliers(),
);
final supplierDetailProvider = FutureProvider.autoDispose
    .family<SupplierDetail, String>(
      (ref, id) => ref.watch(repositoryProvider).supplier(id),
    );
final homeEntriesProvider = FutureProvider.autoDispose<List<Entry>>(
  (ref) => ref.watch(repositoryProvider).recentEntries(home: true),
);
final recentEntriesProvider = FutureProvider.autoDispose<List<Entry>>(
  (ref) => ref.watch(repositoryProvider).recentEntries(),
);
final reportProvider = FutureProvider.autoDispose
    .family<Report, (DateTime, DateTime)>(
      (ref, range) => ref.watch(repositoryProvider).report(range.$1, range.$2),
    );

/// Refreshes everything that shows balances after a write.
void invalidateLedger(WidgetRef ref, {String? customerId}) {
  ref.invalidate(dashboardProvider);
  ref.invalidate(collectionsProvider);
  ref.invalidate(customersProvider);
  ref.invalidate(homeEntriesProvider);
  ref.invalidate(recentEntriesProvider);
  ref.invalidate(reportProvider);
  if (customerId != null) ref.invalidate(customerDetailProvider(customerId));
  ref.read(reminderSyncProvider).schedule();
}

void invalidateSuppliers(WidgetRef ref, {String? supplierId}) {
  ref.invalidate(suppliersProvider);
  ref.invalidate(dashboardProvider);
  if (supplierId != null) ref.invalidate(supplierDetailProvider(supplierId));
  ref.read(reminderSyncProvider).schedule();
}

/// Expenses for a period (from, to), both days inclusive.
final expensesProvider = FutureProvider.autoDispose
    .family<ExpenseList, (DateTime, DateTime)>(
      (ref, range) =>
          ref.watch(repositoryProvider).expenses(range.$1, range.$2),
    );

final itemsProvider = FutureProvider.autoDispose<List<Item>>(
  (ref) => ref.watch(repositoryProvider).items(),
);
final itemDetailProvider = FutureProvider.autoDispose
    .family<ItemDetail, String>(
      (ref, id) => ref.watch(repositoryProvider).item(id),
    );
final invoicesProvider = FutureProvider.autoDispose<List<Invoice>>(
  (ref) => ref.watch(repositoryProvider).invoices(),
);
final invoiceDetailProvider = FutureProvider.autoDispose
    .family<Invoice, String>(
      (ref, id) => ref.watch(repositoryProvider).invoice(id),
    );
final gstProfileProvider = FutureProvider.autoDispose<GstProfile>(
  (ref) => ref.watch(repositoryProvider).gstProfile(),
);

/// After an invoice is issued or cancelled: balances, stock and lists all change.
void invalidateBilling(WidgetRef ref, {String? customerId, String? invoiceId}) {
  ref.invalidate(invoicesProvider);
  ref.invalidate(itemsProvider);
  ref.invalidate(itemDetailProvider);
  if (invoiceId != null) ref.invalidate(invoiceDetailProvider(invoiceId));
  invalidateLedger(ref, customerId: customerId);
}
