import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart'
    show AppleLogoPainter;

import '../../app/providers.dart';
import '../../app/theme.dart';
import '../../core/social_sign_in.dart';

/// "Continue with" buttons in the colours Apple and Google allow, followed by
/// a divider that leads into the phone form.
class SocialButtons extends ConsumerWidget {
  const SocialButtons({
    super.key,
    required this.onSignIn,
    required this.enabled,
  });
  final void Function(SocialProvider) onSignIn;
  final bool enabled;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final offered = ref.watch(socialSignInProvider).offered;
    if (offered.isEmpty) return const SizedBox.shrink();
    final t = Theme.of(context);
    final dark = t.brightness == Brightness.dark;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (final p in offered)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.m),
            child: OutlinedButton(
              key: Key('social.${p.name}'),
              style: OutlinedButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
                backgroundColor: !dark
                    ? Colors.white
                    : p == SocialProvider.apple
                    ? Colors.black
                    : const Color(0xFF131314),
                foregroundColor: dark ? Colors.white : const Color(0xFF1F1F1F),
                side: BorderSide(
                  color: dark
                      ? const Color(0xFF8E918F)
                      : const Color(0xFF747775),
                ),
              ),
              onPressed: enabled ? () => onSignIn(p) : null,
              child: Row(
                mainAxisAlignment: MainAxisAlignment.center,
                children: [
                  Opacity(opacity: enabled ? 1 : 0.4, child: SocialLogo(p)),
                  const SizedBox(width: Space.m),
                  Flexible(child: Text('Continue with ${p.label}')),
                ],
              ),
            ),
          ),
        Padding(
          padding: const EdgeInsets.only(top: Space.s, bottom: Space.l),
          child: Row(
            children: [
              const Expanded(child: Divider()),
              ConstrainedBox(
                constraints: BoxConstraints(
                  maxWidth: MediaQuery.sizeOf(context).width * 0.6,
                ),
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: Space.m),
                  child: Text(
                    'or use your phone number',
                    textAlign: TextAlign.center,
                    style: t.textTheme.bodyMedium?.copyWith(
                      color: t.colorScheme.onSurfaceVariant,
                    ),
                  ),
                ),
              ),
              const Expanded(child: Divider()),
            ],
          ),
        ),
      ],
    );
  }
}

class SocialLogo extends StatelessWidget {
  const SocialLogo(this.provider, {super.key});
  final SocialProvider provider;

  @override
  Widget build(BuildContext context) => switch (provider) {
    SocialProvider.apple => Padding(
      // Apple's mark sits a little high beside text.
      padding: const EdgeInsets.only(bottom: 2),
      child: CustomPaint(
        size: const Size(17, 21),
        painter: AppleLogoPainter(
          color: Theme.of(context).brightness == Brightness.dark
              ? Colors.white
              : Colors.black,
        ),
      ),
    ),
    SocialProvider.google => const CustomPaint(
      size: Size.square(20),
      painter: _GoogleG(),
    ),
  };
}

/// Google's four-colour G, drawn on its 18 x 18 grid.
class _GoogleG extends CustomPainter {
  const _GoogleG();

  @override
  void paint(Canvas canvas, Size size) {
    canvas.scale(size.width / 18);
    void part(int color, Path path) =>
        canvas.drawPath(path..close(), Paint()..color = Color(color));
    part(
      0xFF4285F4,
      Path()
        ..moveTo(17.64, 9.2)
        ..relativeCubicTo(0, -.637, -.057, -1.251, -.164, -1.84)
        ..lineTo(9, 7.36)
        ..relativeLineTo(0, 3.481)
        ..relativeLineTo(4.844, 0)
        ..relativeCubicTo(-.209, 1.125, -.843, 2.078, -1.796, 2.717)
        ..relativeLineTo(0, 2.258)
        ..relativeLineTo(2.908, 0)
        ..relativeCubicTo(1.702, -1.567, 2.684, -3.874, 2.684, -6.615),
    );
    part(
      0xFF34A853,
      Path()
        ..moveTo(9, 18)
        ..relativeCubicTo(2.43, 0, 4.467, -.806, 5.956, -2.18)
        ..relativeLineTo(-2.908, -2.259)
        ..relativeCubicTo(-.806, .54, -1.837, .86, -3.048, .86)
        ..relativeCubicTo(-2.344, 0, -4.328, -1.584, -5.036, -3.711)
        ..lineTo(.957, 10.71)
        ..relativeLineTo(0, 2.332)
        ..cubicTo(2.438, 15.983, 5.482, 18, 9, 18),
    );
    part(
      0xFFFBBC05,
      Path()
        ..moveTo(3.964, 10.71)
        ..relativeCubicTo(-.18, -.54, -.282, -1.117, -.282, -1.71)
        ..relativeCubicTo(0, -.593, .102, -1.17, .282, -1.71)
        ..lineTo(3.964, 4.958)
        ..lineTo(.957, 4.958)
        ..cubicTo(.347, 6.173, 0, 7.548, 0, 9)
        ..cubicTo(0, 10.452, .348, 11.827, .957, 13.042)
        ..relativeLineTo(3.007, -2.332),
    );
    part(
      0xFFEA4335,
      Path()
        ..moveTo(9, 3.58)
        ..relativeCubicTo(1.321, 0, 2.508, .454, 3.44, 1.345)
        ..relativeLineTo(2.582, -2.58)
        ..cubicTo(13.463, .891, 11.426, 0, 9, 0)
        ..cubicTo(5.482, 0, 2.438, 2.017, .957, 4.958)
        ..lineTo(3.964, 7.29)
        ..cubicTo(4.672, 5.163, 6.656, 3.58, 9, 3.58),
    );
  }

  @override
  bool shouldRepaint(_GoogleG old) => false;
}
