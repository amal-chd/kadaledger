import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:kada_ledger/core/widgets/glass.dart';

Widget _screen() => Scaffold(
  floatingActionButton: AboveTabBar(
    child: FloatingActionButton.extended(
      key: const Key('fab'),
      onPressed: () {},
      label: const Text('Add'),
    ),
  ),
);

void main() {
  Future<void> phone(WidgetTester t) async {
    t.view.physicalSize = const Size(402, 874);
    t.view.devicePixelRatio = 1;
    t.view.padding = const FakeViewPadding(top: 62, bottom: 34);
    t.view.viewPadding = const FakeViewPadding(top: 62, bottom: 34);
    addTearDown(t.view.reset);
  }

  testWidgets('button clears the floating tab bar inside the shell', (t) async {
    await phone(t);
    const barHeight = 100.0;
    await t.pumpWidget(
      MaterialApp(
        home: Scaffold(
          extendBody: true,
          bottomNavigationBar: const SizedBox(height: barHeight),
          // A tabbed page (like Khata) wrapping the screen.
          body: Scaffold(appBar: AppBar(), body: _screen()),
        ),
      ),
    );
    final fab = t.getRect(find.byKey(const Key('fab')));
    expect(fab.bottom, lessThanOrEqualTo(874 - barHeight - 8));
  });

  testWidgets('button keeps its normal place outside the shell', (t) async {
    await phone(t);
    await t.pumpWidget(MaterialApp(home: _screen()));
    final fab = t.getRect(find.byKey(const Key('fab')));
    expect(fab.bottom, 874 - 34 - 16);
  });
}
