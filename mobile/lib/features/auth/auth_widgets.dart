import 'package:flutter/material.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../app/theme.dart';
import '../../core/adaptive.dart';
import '../../core/config.dart';
import '../../core/widgets/glass.dart';
import '../../core/widgets/premium.dart';
import '../../core/widgets/states.dart';
import 'welcome_art.dart';

/// One question per screen: the form scrolls, and the button that moves on
/// stays in reach above the keyboard.
class AuthPage extends StatelessWidget {
  const AuthPage({
    super.key,
    required this.children,
    required this.action,
    this.footer,
    this.step,
    this.steps,
    this.onBack,
    this.trailing,
    this.busy = false,
  });
  final List<Widget> children;
  final Widget action;

  /// Below the button; gives way to the keyboard.
  final Widget? footer;

  /// Progress, when this page is one of a few.
  final int? step;
  final int? steps;
  final VoidCallback? onBack;
  final Widget? trailing;
  final bool busy;

  @override
  Widget build(BuildContext context) {
    Widget column(Widget child) => Align(
      alignment: Alignment.topCenter,
      heightFactor: 1,
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        child: child,
      ),
    );
    final typing = MediaQuery.viewInsetsOf(context).bottom > 0;
    final size = MediaQuery.sizeOf(context);
    final fold = verticalFold(context);
    // On its side a phone has no height to spare for a fixed button, and on a
    // tablet a button at the foot of the screen is a long way from the form:
    // both keep it right under the fields. Phones pin it above the keyboard.
    final short = size.height < 480 || size.shortestSide >= 600;
    final foot = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        action,
        if (footer != null && !typing) ...[
          const SizedBox(height: Space.xs),
          footer!,
        ],
      ],
    );
    final form = Scaffold(
      appBar: AppBar(
        automaticallyImplyLeading: false,
        leading: onBack == null
            ? null
            : IgnorePointer(
                ignoring: busy,
                child: BackButton(onPressed: onBack),
              ),
        centerTitle: true,
        title: step == null ? null : _Progress(step!, steps!),
        actions: [
          ?trailing,
          const SizedBox(width: Space.s),
        ],
      ),
      body: SafeArea(
        child: Column(
          children: [
            Expanded(
              child: SingleChildScrollView(
                // Each step starts at the top.
                key: ValueKey(step),
                keyboardDismissBehavior:
                    ScrollViewKeyboardDismissBehavior.onDrag,
                padding: const EdgeInsets.fromLTRB(
                  Space.xl,
                  Space.s,
                  Space.xl,
                  Space.xl,
                ),
                child: column(
                  Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      ...children,
                      if (short) ...[const SizedBox(height: Space.l), foot],
                    ],
                  ),
                ),
              ),
            ),
            if (!short)
              Padding(
                padding: const EdgeInsets.fromLTRB(
                  Space.xl,
                  Space.s,
                  Space.xl,
                  Space.m,
                ),
                child: column(foot),
              ),
          ],
        ),
      ),
    );
    // The same tree at every size, so folding keeps what was typed.
    return Row(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (size.width >= 840 && size.height >= 560)
          SizedBox(
            key: const ValueKey('art'),
            width: fold?.center.dx ?? size.width * 0.46,
            child: const _ArtPane(),
          ),
        Expanded(key: const ValueKey('form'), child: form),
      ],
    );
  }
}

/// The shop at its counter, beside the form on tablets.
class _ArtPane extends StatelessWidget {
  const _ArtPane();

  @override
  Widget build(BuildContext context) => ExcludeSemantics(
    child: LedgerPaper(
      reach: 520,
      child: Material(
        type: MaterialType.transparency,
        child: MediaQuery.withNoTextScaling(
          child: Padding(
            padding: const EdgeInsets.all(Space.xxl),
            child: Center(
              child: ConstrainedBox(
                constraints: const BoxConstraints(
                  maxWidth: 460,
                  maxHeight: 460,
                ),
                child: const FittedBox(child: WelcomeScene(WelcomeArt.shop)),
              ),
            ),
          ),
        ),
      ),
    ),
  );
}

class _Progress extends StatelessWidget {
  const _Progress(this.step, this.steps);
  final int step;
  final int steps;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    return Semantics(
      label: 'Step $step of $steps',
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 1; i <= steps; i++)
            AnimatedContainer(
              duration: MediaQuery.disableAnimationsOf(context)
                  ? Duration.zero
                  : const Duration(milliseconds: 260),
              margin: const EdgeInsets.symmetric(horizontal: 3),
              width: 34,
              height: 5,
              decoration: BoxDecoration(
                color: i <= step ? s.primary : s.outlineVariant,
                borderRadius: BorderRadius.circular(5),
              ),
            ),
        ],
      ),
    );
  }
}

class AuthTitle extends StatelessWidget {
  const AuthTitle(this.title, {super.key, this.body});
  final String title;
  final String? body;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Semantics(
          header: true,
          child: Text(
            title,
            style: t.textTheme.headlineMedium?.copyWith(
              fontSize: 31,
              height: 1.15,
              fontWeight: FontWeight.w800,
              letterSpacing: -1,
            ),
          ),
        ),
        if (body != null) ...[
          const SizedBox(height: Space.s),
          Text(
            body!,
            style: t.textTheme.bodyLarge?.copyWith(
              color: t.colorScheme.onSurfaceVariant,
            ),
          ),
        ],
      ],
    );
  }
}

