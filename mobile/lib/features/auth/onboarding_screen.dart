import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/money.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../../data/models.dart';
import '../customers/customer_form_sheet.dart';
import '../suppliers/supplier_form_sheet.dart';
import 'auth_rules.dart';
import 'auth_widgets.dart';
import 'ledger_cover.dart';

enum _First { customer, invoice, supplier, home }

/// Setup after signup: how customers pay (India only), then straight into the
/// shop's first piece of work. Nothing here is required.
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  late final _upi = TextEditingController(
    text: ref.read(authProvider).value?.upiId ?? '',
  );
  bool _upiDone = false;
  bool _busy = false;
  String? _upiError;
  String? _error;

  @override
  void dispose() {
    _upi.dispose();
    super.dispose();
  }

  Future<void> _saveUpi(Profile profile) async {
    final upi = _upi.text.trim();
    if (_busy) return;
    final problem = upi.isEmpty ? null : upiProblem(upi);
    if (problem != null) {
      setState(() => _upiError = problem);
      return;
    }
    FocusScope.of(context).unfocus();
    if (upi.isEmpty || upi == profile.upiId) {
      setState(() => _upiDone = true);
      return;
    }
    setState(() {
      _busy = true;
      _upiError = null;
      _error = null;
    });
    try {
      final saved = await ref
          .read(repositoryProvider)
          .updateUpiId(profile, upi);
      if (!mounted) return;
      ref.read(authProvider.notifier).updateProfile(saved);
      setState(() => _upiDone = true);
    } on ApiException catch (e) {
      if (mounted) setState(() => _upiError = e.message);
    } catch (_) {
      if (mounted) {
        setState(() => _error = 'Could not save your UPI ID. Try again.');
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _finish(_First first) async {
    if (_busy) return;
    final router = GoRouter.of(context);
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(authProvider.notifier).completeOnboarding(null);
    } catch (_) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = 'Could not finish setup. Try again.';
        });
      }
      return;
    }
    HapticFeedback.mediumImpact();
    if (first == _First.home) return;
    // Finishing setup moves the app to Home; open the chosen task on top.
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      if (first == _First.invoice) {
        router.push('/invoices/new');
        return;
      }
      final home = router.routerDelegate.navigatorKey.currentContext;
      if (home == null || !home.mounted) return;
      final customer = first == _First.customer;
      final id = customer
          ? await showCustomerForm(home)
          : await showSupplierForm(home);
      if (id != null) {
        router.push('/${customer ? 'customers' : 'suppliers'}/$id');
      }
    });
  }

  Future<void> _signOut() async {
    try {
      await ref.read(authProvider.notifier).signOut();
    } catch (_) {
      if (mounted) {
        showSnack(context, 'Could not sign out. Try again.', error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final profile = ref.watch(authProvider).value;
    if (profile == null) return const SizedBox.shrink();
    final india = profile.currency == 'INR';
    final onUpi = india && !_upiDone;
    void back() => setState(() => _upiDone = false);

    return PopScope(
      canPop: !india || onUpi,
      onPopInvokedWithResult: (didPop, _) {
        if (!didPop && !_busy) back();
      },
      child: AuthPage(
        key: ValueKey(onUpi),
        step: india ? (onUpi ? 1 : 2) : null,
        steps: india ? 2 : null,
        busy: _busy,
        onBack: india && !onUpi ? back : null,
        trailing: TextButton(
          onPressed: _busy ? null : _signOut,
          child: const Text('Sign out'),
        ),
        action: onUpi
            ? ListenableBuilder(
                listenable: _upi,
                builder: (_, _) => AuthButton(
                  _upi.text.trim().isEmpty ? 'Skip for now' : 'Continue',
                  busyLabel: 'Saving…',
                  busy: _busy,
                  onPressed: () => _saveUpi(profile),
                ),
              )
            : AuthButton(
                'Open my ledger',
                busyLabel: 'Opening your ledger…',
                busy: _busy,
                onPressed: () => _finish(_First.home),
              ),
        children: [
          ...onUpi ? _payments(profile) : _start(profile),
          if (_error != null) AuthErrorBanner(_error!),
        ],
      ),
    );
  }

  List<Widget> _payments(Profile profile) => [
    const AuthTitle(
      'Let customers pay you in one tap',
      body: 'Add your UPI ID and your reminders carry a payment link.',
    ),
    const SizedBox(height: Space.xl),
    TextField(
      controller: _upi,
      enabled: !_busy,
      autocorrect: false,
      enableSuggestions: false,
      keyboardType: TextInputType.emailAddress,
      textInputAction: TextInputAction.done,
      onChanged: (_) {
        if (_upiError != null) setState(() => _upiError = null);
      },
      onSubmitted: (_) => _saveUpi(profile),
      decoration: InputDecoration(
        labelText: 'UPI ID (optional)',
        hintText: 'yourshop@bank',
        errorText: _upiError,
        errorMaxLines: 3,
        prefixIcon: const Icon(Icons.qr_code_2_rounded),
      ),
    ),
    const SizedBox(height: Space.xl),
    ListenableBuilder(
      listenable: _upi,
      builder: (_, _) => _ReminderPreview(
        shop: profile.businessName,
        hasLink: upiProblem(_upi.text) == null,
      ),
    ),
  ];

  List<Widget> _start(Profile profile) {
    final t = Theme.of(context);
    Widget option(_First first, IconData icon, String title, String body) =>
        ListTile(
          enabled: !_busy,
          onTap: () => _finish(first),
          leading: IconTile(icon, color: t.colorScheme.primary),
          title: Text(title),
          subtitle: Text(body),
          trailing: const Icon(Icons.chevron_right_rounded),
        );
    return [
      LedgerCover(
        height: 172,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              profile.businessName,
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
              style: const TextStyle(
                color: KadaColors.ink,
                fontSize: 23,
                height: 1.2,
                fontWeight: FontWeight.w800,
                letterSpacing: -0.5,
              ),
            ),
            const SizedBox(height: Space.xs),
            const OpenedToday(),
          ],
        ),
      ),
      const SizedBox(height: Space.xl),
      const AuthTitle(
        'Your ledger is ready',
        body: 'What would you like to do first?',
      ),
      const SizedBox(height: Space.l),
      Panel(
        margin: EdgeInsets.zero,
        children: [
          option(
            _First.customer,
            Icons.person_add_alt_1_rounded,
            'Add a customer',
            'Start with someone who owes you',
          ),
          option(
            _First.invoice,
            Icons.receipt_long_rounded,
            'Make an invoice',
            'Bill a sale',
          ),
          option(
            _First.supplier,
            Icons.local_shipping_rounded,
            'Add a supplier',
            'Track what you owe',
          ),
        ],
      ),
    ];
  }
}

