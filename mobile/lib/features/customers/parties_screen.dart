import 'package:flutter/material.dart';

import '../../app/router.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../suppliers/suppliers_screen.dart';
import 'customers_screen.dart';

/// Khata: customers (money owed to you) and suppliers (money you owe).
class PartiesScreen extends StatelessWidget {
  const PartiesScreen({super.key});

  @override
  Widget build(BuildContext context) => DefaultTabController(
    length: 2,
    child: Builder(
      builder: (context) {
        final tabs = DefaultTabController.of(context);
        return AnimatedBuilder(
          animation: tabs,
          builder: (context, child) {
            final first = tabs.index == 0;
            return ListDetail(
              root: first ? '/customers' : '/suppliers',
              detail: recordScreen,
              emptyIcon: Icons.people_outline_rounded,
              emptyText: first
                  ? 'Pick a customer to see it here.'
                  : 'Pick a supplier to see it here.',
              list: child!,
            );
          },
          child: Scaffold(
            appBar: mainAppBar(
              context,
              'Khata',
              bottom: const PillTabs([
                Tab(key: Key('tab.customers'), text: 'Customers'),
                Tab(key: Key('tab.suppliers'), text: 'Suppliers'),
              ]),
            ),
            body: const TabBarView(
              children: [CustomersScreen(embedded: true), SuppliersView()],
            ),
          ),
        );
      },
    ),
  );
}