/// The main button of a step. Keeps its label while busy so nothing jumps.
class AuthButton extends StatelessWidget {
  const AuthButton(
    this.label, {
    super.key,
    required this.onPressed,
    this.busy = false,
    this.busyLabel,
  });
  final String label;
  final String? busyLabel;
  final VoidCallback? onPressed;
  final bool busy;

  @override
  Widget build(BuildContext context) => FilledButton(
    onPressed: busy ? null : onPressed,
    child: busy
        ? Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              const SizedBox.square(
                dimension: 20,
                child: CircularProgressIndicator(strokeWidth: 2.5),
              ),
              const SizedBox(width: Space.m),
              Flexible(child: Text(busyLabel ?? label)),
            ],
          )
        : Text(label),
  );
}

class PasswordField extends StatefulWidget {
  const PasswordField({
    super.key,
    required this.controller,
    required this.validator,
    required this.onSubmitted,
    this.isNew = false,
    this.enabled = true,
  });
  final TextEditingController controller;
  final FormFieldValidator<String> validator;
  final VoidCallback onSubmitted;
  final bool isNew;
  final bool enabled;

  @override
  State<PasswordField> createState() => _PasswordFieldState();
}

class _PasswordFieldState extends State<PasswordField> {
  bool _obscure = true;

  @override
  Widget build(BuildContext context) => TextFormField(
    controller: widget.controller,
    enabled: widget.enabled,
    obscureText: _obscure,
    // Keeps what sits under the field (error, password hints) in view too.
    scrollPadding: EdgeInsets.fromLTRB(20, 20, 20, widget.isNew ? 104 : 44),
    autocorrect: false,
    enableSuggestions: false,
    textInputAction: TextInputAction.done,
    autofillHints: [
      widget.isNew ? AutofillHints.newPassword : AutofillHints.password,
    ],
    onFieldSubmitted: (_) => widget.onSubmitted(),
    decoration: InputDecoration(
      labelText: 'Password',
      prefixIcon: const Icon(Icons.lock_outline),
      suffixIcon: IconButton(
        tooltip: _obscure ? 'Show password' : 'Hide password',
        icon: Icon(
          _obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined,
        ),
        onPressed: () => setState(() => _obscure = !_obscure),
      ),
    ),
    validator: widget.validator,
  );
}

class AuthErrorBanner extends StatelessWidget {
  const AuthErrorBanner(this.message, {super.key, this.action});
  final String message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    return Semantics(
      liveRegion: true,
      container: true,
      child: Container(
        margin: const EdgeInsets.only(top: Space.l),
        padding: const EdgeInsets.all(Space.m),
        decoration: BoxDecoration(
          color: s.errorContainer,
          borderRadius: BorderRadius.circular(Corner.control),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Icon(Icons.error_outline, color: s.onErrorContainer, size: 22),
            const SizedBox(width: Space.s),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(message, style: TextStyle(color: s.onErrorContainer)),
                  if (action != null)
                    TextButtonTheme(
                      data: TextButtonThemeData(
                        style: TextButton.styleFrom(
                          foregroundColor: s.onErrorContainer,
                          padding: EdgeInsets.zero,
                          minimumSize: const Size(48, 48),
                          textStyle: const TextStyle(
                            fontWeight: FontWeight.w700,
                            decoration: TextDecoration.underline,
                          ),
                        ),
                      ),
                      child: action!,
                    ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Opens a page or an email outside the app, and says so when it can't.
Future<void> openOutside(BuildContext context, Uri uri) async {
  try {
    if (await launchUrl(uri, mode: LaunchMode.externalApplication)) return;
  } catch (_) {
    // Falls through: the form underneath must stay usable.
  }
  if (context.mounted) {
    showSnack(
      context,
      uri.scheme == 'mailto'
          ? 'No email app found. Write to ${uri.path}.'
          : 'Could not open the page. Try again.',
      error: true,
    );
  }
}

Uri sitePage(String path) => Uri.parse('${AppConfig.publicSiteUrl}$path');

/// Passwords are reset by the support team, so this says exactly what to do.
Future<void> showForgotPassword(BuildContext context) => showGlassSheet<void>(
  context: context,
  isScrollControlled: true,
  useSafeArea: true,
  builder: (sheet) {
    final t = Theme.of(sheet);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(
            'Reset your password',
            style: t.textTheme.titleLarge?.copyWith(
              fontWeight: FontWeight.w800,
            ),
          ),
          const SizedBox(height: Space.s),
          Text(
            'Our support team resets passwords after checking the account is yours. Include your business name and the phone number you signed up with. Never send your password.',
            style: t.textTheme.bodyLarge?.copyWith(
              color: t.colorScheme.onSurfaceVariant,
            ),
          ),
          const SizedBox(height: Space.xl),
          FilledButton.icon(
            onPressed: () => openOutside(
              context,
              Uri(
                scheme: 'mailto',
                path: 'support@thekada.in',
                query: 'subject=Kada%20Ledger%20password%20reset',
              ),
            ),
            icon: const Icon(Icons.mail_outline_rounded),
            label: const Text('Email support'),
          ),
          const SizedBox(height: Space.s),
          OutlinedButton.icon(
            onPressed: () => openOutside(context, sitePage('/contact')),
            icon: const Icon(Icons.open_in_new_rounded),
            label: const Text('Use the contact form'),
          ),
        ],
      ),
    );
  },
);
