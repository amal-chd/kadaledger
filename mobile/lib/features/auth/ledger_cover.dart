import 'package:flutter/material.dart';
import 'package:intl/intl.dart' show DateFormat;

import '../../app/theme.dart';

/// The shop's own account book: red cloth stitched in white thread, like the
/// bahi khata kept at shop counters. [child] sits on the paper label.
class LedgerCover extends StatelessWidget {
  const LedgerCover({super.key, required this.child, this.height = 248});
  final Widget child;

  /// A minimum: the book grows with large text.
  final double height;

  static const label = Color(0xFFFBF3E4);
  static const spine = 34.0;

  @override
  Widget build(BuildContext context) => DecoratedBox(
    decoration: BoxDecoration(
      borderRadius: const BorderRadiusDirectional.horizontal(
        start: Radius.circular(10),
        end: Radius.circular(24),
      ).resolve(Directionality.of(context)),
      boxShadow: [
        BoxShadow(
          color: KadaColors.ink.withValues(alpha: 0.28),
          blurRadius: 26,
          offset: const Offset(0, 14),
        ),
      ],
    ),
    child: CustomPaint(
      painter: _Cloth(rtl: Directionality.of(context) == TextDirection.rtl),
      child: ConstrainedBox(
        constraints: BoxConstraints(minHeight: height),
        child: Padding(
          padding: const EdgeInsetsDirectional.fromSTEB(spine + 26, 34, 30, 34),
          child: Center(
            child: Container(
              width: double.infinity,
              padding: const EdgeInsets.fromLTRB(18, 14, 18, 14),
              decoration: BoxDecoration(
                color: label,
                borderRadius: BorderRadius.circular(6),
                boxShadow: [
                  BoxShadow(
                    color: Colors.black.withValues(alpha: 0.22),
                    blurRadius: 3,
                    offset: const Offset(0, 1),
                  ),
                ],
              ),
              child: child,
            ),
          ),
        ),
      ),
    ),
  );
}

/// The day the book was opened, in the device's own date format.
class OpenedToday extends StatelessWidget {
  const OpenedToday({super.key});

  @override
  Widget build(BuildContext context) => Text(
    'Opened ${DateFormat.yMMMd().format(DateTime.now())}',
    style: Theme.of(context).textTheme.labelMedium?.copyWith(
      color: KadaColors.ink.withValues(alpha: 0.72),
    ),
  );
}

class _Cloth extends CustomPainter {
  const _Cloth({required this.rtl});
  final bool rtl;

  @override
  void paint(Canvas canvas, Size size) {
    if (rtl) {
      canvas.translate(size.width, 0);
      canvas.scale(-1, 1);
    }
    final rect = Offset.zero & size;
    final book = RRect.fromRectAndCorners(
      rect,
      topLeft: const Radius.circular(10),
      bottomLeft: const Radius.circular(10),
      topRight: const Radius.circular(24),
      bottomRight: const Radius.circular(24),
    );
    canvas.save();
    canvas.clipRRect(book);
    canvas.drawRect(
      rect,
      Paint()
        ..shader = const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFFC4502A), Color(0xFF8F3214)],
        ).createShader(rect),
    );
    // The weave.
    final thread = Paint()..color = Colors.black.withValues(alpha: 0.045);
    for (var y = 0.0; y < size.height; y += 3) {
      canvas.drawRect(Rect.fromLTWH(0, y, size.width, 1), thread);
    }
    // The spine and the fold beside it.
    canvas.drawRect(
      Rect.fromLTWH(0, 0, LedgerCover.spine, size.height),
      Paint()..color = Colors.black.withValues(alpha: 0.16),
    );
    canvas.drawRect(
      Rect.fromLTWH(LedgerCover.spine, 0, 1.5, size.height),
      Paint()..color = Colors.white.withValues(alpha: 0.14),
    );
    canvas.restore();

    final stitch = Paint()
      ..color = const Color(0xFFFFEFE0).withValues(alpha: 0.85)
      ..strokeWidth = 1.8
      ..strokeCap = StrokeCap.round
      ..style = PaintingStyle.stroke;
    void sew(Path path) {
      for (final m in path.computeMetrics()) {
        for (var d = 0.0; d < m.length; d += 12) {
          canvas.drawPath(m.extractPath(d, d + 7), stitch);
        }
      }
    }

    sew(
      Path()
        ..moveTo(LedgerCover.spine / 2, 12)
        ..lineTo(LedgerCover.spine / 2, size.height - 12),
    );
    sew(
      Path()..addRRect(
        RRect.fromRectAndRadius(
          Rect.fromLTRB(
            LedgerCover.spine + 11,
            13,
            size.width - 13,
            size.height - 13,
          ),
          const Radius.circular(13),
        ),
      ),
    );
  }

  @override
  bool shouldRepaint(_Cloth old) => old.rtl != rtl;
}