/// The message customers will get, filled in with this shop's own name.
class _ReminderPreview extends StatelessWidget {
  const _ReminderPreview({required this.shop, required this.hasLink});
  final String shop;
  final bool hasLink;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(
          'What your customer sees',
          style: t.textTheme.labelLarge?.copyWith(color: s.onSurfaceVariant),
        ),
        const SizedBox(height: Space.s),
        Container(
          width: double.infinity,
          padding: const EdgeInsets.all(Space.l),
          decoration: BoxDecoration(
            color: s.panel,
            borderRadius: const BorderRadiusDirectional.only(
              topStart: Radius.circular(6),
              topEnd: Radius.circular(Corner.panel),
              bottomStart: Radius.circular(Corner.panel),
              bottomEnd: Radius.circular(Corner.panel),
            ).resolve(Directionality.of(context)),
            border: Border.all(color: s.hairline),
          ),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'Hello Lakshmi, this is a friendly reminder from $shop.\nYour outstanding balance is ${const Money(50000, 'INR').format()}.',
                style: t.textTheme.bodyLarge?.copyWith(height: 1.45),
              ),
              const SizedBox(height: Space.s),
              AnimatedOpacity(
                opacity: hasLink ? 1 : 0.55,
                duration: MediaQuery.disableAnimationsOf(context)
                    ? Duration.zero
                    : const Duration(milliseconds: 220),
                child: Row(
                  children: [
                    Icon(
                      hasLink ? Icons.link_rounded : Icons.link_off_rounded,
                      size: 20,
                      color: hasLink ? s.paymentColor : s.onSurface,
                    ),
                    const SizedBox(width: Space.s),
                    Expanded(
                      child: Text(
                        hasLink ? 'Pay by UPI' : 'Your payment link goes here',
                        style: t.textTheme.bodyLarge?.copyWith(
                          color: hasLink ? s.paymentColor : s.onSurface,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
          ),
        ),
      ],
    );
  }
}
