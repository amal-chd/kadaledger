import 'package:url_launcher/url_launcher.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';

import '../../app/providers.dart';
import '../../app/reminders.dart';
import '../../app/theme.dart';
import '../../core/adaptive.dart';
import '../../core/api_client.dart';
import '../../core/config.dart';
import '../../core/social_sign_in.dart';
import '../../core/widgets/ledger_widgets.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import '../auth/social_buttons.dart';
import '../lock/lock_settings.dart';
import 'change_password_dialog.dart';

class SettingsScreen extends ConsumerWidget {
  const SettingsScreen({super.key});

  Future<void> _editName(BuildContext context, WidgetRef ref) async {
    final p = ref.read(authProvider).value;
    if (p == null) return;
    final ctrl = TextEditingController(text: p.businessName);
    final name = await showDialog<String>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Business name'),
        content: TextField(
          controller: ctrl,
          autofocus: true,
          maxLength: 120,
          textCapitalization: TextCapitalization.words,
        ),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, ctrl.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (name == null || name.isEmpty || name == p.businessName) return;
    try {
      final updated = await ref
          .read(repositoryProvider)
          .updateBusinessName(p, name);
      ref.read(authProvider.notifier).updateProfile(updated);
      if (context.mounted) showSnack(context, 'Business name updated');
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  Future<void> _editUpi(BuildContext context, WidgetRef ref) async {
    final p = ref.read(authProvider).value;
    if (p == null) return;
    final ctrl = TextEditingController(text: p.upiId ?? '');
    final value = await showDialog<String>(
      context: context,
      builder: (ctx) => AlertDialog(
        title: const Text('UPI ID for payments'),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text(
              'Reminders will include a UPI link so customers can pay you in one tap from their own UPI app.',
            ),
            const SizedBox(height: Space.m),
            TextField(
              controller: ctrl,
              autofocus: true,
              autocorrect: false,
              keyboardType: TextInputType.emailAddress,
              decoration: const InputDecoration(
                labelText: 'UPI ID',
                hintText: 'yourshop@okaxis',
              ),
            ),
          ],
        ),
        actions: [
          if (p.upiId != null)
            TextButton(
              onPressed: () => Navigator.pop(ctx, ''),
              child: const Text('Remove'),
            ),
          TextButton(
            onPressed: () => Navigator.pop(ctx),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(ctx, ctrl.text.trim()),
            child: const Text('Save'),
          ),
        ],
      ),
    );
    if (value == null || value == (p.upiId ?? '')) return;
    try {
      final updated = await ref
          .read(repositoryProvider)
          .updateUpiId(p, value.isEmpty ? null : value);
      ref.read(authProvider.notifier).updateProfile(updated);
      if (context.mounted) {
        showSnack(context, value.isEmpty ? 'UPI ID removed' : 'UPI ID saved');
      }
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  static String _waysIn(WidgetRef ref) {
    final ways = ref.read(authProvider).value?.signInWith ?? const {};
    final names = [
      if (ways.contains('password')) 'your phone number and password',
      for (final p in SocialProvider.values)
        if (ways.contains(p.name)) p.label,
    ];
    return names.isEmpty ? 'the same account' : names.join(' or ');
  }

  Future<void> _toggleSocial(
    BuildContext context,
    WidgetRef ref,
    SocialProvider provider,
    bool connected,
  ) async {
    final auth = ref.read(authProvider.notifier);
    try {
      if (connected) {
        final yes = await showDialog<bool>(
          context: context,
          builder: (ctx) => AlertDialog(
            title: Text('Disconnect ${provider.label}?'),
            content: Text('${provider.label} will no longer open this ledger.'),
            actions: [
              TextButton(
                onPressed: () => Navigator.pop(ctx, false),
                child: const Text('Keep it'),
              ),
              TextButton(
                onPressed: () => Navigator.pop(ctx, true),
                child: const Text('Disconnect'),
              ),
            ],
          ),
        );
        if (yes != true) return;
        await auth.disconnect(provider);
      } else {
        final credential = await ref.read(socialSignInProvider).ask(provider);
        if (credential == null) return;
        await auth.connect(credential);
      }
      if (context.mounted) {
        showSnack(
          context,
          '${provider.label} ${connected ? 'disconnected' : 'connected'}',
        );
      }
    } on SocialSignInException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    } on ApiException catch (e) {
      if (context.mounted) showSnack(context, e.message, error: true);
    }
  }

  Future<void> _signOut(BuildContext context, WidgetRef ref) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (_) => AlertDialog(
        title: const Text('Sign out?'),
        content: Text('You can sign back in any time with ${_waysIn(ref)}.'),
        actions: [
          TextButton(
            onPressed: () => Navigator.pop(context, false),
            child: const Text('Cancel'),
          ),
          TextButton(
            onPressed: () => Navigator.pop(context, true),
            child: const Text('Sign out'),
          ),
        ],
      ),
    );
    if (yes == true) await ref.read(authProvider.notifier).signOut();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = ref.watch(authProvider).value;
    final mode = ref.watch(themeModeProvider);
    final t = Theme.of(context);
    if (p == null) return const Scaffold(body: SizedBox.shrink());
    final plan = p.planType == 'LIFETIME'
        ? 'Lifetime'
        : p.planStatus == 'EXPIRED'
        ? '${_title(p.planType)} · expired'
        : p.planEndDate != null
        ? '${_title(p.planType)} · access through ${DateFormat.yMMMd().format(p.planEndDate!)}'
        : _title(p.planType);
    return Scaffold(
      appBar: AppBar(
        // The side bar already leads here and away.
        automaticallyImplyLeading: !WindowSize.of(context).hasSideNav,
        title: const Text('Settings'),
      ),
      body: ListView(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.l, Space.xs, Space.l, 0),
            child: _ShopCard(name: p.businessName, phone: p.phoneNumber),
          ),
          const SectionHeader('Business'),
          Panel(
            children: [
              ListTile(
                leading: const IconTile(Icons.storefront_outlined),
                title: const Text('Business name'),
                subtitle: Text(p.businessName),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => _editName(context, ref),
              ),
              ListTile(
                leading: const IconTile(Icons.phone_outlined),
                title: const Text('Phone number'),
                subtitle: Text(p.phoneNumber ?? 'Not added'),
              ),
              ListTile(
                leading: const IconTile(Icons.payments_outlined),
                title: const Text('Currency'),
                subtitle: Text(
                  '${p.currency} · ${NumberFormat.simpleCurrency(name: p.currency).currencySymbol}',
                ),
              ),
              if (p.currency == 'INR')
                ListTile(
                  key: const Key('settings.upi'),
                  leading: const IconTile(Icons.qr_code_2_rounded),
                  title: const Text('UPI ID for payments'),
                  subtitle: Text(
                    p.upiId ??
                        'Not set — add it to put a pay link in reminders',
                  ),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => _editUpi(context, ref),
                ),
              if (p.currency == 'INR')
                ListTile(
                  key: const Key('settings.gst'),
                  leading: const IconTile(Icons.account_balance_outlined),
                  title: const Text('GST details'),
                  subtitle: const Text('GSTIN, address, invoice numbering'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => context.push('/settings/gst'),
                ),
              ListTile(
                leading: const IconTile(Icons.workspace_premium_outlined),
                title: const Text('Plan and billing'),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => context.push('/settings/subscription'),
                subtitle: Text(
                  plan,
                  style: p.planStatus == 'EXPIRED'
                      ? TextStyle(color: t.colorScheme.error)
                      : null,
                ),
              ),
            ],
          ),
          const SectionHeader('Appearance'),
          Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: Space.l,
              vertical: Space.s,
            ),
            child: PillSegments<ThemeMode>(
              options: const [
                (
                  value: ThemeMode.system,
                  label: 'System',
                  icon: Icons.brightness_auto_outlined,
                ),
                (
                  value: ThemeMode.light,
                  label: 'Light',
                  icon: Icons.light_mode_outlined,
                ),
                (
                  value: ThemeMode.dark,
                  label: 'Dark',
                  icon: Icons.dark_mode_outlined,
                ),
              ],
              selected: mode,
              onChanged: ref.read(themeModeProvider.notifier).set,
            ),
          ),
          const SectionHeader('Notifications'),
          Panel(
            children: [
              SwitchListTile(
                key: const Key('settings.reminders'),
                secondary: const IconTile(Icons.notifications_active_outlined),
                title: const Text('Payment reminders'),
                subtitle: const Text(
                  '9 am on the due date, and a daily nudge for overdue customers',
                ),
                value: ref.watch(remindersEnabledProvider),
                onChanged: (on) =>
                    ref.read(remindersEnabledProvider.notifier).set(on),
              ),
            ],
          ),
          const SectionHeader('Security'),
          const Panel(children: [AppLockSettingsSection()]),
          const SectionHeader('Account'),
          Panel(
            children: [
              for (final provider in SocialProvider.values)
                if (p.signInWith.contains(provider.name) ||
                    ref.watch(socialSignInProvider).offered.contains(provider))
                  ListTile(
                    key: Key('settings.${provider.name}'),
                    leading: SizedBox.square(
                      dimension: 40,
                      child: Center(child: SocialLogo(provider)),
                    ),
                    title: Text(provider.label),
                    subtitle: Text(
                      p.signInWith.contains(provider.name)
                          ? 'Opens this ledger'
                          : 'Connect to sign in without a password',
                    ),
                    trailing: Text(
                      p.signInWith.contains(provider.name)
                          ? 'Disconnect'
                          : 'Connect',
                      style: t.textTheme.labelLarge?.copyWith(
                        color: t.colorScheme.primary,
                      ),
                    ),
                    onTap: () => _toggleSocial(
                      context,
                      ref,
                      provider,
                      p.signInWith.contains(provider.name),
                    ),
                  ),
              if (p.signInWith.contains('password'))
                ListTile(
                  key: const Key('settings.password'),
                  leading: const IconTile(Icons.lock_reset_outlined),
                  title: const Text('Change password'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => showChangePasswordDialog(context),
                ),
              ListTile(
                key: const Key('settings.signout'),
                leading: IconTile(
                  Icons.logout_rounded,
                  color: t.colorScheme.error,
                ),
                title: Text(
                  'Sign out',
                  style: TextStyle(
                    color: t.colorScheme.error,
                    fontWeight: FontWeight.w600,
                  ),
                ),
                onTap: () => _signOut(context, ref),
              ),
              ListTile(
                key: const Key('settings.accountDeletion'),
                leading: const IconTile(Icons.person_remove_outlined),
                title: const Text('Request account deletion'),
                trailing: const Icon(Icons.open_in_new),
                onTap: () => launchUrl(
                  Uri.parse('${AppConfig.publicSiteUrl}/legal/delete-account'),
                  mode: LaunchMode.externalApplication,
                ),
              ),
            ],
          ),
          const SizedBox(height: Space.xl),
          Center(
            child: Text(
              'Kada Ledger · ${AppConfig.apiBaseUrl}',
              style: t.textTheme.bodySmall?.copyWith(
                color: t.colorScheme.onSurfaceVariant,
              ),
            ),
          ),
          const SizedBox(height: Space.xxl),
        ],
      ),
    );
  }

  static String _title(String s) =>
      s.isEmpty ? s : s[0] + s.substring(1).toLowerCase();
}

class _ShopCard extends StatelessWidget {
  const _ShopCard({required this.name, required this.phone});
  final String name;
  final String? phone;

  @override
  Widget build(BuildContext context) => InkHero(
    padding: const EdgeInsets.all(20),
    child: PartyHeading(
      name: name,
      initials: name.trim().isEmpty
          ? 'K'
          : name.trim().characters.first.toUpperCase(),
      phone: phone,
    ),
  );
}
