import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:in_app_purchase/in_app_purchase.dart';
import 'package:intl/intl.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/providers.dart';
import '../../core/api_client.dart';
import '../../core/config.dart';
import 'native_purchases.dart';
import '../../core/widgets/premium.dart';

class SubscriptionScreen extends ConsumerStatefulWidget {
  const SubscriptionScreen({super.key});

  @override
  ConsumerState<SubscriptionScreen> createState() => _SubscriptionScreenState();
}

class _SubscriptionScreenState extends ConsumerState<SubscriptionScreen> {
  List<ProductDetails> _plans = [];
  String? _accountToken;
  String? _error;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _run(_load);
    });
  }

  Future<void> _load() async {
    final purchases = ref.read(nativePurchasesProvider);
    final token = await purchases.accountToken();
    final plans = token == null
        ? <ProductDetails>[]
        : await purchases.availableProducts();
    if (!mounted) return;
    _accountToken = token;
    _plans = plans;
    if (token != null && plans.isEmpty) {
      _error =
          'The store has no plans available right now. You can still restore a purchase.';
    }
  }

  Future<void> _run(Future<void> Function() action) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await action();
    } on ApiException catch (error) {
      _error = error.message;
    } catch (_) {
      _error = 'Billing is temporarily unavailable. Please try again.';
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _buy(ProductDetails product) async {
    final purchases = ref.read(nativePurchasesProvider);
    final current = await ref.read(authProvider.notifier).refreshProfile();
    if (!mounted || current == null) return;
    if (current.planType != 'FREE' && current.planType != 'TRIAL') {
      _error = 'Your account already has a plan.';
      return;
    }
    final token = await purchases.accountToken();
    if (!mounted || ref.read(authProvider).value?.id != current.id) return;
    if (token == null || token != _accountToken) {
      await _load();
      _error ??= 'Store availability changed. Check the plans and try again.';
      return;
    }
    await purchases.buy(product, token);
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(authProvider).value;
    final purchases = ref.watch(nativePurchasesProvider);
    final canBuy = user?.planType == 'FREE' || user?.planType == 'TRIAL';
    final source = user?.storeSource;
    final store = source == 'PLAY_STORE'
        ? 'Google Play'
        : source == 'APP_STORE'
        ? 'the App Store'
        : null;
    return Scaffold(
      appBar: AppBar(title: const Text('Plan and billing')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(20),
          children: [
            _PlanCard(
              title: switch (user?.planType) {
                'MONTHLY' || 'YEARLY' => 'Kada Ledger Pro',
                'TRIAL' => '14-day Pro trial',
                'LIFETIME' => 'Lifetime access',
                _ => 'Free plan',
              },
              detail: switch ((user?.planType, user?.planEndDate)) {
                ('TRIAL', final DateTime end) =>
                  'Ends ${DateFormat.yMMMd().format(end.toLocal())}. Then Free, no automatic charge.',
                (_, final DateTime end) =>
                  'Access through ${DateFormat.yMMMd().format(end)}',
                ('LIFETIME', _) => 'Every feature, no renewal needed',
                ('MONTHLY' || 'YEARLY', _) => 'Every feature unlocked',
                _ => 'Khata, billing, entries and reports',
              },
              pro: user != null && user.planType != 'FREE',
            ),
            if (store != null)
              TextButton(
                onPressed: () => launchUrl(
                  Uri.parse(
                    source == 'PLAY_STORE'
                        ? 'https://play.google.com/store/account/subscriptions?package=com.thekadaledger.app'
                        : 'https://apps.apple.com/account/subscriptions',
                  ),
                  mode: LaunchMode.externalApplication,
                ),
                child: Text('Manage in $store'),
              ),
            const SizedBox(height: 20),
            if (user?.planType == 'FREE') ...[
              const Panel(
                margin: EdgeInsets.zero,
                children: [
                  ListTile(
                    leading: IconTile(Icons.receipt_long_rounded),
                    title: Text('Unlimited invoices and items'),
                    subtitle: Text(
                      'Free includes 20 invoices a month and 50 items.',
                    ),
                  ),
                  ListTile(
                    leading: IconTile(Icons.account_balance_rounded),
                    title: Text('GSTR-1 summary'),
                    subtitle: Text(
                      'B2B, B2C and HSN tables with CSV downloads, on the web.',
                    ),
                  ),
                  ListTile(
                    leading: IconTile(Icons.photo_camera_rounded),
                    title: Text('Bill photos'),
                    subtitle: Text(
                      'Attach a photo or PDF of the bill to any entry.',
                    ),
                  ),
                  ListTile(
                    leading: IconTile(Icons.event_available_rounded),
                    title: Text('Follow-ups'),
                    subtitle: Text(
                      'Schedule customer follow-ups and track overdue balances by age.',
                    ),
                  ),
                  ListTile(
                    leading: IconTile(Icons.compare_arrows_rounded),
                    title: Text('Comparisons'),
                    subtitle: Text(
                      'Compare credit and collections with the previous period.',
                    ),
                  ),
                ],
              ),
              const SizedBox(height: 12),
            ],
            if (canBuy && _accountToken != null) ...[
              for (final plan in _plans)
                Card(
                  child: ListTile(
                    title: Text(switch (purchases.products[plan.id]) {
                      'lifetime' => 'Pro lifetime',
                      'yearly' => 'Pro yearly',
                      _ => 'Pro monthly',
                    }),
                    subtitle: Text(
                      purchases.products[plan.id] == 'lifetime'
                          ? '${plan.price} once · no renewal'
                          : '${plan.price} per ${purchases.products[plan.id] == 'yearly' ? 'year' : 'month'} · auto-renews',
                    ),
                    trailing: const Icon(Icons.chevron_right),
                    onTap: _busy ? null : () => _run(() => _buy(plan)),
                  ),
                ),
              if (_plans.any((p) => purchases.products[p.id] != 'lifetime'))
                const Text(
                  'Subscriptions renew automatically. Manage or cancel in your store settings.',
                ),
            ],
            if (_accountToken == null && !_busy && canBuy)
              const Text('Store purchases are currently unavailable.'),
            if (_busy)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: 12),
                child: LinearProgressIndicator(),
              ),
            ListenableBuilder(
              listenable: purchases,
              builder: (_, _) {
                final status = _error ?? purchases.message;
                return status == null
                    ? const SizedBox.shrink()
                    : Semantics(liveRegion: true, child: Text(status));
              },
            ),
            const SizedBox(height: 8),
            OutlinedButton.icon(
              icon: const Icon(Icons.refresh),
              onPressed: _busy
                  ? null
                  : () => _run(() async {
                      await purchases.recover();
                      if (!mounted) return;
                      await ref.read(authProvider.notifier).refreshProfile();
                      if (mounted) await _load();
                    }),
              label: const Text('Refresh plan status'),
            ),
            if (purchases.source != null)
              TextButton(
                onPressed: _busy ? null : () => _run(purchases.restore),
                child: const Text('Restore purchases'),
              ),
            const SizedBox(height: 8),
            Wrap(
              alignment: WrapAlignment.center,
              spacing: 8,
              children: [
                TextButton(
                  onPressed: () => _open('/legal/privacy'),
                  child: const Text('Privacy policy'),
                ),
                TextButton(
                  onPressed: () => _open('/legal/terms'),
                  child: const Text('Terms of use'),
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }

  Future<bool> _open(String path) => launchUrl(
    Uri.parse('${AppConfig.publicSiteUrl}$path'),
    mode: LaunchMode.externalApplication,
  );
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({
    required this.title,
    required this.detail,
    required this.pro,
  });

  final String title;
  final String detail;
  final bool pro;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return InkHero(
      child: Row(
        children: [
          Container(
            width: 48,
            height: 48,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: 0.14),
              borderRadius: BorderRadius.circular(16),
            ),
            child: Icon(
              pro ? Icons.workspace_premium_rounded : Icons.storefront_rounded,
            ),
          ),
          const SizedBox(width: 16),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: t.textTheme.titleLarge?.copyWith(
                    color: Colors.white,
                    fontWeight: FontWeight.w700,
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  detail,
                  style: t.textTheme.bodyMedium?.copyWith(color: InkHero.muted),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}
