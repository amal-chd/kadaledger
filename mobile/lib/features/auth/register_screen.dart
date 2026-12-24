import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/api_client.dart';
import '../../core/input_formatters.dart';
import '../../core/social_sign_in.dart';
import 'auth_rules.dart';
import 'auth_widgets.dart';
import 'ledger_cover.dart';
import 'social_buttons.dart';

/// Signup in two short steps: write the shop's name on the book, then choose
/// how to sign in. Phone and password share a step so password managers can
/// save them together.
class RegisterScreen extends ConsumerStatefulWidget {
  const RegisterScreen({super.key, this.credential});

  /// Signed in with Google or Apple already; only the shop's name is missing.
  final SocialCredential? credential;

  @override
  ConsumerState<RegisterScreen> createState() => _RegisterScreenState();
}

class _RegisterScreenState extends ConsumerState<RegisterScreen> {
  final _form = GlobalKey<FormState>();
  final _business = TextEditingController();
  final _phone = TextEditingController();
  final _password = TextEditingController();
  int _step = 1;
  bool _busy = false;
  bool _submitted = false;
  String? _error;
  bool _taken = false;

  @override
  void dispose() {
    _business.dispose();
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  void _goTo(int step) {
    FocusScope.of(context).unfocus();
    setState(() {
      _step = step;
      _submitted = false;
      _error = null;
      _taken = false;
    });
  }

  void _back() => _step == 1 ? context.go('/welcome') : _goTo(1);

  void _next() {
    if (!_submitted) setState(() => _submitted = true);
    if (!_form.currentState!.validate()) return;
    HapticFeedback.lightImpact();
    final credential = widget.credential;
    if (credential != null) {
      _run(() => _openWith(credential));
    } else {
      _goTo(2);
    }
  }

  Future<void> _openWith(SocialCredential c) => ref
      .read(authProvider.notifier)
      .signInWith(c, businessName: _business.text.trim());

  Future<void> _social(SocialProvider provider) => _run(() async {
    final credential = await ref.read(socialSignInProvider).ask(provider);
    if (credential != null) await _openWith(credential);
  });

  Future<void> _submit() async {
    if (!_submitted) setState(() => _submitted = true);
    if (_busy || !_form.currentState!.validate()) return;
    await _run(() async {
      await ref
          .read(authProvider.notifier)
          .register(_business.text.trim(), _phone.text.trim(), _password.text);
      TextInput.finishAutofillContext();
    });
  }

  Future<void> _run(Future<void> Function() open) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
      _taken = false;
    });
    try {
      await open();
    } on SocialSignInException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on ApiException catch (e) {
      if (mounted) {
        HapticFeedback.heavyImpact();
        setState(() {
          _error = e.message;
          _taken = e.status == 409;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(
          () => _error =
              'Could not finish signup. If your account was created, sign in to continue.',
        );
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: _step == 1 && !_busy,
    onPopInvokedWithResult: (didPop, _) {
      if (!didPop && !_busy) _back();
    },
    child: Form(
      key: _form,
      autovalidateMode: _submitted
          ? AutovalidateMode.onUserInteraction
          : AutovalidateMode.disabled,
      child: AutofillGroup(
        onDisposeAction: AutofillContextAction.cancel,
        child: AuthPage(
          step: widget.credential == null ? _step : null,
          steps: 2,
          busy: _busy,
          onBack: _back,
          action: _step == 1
              ? AuthButton(
                  widget.credential == null ? 'Continue' : 'Open my ledger',
                  busyLabel: 'Opening your ledger…',
                  busy: _busy,
                  onPressed: _next,
                )
              : AuthButton(
                  'Create account',
                  busyLabel: 'Opening your ledger…',
                  busy: _busy,
                  onPressed: _submit,
                ),
          footer: _step == 1
              ? TextButton(
                  onPressed: _busy ? null : () => context.go('/welcome/login'),
                  child: const Text('Already have an account? Sign in'),
                )
              : null,
          children: [
            ...(_step == 1 ? _shop() : _signIn()),
            const SizedBox(height: 12),
            const Text(
              'New accounts get 14 days of Pro, then Free. No automatic charge.',
            ),
          ],
        ),
      ),
    ),
  );

  List<Widget> _shop() => [
    const AuthTitle('Name your ledger'),
    const SizedBox(height: Space.l),
    LedgerCover(
      child: _NameOnLabel(controller: _business, onSubmitted: _next),
    ),
    const SizedBox(height: Space.l),
    Text(
      'Use the name your customers know. It appears on reminders and invoices, and you can change it later.',
      style: Theme.of(context).textTheme.bodyMedium?.copyWith(
        color: Theme.of(context).colorScheme.onSurfaceVariant,
      ),
    ),
    if (widget.credential case final c?) ...[
      const SizedBox(height: Space.m),
      Text(
        'Already keep a ledger with your phone number? Sign in with it first, then connect ${c.provider.label} in Settings.',
        style: Theme.of(context).textTheme.bodyMedium?.copyWith(
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),
      if (_error != null) AuthErrorBanner(_error!),
      ..._legal(),
    ],
  ];

  List<Widget> _signIn() {
    return [
      const AuthTitle('Keep it safe', body: 'Choose how you open this ledger.'),
      const SizedBox(height: Space.xl),
      SocialButtons(enabled: !_busy, onSignIn: _social),
      TextFormField(
        controller: _phone,
        enabled: !_busy,
        // The number pad has no next key, so the password field must show.
        scrollPadding: const EdgeInsets.fromLTRB(20, 20, 20, 124),
        keyboardType: TextInputType.phone,
        inputFormatters: phoneInputFormatters,
        textInputAction: TextInputAction.next,
        autofillHints: const [
          AutofillHints.telephoneNumber,
          AutofillHints.newUsername,
        ],
        decoration: const InputDecoration(
          labelText: 'Phone number',
          helperText: 'Outside India, start with your country code, like +971',
          helperMaxLines: 3,
          prefixIcon: Icon(Icons.phone_outlined),
        ),
        validator: phoneProblem,
      ),
      const SizedBox(height: Space.m),
      PasswordField(
        controller: _password,
        enabled: !_busy,
        isNew: true,
        onSubmitted: _submit,
        validator: (v) => newPasswordProblem(v, _phone.text),
      ),
      const SizedBox(height: Space.m),
      ListenableBuilder(
        listenable: Listenable.merge([_phone, _password]),
        builder: (_, _) {
          final pw = _password.text;
          return Column(
            children: [
              _Check('8 or more characters', pw.length >= passwordMin),
              _Check(
                'Not your phone number or an easy guess',
                pw.length >= passwordMin &&
                    !passwordIsPhone(pw, _phone.text) &&
                    !passwordIsCommon(pw),
              ),
            ],
          );
        },
      ),
      if (_error != null)
        AuthErrorBanner(
          _error!,
          action: _taken
              ? TextButton(
                  onPressed: () =>
                      context.go('/welcome/login', extra: _phone.text.trim()),
                  child: const Text('Sign in with this number'),
                )
              : null,
        ),
      ..._legal(),
    ];
  }

  List<Widget> _legal() {
    final t = Theme.of(context);
    return [
      const SizedBox(height: Space.l),
      Text(
        'By creating an account you agree to our terms and privacy policy.',
        textAlign: TextAlign.center,
        style: t.textTheme.bodySmall?.copyWith(
          color: t.colorScheme.onSurfaceVariant,
        ),
      ),
      Wrap(
        alignment: WrapAlignment.center,
        children: [
          TextButton(
            onPressed: () => openOutside(context, sitePage('/legal/terms')),
            child: const Text('Terms of service'),
          ),
          TextButton(
            onPressed: () => openOutside(context, sitePage('/legal/privacy')),
            child: const Text('Privacy policy'),
          ),
        ],
      ),
    ];
  }
}

/// The name is typed straight onto the book's paper label.
class _NameOnLabel extends StatelessWidget {
  const _NameOnLabel({required this.controller, required this.onSubmitted});
  final TextEditingController controller;
  final VoidCallback onSubmitted;

  @override
  Widget build(BuildContext context) {
    const ink = KadaColors.ink;
    final soft = ink.withValues(alpha: 0.72);
    UnderlineInputBorder line(Color c, double w) => UnderlineInputBorder(
      borderSide: BorderSide(color: c, width: w),
    );
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        TextFormField(
          key: const Key('register.name'),
          controller: controller,
          autofillHints: const [AutofillHints.organizationName],
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.next,
          onFieldSubmitted: (_) => onSubmitted(),
          // The label is paper in both themes.
          cursorColor: KadaColors.brand,
          style: const TextStyle(
            color: ink,
            fontSize: 22,
            fontWeight: FontWeight.w700,
            letterSpacing: -0.4,
          ),
          decoration: InputDecoration(
            labelText: 'Business name',
            labelStyle: TextStyle(color: soft, fontWeight: FontWeight.w500),
            floatingLabelStyle: TextStyle(color: soft),
            errorStyle: const TextStyle(color: KadaColors.credit),
            errorMaxLines: 2,
            filled: false,
            isDense: true,
            contentPadding: const EdgeInsets.symmetric(vertical: 8),
            border: line(soft, 1),
            enabledBorder: line(soft, 1),
            focusedBorder: line(KadaColors.brand, 2),
            errorBorder: line(KadaColors.credit, 1.4),
            focusedErrorBorder: line(KadaColors.credit, 2),
          ),
          validator: businessNameProblem,
        ),
        const SizedBox(height: Space.s),
        const OpenedToday(),
      ],
    );
  }
}

class _Check extends StatelessWidget {
  const _Check(this.label, this.met);
  final String label;
  final bool met;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final color = met ? s.paymentColor : s.onSurfaceVariant;
    return Semantics(
      label: '$label, ${met ? 'done' : 'not yet'}',
      excludeSemantics: true,
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(
          children: [
            Icon(
              met
                  ? Icons.check_circle_rounded
                  : Icons.radio_button_unchecked_rounded,
              size: 19,
              color: color,
            ),
            const SizedBox(width: Space.s),
            Expanded(
              child: Text(
                label,
                style: t.textTheme.bodyMedium?.copyWith(color: color),
              ),
            ),
          ],
        ),
      ),
    );
  }
}
