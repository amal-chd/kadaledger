import 'package:flutter/material.dart';

import '../../core/widgets/premium.dart';
import '../suppliers/suppliers_screen.dart';
import 'customers_screen.dart';

/// Khata: customers (money owed to you) and suppliers (money you owe).
class PartiesScreen extends StatelessWidget {
  const PartiesScreen({super.key});

  @override
  Widget build(BuildContext context) => DefaultTabController(
    length: 2,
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
}
