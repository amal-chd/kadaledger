import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/app/providers.dart';
import 'package:kada_ledger/app/theme.dart';
import 'package:kada_ledger/data/expense_models.dart';
import 'package:kada_ledger/features/expenses/expenses_screen.dart';

ExpenseList sample() => ExpenseList.fromJson({
  'currency': 'INR',
  'expenses': [
    {
      'id': '1',
      'category': 'RENT',
      'amountMinor': '1200000',
      'date': '2026-12-01',
      'paymentMode': 'BANK',
      'note': 'Shop rent',
    },
    {
      'id': '2',
      'category': 'FOOD',
      'amountMinor': '4500',
      'date': '2026-12-03',
      'paymentMode': 'CASH',
      'note': null,
    },
  ],
  'summary': {
    'totalMinor': '1204500',
    'count': 2,
    'byCategory': [
      {'category': 'RENT', 'totalMinor': '1200000', 'count': 1},
      {'category': 'FOOD', 'totalMinor': '4500', 'count': 1},
    ],
  },
});

void main() {
  testWidgets(
    'shows the month total, categories and entries; add sheet validates',
    (tester) async {
      tester.view
        ..devicePixelRatio = 1
        ..physicalSize = const Size(390, 844);
      addTearDown(tester.view.reset);
      await tester.pumpWidget(
        ProviderScope(
          overrides: [
            expensesProvider.overrideWith((ref, range) async => sample()),
          ],
          child: MaterialApp(
            theme: buildTheme(Brightness.light),
            home: const ExpensesScreen(),
          ),
        ),
      );
      await tester.pumpAndSettle();
      expect(find.textContaining('12,045'), findsWidgets);
      expect(find.text('Rent'), findsWidgets);
      expect(find.text('Tea & food'), findsWidgets);
      expect(find.textContaining('Shop rent'), findsOneWidget);

      await tester.tap(find.byKey(const Key('expenses.add')));
      await tester.pumpAndSettle();
      expect(find.byKey(const Key('expense.cat.SALARY')), findsOneWidget);
      await tester.tap(find.byKey(const Key('expense.save')));
      await tester.pumpAndSettle();
      expect(find.text('Enter an amount'), findsOneWidget);
    },
  );
}
