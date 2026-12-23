import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../core/social_sign_in.dart';
import '../core/widgets/states.dart';
import '../features/expenses/expenses_screen.dart';
import '../features/auth/login_screen.dart';
import '../features/auth/onboarding_screen.dart';
import '../features/auth/register_screen.dart';
import '../features/auth/welcome_screen.dart';
import '../features/billing/billing_screen.dart';
import '../features/inventory/item_detail_screen.dart';
import '../features/invoices/invoice_create_screen.dart';
import '../features/invoices/invoice_detail_screen.dart';
import '../features/settings/gst_settings_screen.dart';
import '../features/customers/customer_detail_screen.dart';
import '../features/collections/collections_screen.dart';
import '../features/customers/parties_screen.dart';
import '../features/suppliers/supplier_detail_screen.dart';
import '../features/dashboard/dashboard_screen.dart';
import '../features/entries/entries_screen.dart';
import '../features/home/app_frame.dart';
import '../features/home/home_shell.dart';
import '../features/reports/reports_screen.dart';
import '../features/settings/settings_screen.dart';
import '../features/subscriptions/subscription_screen.dart';
import 'providers.dart';

/// Bridges auth state changes into GoRouter's refreshListenable.
class _AuthListenable extends ChangeNotifier {
  _AuthListenable(Ref ref) {
    ref.listen(authProvider, (_, _) => notifyListeners());
  }
}

final routerProvider = Provider<GoRouter>((ref) {
  final refresh = _AuthListenable(ref);
  final router = GoRouter(
    initialLocation: '/home',
    refreshListenable: refresh,
    redirect: (context, state) {
      final auth = ref.read(authProvider);
      final loc = state.matchedLocation;
      final onAuthPage = loc.startsWith('/welcome');
      if ((auth.isLoading || auth.hasError) && auth.value == null) {
        return loc == '/splash' ? null : '/splash';
      }
      final profile = auth.value;
      if (profile == null) {
        if (onAuthPage) return null;
        return ref.read(authProvider.notifier).returning
            ? '/welcome/login'
            : '/welcome';
      }
      if (profile.onboardingPending) {
        return loc == '/onboarding' ? null : '/onboarding';
      }
      if (loc == '/onboarding') return '/home';
      if (onAuthPage || loc == '/splash') return '/home';
      return null;
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, _) => const _Splash()),
      GoRoute(
        path: '/welcome',
        builder: (_, _) => const WelcomeScreen(),
        routes: [
          GoRoute(
            path: 'login',
            builder: (_, s) => LoginScreen(phone: s.extra as String?),
          ),
          GoRoute(
            path: 'register',
            builder: (_, s) =>
                RegisterScreen(credential: s.extra as SocialCredential?),
          ),
        ],
      ),
      GoRoute(path: '/onboarding', builder: (_, _) => const OnboardingScreen()),
      GoRoute(
        path: '/settings',
        builder: (_, _) => const AppFrame(
          section: AppSection.settings,
          child: SettingsScreen(),
        ),
      ),
      GoRoute(
        path: '/settings/subscription',
        builder: (_, _) => const AppFrame(
          section: AppSection.settings,
          child: SubscriptionScreen(),
        ),
      ),
      GoRoute(
        path: '/settings/gst',
        builder: (_, _) => const AppFrame(
          section: AppSection.settings,
          child: GstSettingsScreen(),
        ),
      ),
      GoRoute(
        path: '/expenses',
        builder: (_, _) => const AppFrame(
          section: AppSection.expenses,
          child: ExpensesScreen(),
        ),
      ),
      GoRoute(
        path: '/collections',
        builder: (_, _) => const AppFrame(
          section: AppSection.collections,
          child: CollectionsScreen(),
        ),
      ),
      GoRoute(
        path: '/items/:id',
        builder: (_, s) => AppFrame(
          section: AppSection.billing,
          child: ItemDetailScreen(id: s.pathParameters['id']!),
        ),
      ),
      GoRoute(
        path: '/invoices/new',
        builder: (_, s) => AppFrame(
          section: AppSection.billing,
          maxWidth: 1080,
          child: InvoiceCreateScreen(
            customerId: s.uri.queryParameters['customer'],
          ),
        ),
      ),
      GoRoute(
        path: '/invoices/:id',
        builder: (_, s) => AppFrame(
          section: AppSection.billing,
          child: InvoiceDetailScreen(id: s.pathParameters['id']!),
        ),
      ),
      GoRoute(
        path: '/customers/:id',
        builder: (_, s) => AppFrame(
          section: AppSection.khata,
          child: CustomerDetailScreen(id: s.pathParameters['id']!),
        ),
      ),
      GoRoute(
        path: '/suppliers/:id',
        builder: (_, s) => AppFrame(
          section: AppSection.khata,
          child: SupplierDetailScreen(id: s.pathParameters['id']!),
        ),
      ),
      StatefulShellRoute.indexedStack(
        builder: (_, _, shell) => HomeShell(shell: shell),
        branches: [
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/home',
                builder: (_, _) => const DashboardScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/customers',
                builder: (_, _) => const PartiesScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/billing',
                builder: (_, _) => const BillingScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/entries',
                builder: (_, _) => const EntriesScreen(),
              ),
            ],
          ),
          StatefulShellBranch(
            routes: [
              GoRoute(
                path: '/reports',
                builder: (_, _) => const ReportsScreen(),
              ),
            ],
          ),
        ],
      ),
    ],
  );
  ref.onDispose(router.dispose);
  ref.onDispose(refresh.dispose);
  return router;
});

/// Shown while a saved session is restored, or if that fails (e.g. offline).
class _Splash extends ConsumerWidget {
  const _Splash();
  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final auth = ref.watch(authProvider);
    return Scaffold(
      body: auth.hasError
          ? ErrorState(
              error: auth.error!,
              onRetry: () => ref.invalidate(authProvider),
            )
          : Center(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                children: [
                  Image.asset('assets/brand/logo.png', width: 76, height: 76),
                  const SizedBox(height: 28),
                  const SizedBox(
                    width: 96,
                    child: LinearProgressIndicator(
                      minHeight: 4,
                      borderRadius: BorderRadius.all(Radius.circular(4)),
                      semanticsLabel: 'Opening your ledger',
                    ),
                  ),
                ],
              ),
            ),
    );
  }
}

/// The screen for a record's path, for showing it beside a list.
Widget recordScreen(String path) {
  final [_, kind, id] = path.split('/');
  return switch (kind) {
    'customers' => CustomerDetailScreen(id: id),
    'suppliers' => SupplierDetailScreen(id: id),
    'items' => ItemDetailScreen(id: id),
    'invoices' => InvoiceDetailScreen(id: id),
    _ => throw ArgumentError.value(path, 'path'),
  };
}
