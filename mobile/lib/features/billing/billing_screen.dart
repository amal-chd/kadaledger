import 'package:flutter/material.dart';

import '../../core/widgets/premium.dart';
import '../inventory/items_view.dart';
import '../invoices/invoices_view.dart';

/// Billing: GST invoices and the items (stock) they're made from.
class BillingScreen extends StatelessWidget {
  const BillingScreen({super.key});

  @override
  Widget build(BuildContext context) => DefaultTabController(
    length: 2,
    child: Scaffold(
      appBar: mainAppBar(
        context,
        'Billing',
        bottom: const PillTabs([
          Tab(key: Key('tab.invoices'), text: 'Invoices'),
          Tab(key: Key('tab.items'), text: 'Items'),
        ]),
      ),
      body: const TabBarView(children: [InvoicesView(), ItemsView()]),
    ),
  );
}
