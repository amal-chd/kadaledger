import 'package:flutter/material.dart';

import '../../app/router.dart';
import '../../core/widgets/list_detail.dart';
import '../../core/widgets/premium.dart';
import '../inventory/items_view.dart';
import '../invoices/invoices_view.dart';

/// Billing: GST invoices and the items (stock) they're made from.
class BillingScreen extends StatelessWidget {
  const BillingScreen({super.key});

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
              root: first ? '/invoices' : '/items',
              detail: recordScreen,
              emptyIcon: Icons.receipt_long_outlined,
              emptyText: first
                  ? 'Pick an invoice to see it here.'
                  : 'Pick an item to see it here.',
              list: child!,
            );
          },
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
      },
    ),
  );
}
