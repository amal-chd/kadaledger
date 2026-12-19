import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/app/providers.dart';
import 'package:kada_ledger/core/api_client.dart';
import 'package:kada_ledger/core/money.dart';
import 'package:kada_ledger/data/ledger_repository.dart';
import 'package:kada_ledger/data/models.dart';
import 'package:kada_ledger/features/customers/customers_screen.dart';
import 'package:kada_ledger/features/dashboard/dashboard_screen.dart';

class SignedOutAuth extends AuthController {
  @override
  Future<Profile?> build() async => null;
}

void main() {
  testWidgets('Khata can find customer 1000 without building the whole list', (
    tester,
  ) async {
    final lastCustomer = find.descendant(
      of: find.byType(ListTile),
      matching: find.text('Customer 1000'),
    );
    final customers = List.generate(
      1000,
      (i) => Customer(
        id: 'customer-${i + 1}',
        name: 'Customer ${i + 1}',
        balance: Money(1000 - i, 'INR'),
      ),
    );
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          repositoryProvider.overrideWithValue(
            LedgerRepository(ApiClient(), 'INR'),
          ),
          customersProvider.overrideWith((_) async => customers),
        ],
        child: const MaterialApp(home: CustomersScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('All (1000)'), findsOneWidget);
    expect(lastCustomer, findsNothing);
    await tester.enterText(
      find.byKey(const Key('customers.search')),
      'Customer 1000',
    );
    await tester.pumpAndSettle();
    expect(lastCustomer, findsOneWidget);
    expect(find.text('1 shown'), findsOneWidget);
  });

  testWidgets('Home renders its summary without fetching the customer list', (
    tester,
  ) async {
    var customerRequests = 0;
    await tester.pumpWidget(
      ProviderScope(
        overrides: [
          authProvider.overrideWith(SignedOutAuth.new),
          repositoryProvider.overrideWithValue(
            LedgerRepository(ApiClient(), 'INR'),
          ),
          customersProvider.overrideWith((_) async {
            customerRequests++;
            return [];
          }),
          suppliersProvider.overrideWith((_) async => []),
          recentEntriesProvider.overrideWith((_) async => []),
          dashboardProvider.overrideWith(
            (_) async => Dashboard.fromJson({
              'totalCustomers': 1000,
              'customerSummary': {
                'receivableMinor': '15050',
                'advancesMinor': '1025',
                'overdueCount': 0,
              },
            }, 'INR'),
          ),
        ],
        child: const MaterialApp(home: DashboardScreen()),
      ),
    );
    await tester.pumpAndSettle();
    expect(find.text('1000 customers'), findsOneWidget);
    expect(find.text(const Money(15050, 'INR').format()), findsOneWidget);
    expect(customerRequests, 0);
  });
}
