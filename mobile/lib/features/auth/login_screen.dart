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
import 'social_buttons.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key, this.phone});

  /// Carried over when signup finds the number already has an account.
  final String? phone;

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _form = GlobalKey<FormState>();
  late final _phone = TextEditingController(text: widget.phone);
  final _password = TextEditingController();
  bool _busy = false;
  bool _submitted = false;
  String? _error;

  @override
  void dispose() {
    _phone.dispose();
    _password.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!_submitted) setState(() => _submitted = true);
    if (_busy || !_form.currentState!.validate()) return;
    await _run(() async {
      await ref
          .read(authProvider.notifier)
          .signIn(_phone.text.trim(), _password.text);
      TextInput.finishAutofillContext();
    }, wrong: 'Phone number or password is incorrect.');
  }

  Future<void> _social(SocialProvider provider) => _run(() async {
    final credential = await ref.read(socialSignInProvider).ask(provider);
    if (credential == null) return;
    final known = await ref.read(authProvider.notifier).signInWith(credential);
    if (!known && mounted) {
      context.go('/welcome/register', extra: credential);
    }
  });

  Future<void> _run(Future<void> Function() signIn, {String? wrong}) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await signIn();
    } on SocialSignInException catch (e) {
      if (mounted) setState(() => _error = e.message);
    } on ApiException catch (e) {
      if (!mounted) return;
      HapticFeedback.heavyImpact();
      setState(() => _error = e.status == 401 ? wrong ?? e.message : e.message);
    } catch (_) {
      if (mounted) setState(() => _error = 'Sign-in failed. Please try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => PopScope(
    canPop: !_busy,
    child: Form(
      key: _form,
      autovalidateMode: _submitted
          ? AutovalidateMode.onUserInteraction
          : AutovalidateMode.disabled,
      child: AutofillGroup(
        onDisposeAction: AutofillContextAction.cancel,
        child: AuthPage(
          busy: _busy,
          onBack: () => context.go('/welcome'),
          action: AuthButton(
            key: const Key('login.submit'),
            'Sign in',
            busyLabel: 'Signing in…',
            busy: _busy,
            onPressed: _submit,
          ),
          footer: TextButton(
            onPressed: _busy ? null : () => context.go('/welcome/register'),
            child: const Text('New to Kada Ledger? Create an account'),
          ),
          children: [
            const AuthTitle(
              'Welcome back',
              body: 'Sign in and pick up where you left off.',
            ),
            const SizedBox(height: Space.xl),
            SocialButtons(enabled: !_busy, onSignIn: _social),
            TextFormField(
              key: const Key('login.phone'),
              controller: _phone,
              enabled: !_busy,
              // The number pad has no next key, so the password field must show.
              scrollPadding: const EdgeInsets.fromLTRB(20, 20, 20, 88),
              keyboardType: TextInputType.phone,
              inputFormatters: phoneInputFormatters,
              textInputAction: TextInputAction.next,
              autofillHints: const [
                AutofillHints.telephoneNumber,
                AutofillHints.username,
              ],
              decoration: const InputDecoration(
                labelText: 'Phone number',
                prefixIcon: Icon(Icons.phone_outlined),
              ),
              validator: phoneProblem,
            ),
            const SizedBox(height: Space.m),
            PasswordField(
              key: const Key('login.password'),
              controller: _password,
              enabled: !_busy,
              onSubmitted: _submit,
              validator: (v) =>
                  (v ?? '').isEmpty ? 'Enter your password' : null,
            ),
            if (_error != null) AuthErrorBanner(_error!),
            Align(
              alignment: AlignmentDirectional.centerEnd,
              child: TextButton(
                onPressed: _busy ? null : () => showForgotPassword(context),
                child: const Text('Forgot password?'),
              ),
            ),
          ],
        ),
      ),
    ),
  );
}
