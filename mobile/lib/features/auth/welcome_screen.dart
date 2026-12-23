import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:go_router/go_router.dart';

import '../../app/theme.dart';
import '../../core/widgets/premium.dart';
import 'welcome_art.dart';

/// The first thing a new shop sees: the app's three jobs, shown rather than
/// described. Always on ink, in both themes.
class WelcomeScreen extends StatefulWidget {
  const WelcomeScreen({super.key});
  @override
  State<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends State<WelcomeScreen> {
  final _pages = PageController();
  int _page = 0;

  static const _scenes = <(String, String, Widget)>[
    (
      'Know who owes you',
      'Every credit and payment in one ledger, with the balance always worked out.',
      WelcomeScene(WelcomeArt.shop),
    ),
    (
      'Get paid without the awkward talk',
      'Send a polite reminder with the amount and a UPI link already in it.',
      WelcomeScene(WelcomeArt.reminder),
    ),
    (
      'Bill like a big shop',
      'Make GST invoices on your phone. Stock and balances update themselves.',
      WelcomeScene(WelcomeArt.bill),
    ),
  ];

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  void _show(int i) {
    if (MediaQuery.disableAnimationsOf(context)) {
      _pages.jumpToPage(i);
    } else {
      _pages.animateToPage(
        i,
        duration: const Duration(milliseconds: 380),
        curve: Curves.easeOutCubic,
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: KadaColors.ink,
        body: LedgerPaper(
          reach: 520,
          child: SafeArea(
            child: Center(
              child: ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: MediaQuery.sizeOf(context).width >= 700
                      ? 1080
                      : 520,
                ),
                child: Column(
                  children: [
                    const _Brand(),
                    Expanded(
                      child: PageView(
                        controller: _pages,
                        onPageChanged: (i) => setState(() => _page = i),
                        children: [
                          for (final (title, body, scene) in _scenes)
                            _Page(title: title, body: body, scene: scene),
                        ],
                      ),
                    ),
                    Center(
                      child: ConstrainedBox(
                        constraints: const BoxConstraints(maxWidth: 520),
                        child: Column(
                          mainAxisSize: MainAxisSize.min,
                          children: [
                            Row(
                              mainAxisAlignment: MainAxisAlignment.center,
                              children: [
                                for (var i = 0; i < _scenes.length; i++)
                                  _Dot(
                                    label: 'Page ${i + 1} of ${_scenes.length}',
                                    on: i == _page,
                                    onTap: () => _show(i),
                                  ),
                              ],
                            ),
                            Padding(
                              padding: const EdgeInsets.fromLTRB(
                                Space.xl,
                                Space.s,
                                Space.xl,
                                Space.m,
                              ),
                              child: Column(
                                children: [
                                  FilledButton(
                                    key: const Key('welcome.register'),
                                    style: FilledButton.styleFrom(
                                      backgroundColor: Colors.white,
                                      foregroundColor: KadaColors.ink,
                                    ),
                                    onPressed: () =>
                                        context.go('/welcome/register'),
                                    child: const Text('Create account'),
                                  ),
                                  const SizedBox(height: Space.xs),
                                  TextButton(
                                    key: const Key('welcome.login'),
                                    style: TextButton.styleFrom(
                                      foregroundColor: Colors.white,
                                      minimumSize: const Size.fromHeight(48),
                                    ),
                                    onPressed: () =>
                                        context.go('/welcome/login'),
                                    child: const Text(
                                      'I already have an account',
                                    ),
                                  ),
                                ],
                              ),
                            ),
                          ],
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// The app's name over the pictures, as on the website: mark and wordmark.
class _Brand extends StatelessWidget {
  const _Brand();

  @override
  Widget build(BuildContext context) => Padding(
    padding: const EdgeInsets.fromLTRB(Space.xl, Space.m, Space.xl, 0),
    child: Semantics(
      header: true,
      label: 'Kada Ledger',
      excludeSemantics: true,
      child: Row(
        children: [
          ClipRRect(
            borderRadius: BorderRadius.circular(9),
            child: Image.asset('assets/brand/logo.png', width: 34, height: 34),
          ),
          const SizedBox(width: 10),
          Flexible(
            child: FittedBox(
              fit: BoxFit.scaleDown,
              alignment: AlignmentDirectional.centerStart,
              child: Text.rich(
                const TextSpan(
                  text: 'kada',
                  children: [
                    TextSpan(
                      text: 'ledger',
                      style: TextStyle(color: Color(0xFFF3CFBE)),
                    ),
                  ],
                ),
                // A logo, not body text: its name reaches screen readers above.
                textScaler: TextScaler.noScaling,
                style: Theme.of(context).textTheme.titleLarge?.copyWith(
                  color: Colors.white,
                  fontWeight: FontWeight.w800,
                  letterSpacing: -0.4,
                ),
              ),
            ),
          ),
        ],
      ),
    ),
  );
}

class _Dot extends StatelessWidget {
  const _Dot({required this.label, required this.on, required this.onTap});
  final String label;
  final bool on;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
    button: true,
    selected: on,
    label: label,
    child: GestureDetector(
      behavior: HitTestBehavior.opaque,
      onTap: onTap,
      child: SizedBox(
        width: 32,
        height: 44,
        child: Center(
          child: AnimatedContainer(
            duration: MediaQuery.disableAnimationsOf(context)
                ? Duration.zero
                : const Duration(milliseconds: 220),
            width: on ? 26 : 8,
            height: 8,
            decoration: BoxDecoration(
              color: Colors.white.withValues(alpha: on ? 1 : 0.45),
              borderRadius: BorderRadius.circular(8),
            ),
          ),
        ),
      ),
    ),
  );
}

class _Page extends StatelessWidget {
  const _Page({required this.title, required this.body, required this.scene});
  final String title;
  final String body;
  final Widget scene;

  Widget _picture() => ExcludeSemantics(
    child: MediaQuery.withNoTextScaling(
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: Space.m),
        child: FittedBox(child: scene),
      ),
    ),
  );

  List<Widget> _words(ThemeData t, double size) => [
    Semantics(
      header: true,
      child: Text(
        title,
        style: t.textTheme.headlineMedium?.copyWith(
          color: Colors.white,
          fontSize: size,
          height: 1.1,
          fontWeight: FontWeight.w800,
          letterSpacing: -1.1,
        ),
      ),
    ),
    const SizedBox(height: Space.s),
    Text(body, style: t.textTheme.bodyLarge?.copyWith(color: InkHero.muted)),
  ];

  /// Picture and words side by side, for tablets and phones on their side.
  Widget _wide(BuildContext context, ThemeData t) => Padding(
    padding: const EdgeInsets.symmetric(horizontal: Space.xxl),
    child: Row(
      children: [
        Expanded(child: _picture()),
        const SizedBox(width: 48),
        Expanded(
          child: Center(
            child: SingleChildScrollView(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: _words(
                  t,
                  MediaQuery.sizeOf(context).height < 560 ? 30 : 46,
                ),
              ),
            ),
          ),
        ),
      ],
    ),
  );

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return LayoutBuilder(
      builder: (_, box) {
        if (box.maxWidth >= 700) return _wide(context, t);
        final h = box.maxHeight;
        // Large text wins over the picture; short screens drop it.
        final textRoom = MediaQuery.textScalerOf(context).scale(170);
        final art = math.max(0.0, h - textRoom);
        return SingleChildScrollView(
          padding: const EdgeInsets.symmetric(horizontal: Space.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              if (art > 130) SizedBox(height: art, child: _picture()),
              ..._words(t, 33),
            ],
          ),
        );
      },
    );
  }
}
