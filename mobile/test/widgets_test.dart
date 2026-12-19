import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/money.dart';
import 'package:kada_ledger/data/models.dart';
import 'package:kada_ledger/features/auth/login_screen.dart';
import 'package:kada_ledger/features/entries/entry_sheet.dart';

Widget _wrap(Widget child) => ProviderScope(
  child: MaterialApp(home: Scaffold(body: child)),
);

void main() {
  testWidgets('login validates before calling the server', (t) async {
    await t.pumpWidget(
      ProviderScope(child: const MaterialApp(home: LoginScreen())),
    );
    await t.tap(find.byKey(const Key('login.submit')));
    await t.pump();
    expect(find.text('Enter your phone number'), findsOneWidget);
    expect(find.text('Enter your password'), findsOneWidget);
  });

  testWidgets('entry sheet: commas are filtered, excess decimals block Save', (
    t,
  ) async {
    const customer = Customer(
      id: 'c1',
      name: 'Asha',
      balance: Money(10000, 'INR'),
    );
    await t.pumpWidget(
      _wrap(EntrySheet(customer: customer, initialType: EntryType.credit)),
    );
    await t.enterText(find.byKey(const Key('entry.amount')), '1,000');
    await t.pump();
    // The input formatter drops the comma; the field holds "1000".
    expect(find.text('1000'), findsOneWidget);

    await t.enterText(find.byKey(const Key('entry.amount')), '10.555');
    await t.pump();
    expect(find.textContaining('up to 2 decimals'), findsOneWidget);
    final save = t.widget<FilledButton>(find.byKey(const Key('entry.save')));
    expect(save.onPressed, isNull);
  });

  testWidgets('entry sheet previews the new balance', (t) async {
    const customer = Customer(
      id: 'c1',
      name: 'Asha',
      balance: Money(10000, 'INR'),
    );
    await t.pumpWidget(
      _wrap(EntrySheet(customer: customer, initialType: EntryType.payment)),
    );
    await t.enterText(find.byKey(const Key('entry.amount')), '100');
    await t.pump();
    expect(find.text('This settles the account'), findsOneWidget);
    await t.enterText(find.byKey(const Key('entry.amount')), '150');
    await t.pump();
    expect(find.textContaining('advance'), findsOneWidget);
  });
}
