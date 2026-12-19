import 'dart:math' as math;

import 'package:flutter/material.dart';

import '../../app/theme.dart';
import '../../core/money.dart';
import '../../core/widgets/premium.dart';

/// Three drawn scenes for the introduction, all from one shop: the kada
/// itself, a reminder paid into the clay savings pot, and a printed bill.
/// Each is laid out on a 340 x 340 board and scaled to fit.
enum WelcomeArt { shop, reminder, bill }

class WelcomeScene extends StatelessWidget {
  const WelcomeScene(this.art, {super.key});
  final WelcomeArt art;

  static const board = Size.square(340);

  @override
  Widget build(BuildContext context) => SizedBox.fromSize(
    size: board,
    child: Stack(
      clipBehavior: Clip.none,
      children: [
        Positioned.fill(
          child: _Settle(
            0,
            child: RepaintBoundary(
              child: CustomPaint(
                painter: switch (art) {
                  WelcomeArt.shop => const _ShopPainter(),
                  WelcomeArt.reminder => const _ReminderPainter(),
                  WelcomeArt.bill => const _BillPainter(),
                },
              ),
            ),
          ),
        ),
        ...switch (art) {
          WelcomeArt.shop => [
            Positioned(
              left: 0,
              top: 232,
              child: _Settle(
                1,
                child: _Tag(
                  leading: const _Initial('R', Color(0xFF2F6F68)),
                  title: 'Ravi',
                  body: 'Paid today',
                  amount: 500,
                  color: KadaColors.payment,
                  prefix: '+',
                ),
              ),
            ),
            Positioned(
              right: 0,
              top: 292,
              child: _Settle(
                2,
                child: _Tag(
                  leading: const _Initial('L', KadaColors.brand),
                  title: 'Lakshmi',
                  body: 'Owes you',
                  amount: 1240,
                  color: KadaColors.credit,
                ),
              ),
            ),
          ],
          WelcomeArt.reminder => [
            Positioned(
              left: 0,
              top: 280,
              child: _Settle(
                2,
                child: _Tag(
                  leading: const Icon(
                    Icons.check_circle_rounded,
                    size: 34,
                    color: KadaColors.payment,
                  ),
                  title: 'Lakshmi paid',
                  body: 'Just now',
                  amount: 1240,
                  color: KadaColors.payment,
                  prefix: '+',
                ),
              ),
            ),
          ],
          WelcomeArt.bill => [
            Positioned(
              right: 0,
              top: 282,
              child: _Settle(
                2,
                child: _Tag(
                  leading: const Icon(
                    Icons.inventory_2_rounded,
                    size: 30,
                    color: KadaColors.brand,
                  ),
                  title: 'Coconut oil',
                  body: 'Stock now 20, was 24',
                ),
              ),
            ),
          ],
        },
      ],
    ),
  );
}

/// Settles a piece of a scene into place, one after another.
class _Settle extends StatelessWidget {
  const _Settle(this.order, {required this.child});
  final int order;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    if (MediaQuery.disableAnimationsOf(context)) return child;
    final wait = order * 200;
    final total = wait + 440;
    return TweenAnimationBuilder<double>(
      tween: Tween(begin: 0, end: 1),
      duration: Duration(milliseconds: total),
      curve: Interval(wait / total, 1, curve: Curves.easeOutCubic),
      builder: (_, v, child) => Opacity(
        opacity: v,
        child: Transform.translate(
          offset: Offset(0, 18 * (1 - v)),
          child: child,
        ),
      ),
      child: child,
    );
  }
}

class _Initial extends StatelessWidget {
  const _Initial(this.letter, this.color);
  final String letter;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    width: 34,
    height: 34,
    alignment: Alignment.center,
    decoration: BoxDecoration(color: color, shape: BoxShape.circle),
    child: Text(
      letter,
      style: const TextStyle(
        color: Colors.white,
        fontSize: 15,
        fontWeight: FontWeight.w700,
      ),
    ),
  );
}

class _Tag extends StatelessWidget {
  const _Tag({
    required this.leading,
    required this.title,
    required this.body,
    this.amount,
    this.color,
    this.prefix = '',
  });
  final Widget leading;
  final String title;
  final String body;
  final int? amount;
  final Color? color;
  final String prefix;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.fromLTRB(10, 9, 16, 9),
    decoration: BoxDecoration(
      color: Colors.white,
      borderRadius: BorderRadius.circular(18),
      boxShadow: [
        BoxShadow(
          color: Colors.black.withValues(alpha: 0.35),
          blurRadius: 22,
          offset: const Offset(0, 10),
        ),
      ],
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        leading,
        const SizedBox(width: 10),
        Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              title,
              style: const TextStyle(
                color: KadaColors.ink,
                fontSize: 14.5,
                height: 1.25,
                fontWeight: FontWeight.w700,
              ),
            ),
            Text(
              body,
              style: const TextStyle(
                color: Color(0xFF6B5B52),
                fontSize: 12,
                height: 1.3,
                fontWeight: FontWeight.w500,
              ),
            ),
          ],
        ),
        if (amount != null) ...[
          const SizedBox(width: 18),
          MoneyText(
            Money(amount! * 100, 'INR'),
            prefix: prefix,
            color: color,
            style: const TextStyle(fontSize: 16, fontWeight: FontWeight.w800),
          ),
        ],
      ],
    ),
  );
}

// ------------------------------------------------------------------ drawing

const _cream = Color(0xFFFFF3DF);
const _clay = Color(0xFFC4502A);
const _clayDeep = Color(0xFF8F3214);
const _gold = Color(0xFFF2B54E);
const _goldDeep = Color(0xFFB9741D);
const _leaf = Color(0xFF1F7A50);
const _teal = Color(0xFF2F6F68);
const _wood = Color(0xFF8A4F2C);
const _woodDeep = Color(0xFF5B3119);

Paint _fill(Color c) => Paint()..color = c;

Paint _fade(Rect r, Color a, Color b, {bool across = false}) =>
    Paint()
      ..shader = LinearGradient(
        begin: across ? Alignment.centerLeft : Alignment.topCenter,
        end: across ? Alignment.centerRight : Alignment.bottomCenter,
        colors: [a, b],
      ).createShader(r);

Paint _line(Color c, double w) => Paint()
  ..color = c
  ..strokeWidth = w
  ..strokeCap = StrokeCap.round
  ..style = PaintingStyle.stroke;

abstract class _Scene extends CustomPainter {
  const _Scene();

  void box(Canvas c, Rect r, double radius, Paint p) =>
      c.drawRRect(RRect.fromRectAndRadius(r, Radius.circular(radius)), p);

  void text(
    Canvas c,
    String s,
    Offset at, {
    double size = 11,
    Color color = KadaColors.ink,
    FontWeight weight = FontWeight.w700,
    bool center = false,
    bool end = false,
    double width = 400,
    double height = 1.3,
  }) {
    final p = TextPainter(
      text: TextSpan(
        text: s,
        style: TextStyle(
          color: color,
          fontSize: size,
          fontWeight: weight,
          height: height,
        ),
      ),
      textDirection: TextDirection.ltr,
    )..layout(maxWidth: width);
    p.paint(
      c,
      at.translate(
        center
            ? -p.width / 2
            : end
            ? -p.width
            : 0,
        center ? -p.height / 2 : 0,
      ),
    );
    p.dispose();
  }

  /// Warm lamplight behind the scene, and the ground it stands on.
  void stage(Canvas c, {double floor = 306}) {
    const glow = Rect.fromLTWH(-10, -20, 360, 360);
    c.drawOval(
      glow,
      Paint()
        ..shader = RadialGradient(
          colors: [
            const Color(0xFFFFB45C).withValues(alpha: 0.42),
            const Color(0xFFFFB45C).withValues(alpha: 0),
          ],
        ).createShader(glow),
    );
    c.drawOval(
      Rect.fromCenter(center: Offset(170, floor), width: 310, height: 26),
      Paint()
        ..color = Colors.black.withValues(alpha: 0.45)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 9),
    );
  }

  void coin(Canvas c, Offset at, double r, {double turn = 0, double wide = 1}) {
    c.save();
    c.translate(at.dx, at.dy);
    c.rotate(turn);
    c.scale(wide, 1);
    c.drawCircle(Offset(r * 0.16, r * 0.1), r, _fill(_goldDeep));
    c.drawCircle(
      Offset.zero,
      r,
      _fade(
        Rect.fromCircle(center: Offset.zero, radius: r),
        const Color(0xFFFFD984),
        _gold,
      ),
    );
    c.drawCircle(Offset.zero, r * 0.78, _line(_goldDeep, r * 0.09));
    text(
      c,
      '₹',
      Offset.zero,
      size: r * 1.05,
      color: const Color(0xFF8A520C),
      weight: FontWeight.w800,
      center: true,
    );
    c.restore();
  }

  void jar(Canvas c, double x, double bottom, double w, double h, Color fill) {
    final body = Rect.fromLTWH(x, bottom - h, w, h);
    box(c, body, 4, _fill(Colors.white.withValues(alpha: 0.55)));
    box(
      c,
      Rect.fromLTRB(x + 1.5, body.top + h * 0.26, x + w - 1.5, bottom - 1.5),
      3,
      _fill(fill),
    );
    box(c, Rect.fromLTWH(x - 1, body.top - 4, w + 2, 6), 2, _fill(_clayDeep));
    box(
      c,
      Rect.fromLTWH(x + 3.5, body.top + 5, 2.5, h - 11),
      2,
      _fill(Colors.white.withValues(alpha: 0.65)),
    );
  }

  void bottle(Canvas c, double x, double bottom, double k, Color oil) {
    c.save();
    c.translate(x, bottom);
    c.scale(k);
    final body = Path()
      ..moveTo(-15, 0)
      ..lineTo(-15, -46)
      ..quadraticBezierTo(-15, -58, -6, -63)
      ..lineTo(-6, -72)
      ..lineTo(6, -72)
      ..lineTo(6, -63)
      ..quadraticBezierTo(15, -58, 15, -46)
      ..lineTo(15, 0)
      ..close();
    c.drawPath(
      body,
      _fade(
        const Rect.fromLTWH(-15, -72, 30, 72),
        oil,
        Color.lerp(oil, Colors.black, 0.22)!,
        across: true,
      ),
    );
    box(c, const Rect.fromLTWH(-8, -82, 16, 11), 3, _fill(_leaf));
    box(c, const Rect.fromLTWH(-15, -42, 30, 27), 0, _fill(_cream));
    c.drawCircle(const Offset(0, -28.5), 8, _fill(const Color(0xFF8A5A36)));
    c.drawCircle(const Offset(0, -28.5), 5.4, _fill(Colors.white));
    box(
      c,
      const Rect.fromLTWH(-11, -55, 3, 12),
      2,
      _fill(Colors.white.withValues(alpha: 0.6)),
    );
    c.restore();
  }

  @override
  bool shouldRepaint(_Scene old) => false;
}

/// The kada: awning, lit shelves, the shopkeeper, and the red book on the
/// counter.
class _ShopPainter extends _Scene {
  const _ShopPainter();

  @override
  void paint(Canvas c, Size size) {
    stage(c);
    // Posts and the lit room.
    const room = Rect.fromLTWH(40, 78, 260, 150);
    c.drawRect(
      room,
      _fade(room, const Color(0xFFFFD58C), const Color(0xFFD98A43)),
    );
    for (final x in [32.0, 296.0]) {
      box(
        c,
        Rect.fromLTWH(x, 70, 12, 232),
        2,
        _fade(Rect.fromLTWH(x, 70, 12, 232), _wood, _woodDeep),
      );
    }
    // Shelves.
    for (final y in [134.0, 178.0]) {
      c.drawRect(
        Rect.fromLTWH(44, y + 4, 252, 5),
        _fill(Colors.black.withValues(alpha: 0.12)),
      );
      c.drawRect(Rect.fromLTWH(44, y, 252, 5), _fill(_wood));
    }
    const a = Color(0xFFC4502A),
        b = Color(0xFFEFC15C),
        g = Color(0xFF6D8F3E),
        w = Color(0xFFFFF7EA),
        n = Color(0xFF7B4A2B);
    jar(c, 54, 134, 18, 27, a);
    jar(c, 77, 134, 18, 27, b);
    jar(c, 100, 134, 18, 27, g);
    jar(c, 222, 134, 18, 27, n);
    jar(c, 245, 134, 18, 27, w);
    jar(c, 268, 134, 18, 27, a);
    jar(c, 54, 178, 22, 30, w);
    jar(c, 82, 178, 22, 30, n);
    // Soap cartons.
    for (final (x, col) in [(222.0, _teal), (244.0, _clay), (266.0, _gold)]) {
      box(c, Rect.fromLTWH(x, 163, 20, 15), 2, _fill(col));
      box(c, Rect.fromLTWH(x + 4, 168, 12, 4), 1, _fill(_cream));
    }
    box(c, const Rect.fromLTWH(232, 148, 20, 15), 2, _fill(_leaf));
    box(c, const Rect.fromLTWH(236, 153, 12, 4), 1, _fill(_cream));

    // The shopkeeper.
    const skin = Color(0xFF9A5F3A), hair = Color(0xFF2A1A14);
    final shirt = Path()
      ..moveTo(114, 226)
      ..quadraticBezierTo(114, 182, 148, 178)
      ..lineTo(182, 178)
      ..quadraticBezierTo(216, 182, 216, 226)
      ..close();
    box(
      c,
      const Rect.fromLTWH(155, 160, 20, 26),
      8,
      _fill(const Color(0xFF84502F)),
    );
    c.drawPath(
      shirt,
      _fade(
        const Rect.fromLTWH(114, 178, 102, 48),
        const Color(0xFF3D8A81),
        _teal,
      ),
    );
    c.drawPath(
      Path()
        ..moveTo(152, 178)
        ..lineTo(165, 194)
        ..lineTo(178, 178)
        ..close(),
      _fill(skin),
    );
    c.drawOval(const Rect.fromLTWH(144, 118, 42, 52), _fill(hair));
    c.drawOval(const Rect.fromLTWH(147, 127, 36, 43), _fill(skin));
    c.drawPath(
      Path()
        ..moveTo(146, 142)
        ..quadraticBezierTo(148, 124, 166, 126)
        ..quadraticBezierTo(184, 126, 184, 142)
        ..quadraticBezierTo(176, 132, 160, 134)
        ..quadraticBezierTo(150, 135, 146, 142)
        ..close(),
      _fill(hair),
    );
    for (final x in [157.0, 173.0]) {
      c.drawCircle(Offset(x, 147), 1.9, _fill(hair));
    }
    c.drawArc(
      const Rect.fromLTWH(158, 150, 14, 10),
      0.25,
      math.pi - 0.5,
      false,
      _line(hair, 1.7),
    );

    // The lamp.
    c.drawLine(const Offset(204, 78), const Offset(204, 104), _line(hair, 1.5));
    c.drawCircle(
      const Offset(204, 111),
      18,
      Paint()
        ..color = const Color(0xFFFFF0B8).withValues(alpha: 0.75)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 8),
    );
    c.drawCircle(const Offset(204, 111), 6.5, _fill(const Color(0xFFFFFBE6)));

    // Awning.
    c.drawRect(
      const Rect.fromLTWH(40, 88, 260, 16),
      _fade(
        const Rect.fromLTWH(40, 88, 260, 16),
        Colors.black.withValues(alpha: 0.32),
        Colors.transparent,
      ),
    );
    const stripes = 10;
    const top = 48.0, drop = 82.0;
    for (var i = 0; i < stripes; i++) {
      double at(double left, double right, int k) =>
          left + (right - left) * k / stripes;
      final x0 = at(34, 306, i), x1 = at(34, 306, i + 1);
      final y0 = at(16, 324, i), y1 = at(16, 324, i + 1);
      final color = i.isEven ? _clay : _cream;
      c.drawPath(
        Path()
          ..moveTo(x0, top)
          ..lineTo(x1, top)
          ..lineTo(y1, drop)
          ..arcToPoint(Offset(y0, drop), radius: Radius.circular((y1 - y0) / 2))
          ..close(),
        _fade(
          Rect.fromLTRB(y0, top, y1, drop + 16),
          color,
          Color.lerp(color, _clayDeep, 0.28)!,
        ),
      );
    }
    box(c, const Rect.fromLTWH(30, 44, 280, 7), 3, _fill(_woodDeep));

    // Name board.
    box(c, const Rect.fromLTWH(92, 4, 156, 38), 8, _fill(_woodDeep));
    box(c, const Rect.fromLTWH(95, 7, 150, 32), 6, _fill(_cream));
    text(
      c,
      'Asha Stores',
      const Offset(170, 23),
      size: 17,
      color: _clayDeep,
      weight: FontWeight.w800,
      center: true,
    );

    // Counter.
    const front = Rect.fromLTWH(26, 232, 288, 72);
    c.drawRect(front, _fade(front, _wood, _woodDeep));
    for (var x = 62.0; x < 314; x += 36) {
      c.drawLine(
        Offset(x, 238),
        Offset(x, 304),
        _line(Colors.black.withValues(alpha: 0.18), 1.4),
      );
    }
    box(
      c,
      const Rect.fromLTWH(16, 222, 308, 12),
      4,
      _fade(
        const Rect.fromLTWH(16, 222, 308, 12),
        const Color(0xFFC98A58),
        _wood,
      ),
    );

    // The red book, open on the counter.
    const book = Rect.fromLTWH(196, 198, 92, 26);
    c.drawPath(
      Path()
        ..moveTo(book.left + 8, book.top)
        ..lineTo(book.right - 8, book.top)
        ..lineTo(book.right, book.bottom)
        ..lineTo(book.left, book.bottom)
        ..close(),
      _fill(_clayDeep),
    );
    for (final s in [-1.0, 1.0]) {
      final mid = book.center.dx;
      c.drawPath(
        Path()
          ..moveTo(mid, book.top + 2)
          ..quadraticBezierTo(
            mid + s * 18,
            book.top - 5,
            mid + s * 37,
            book.top + 1,
          )
          ..lineTo(mid + s * 42, book.bottom - 3)
          ..quadraticBezierTo(
            mid + s * 20,
            book.bottom - 9,
            mid,
            book.bottom - 2,
          )
          ..close(),
        _fill(s < 0 ? const Color(0xFFF3E3C8) : _cream),
      );
      for (var k = 0; k < 3; k++) {
        c.drawLine(
          Offset(mid + s * 7, book.top + 6 + k * 5),
          Offset(mid + s * (30 + k * 2), book.top + 3.5 + k * 5),
          _line(
            (k == 1 ? KadaColors.credit : KadaColors.ink).withValues(
              alpha: 0.6,
            ),
            1.3,
          ),
        );
      }
    }
    // Brass scale.
    c.drawLine(
      const Offset(84, 222),
      const Offset(84, 190),
      _line(_goldDeep, 3),
    );
    c.drawLine(const Offset(58, 192), const Offset(110, 192), _line(_gold, 3));
    for (final x in [58.0, 110.0]) {
      c.drawLine(Offset(x, 192), Offset(x - 10, 208), _line(_goldDeep, 1));
      c.drawLine(Offset(x, 192), Offset(x + 10, 208), _line(_goldDeep, 1));
      c.drawArc(
        Rect.fromCenter(center: Offset(x, 208), width: 26, height: 14),
        0,
        math.pi,
        true,
        _fill(_gold),
      );
    }
    box(c, const Rect.fromLTWH(72, 218, 24, 5), 2, _fill(_goldDeep));
  }
}

/// The reminder on the customer's phone, and the money landing in the clay
/// savings pot.
class _ReminderPainter extends _Scene {
  const _ReminderPainter();

  @override
  void paint(Canvas c, Size size) {
    stage(c, floor: 312);

    // Savings pot.
    const pot = Rect.fromLTWH(206, 196, 122, 112);
    final shape = Path()
      ..moveTo(267, 190)
      ..cubicTo(298, 192, 328, 214, 328, 252)
      ..cubicTo(328, 286, 304, 308, 288, 310)
      ..lineTo(246, 310)
      ..cubicTo(230, 308, 206, 286, 206, 252)
      ..cubicTo(206, 214, 236, 192, 267, 190)
      ..close();
    c.drawPath(
      shape,
      Paint()
        ..shader = const RadialGradient(
          center: Alignment(-0.45, -0.5),
          radius: 1.05,
          colors: [Color(0xFFE98757), _clay, _clayDeep],
          stops: [0, 0.5, 1],
        ).createShader(pot),
    );
    c.save();
    c.clipPath(shape);
    for (final (y, col) in [(236.0, _cream), (280.0, _cream)]) {
      c.drawPath(
        Path()
          ..moveTo(200, y)
          ..quadraticBezierTo(267, y + 15, 334, y),
        _line(col.withValues(alpha: 0.85), 2.4),
      );
    }
    for (var i = 0; i < 9; i++) {
      final x = 211 + i * 14.0;
      final y = 258 + 8 * math.sin(math.pi * i / 8);
      c.drawPath(
        Path()
          ..moveTo(x - 5, y)
          ..lineTo(x, y - 7)
          ..lineTo(x + 5, y)
          ..lineTo(x, y + 7)
          ..close(),
        _fill(i.isEven ? _gold : _cream),
      );
    }
    c.restore();
    c.drawOval(
      const Rect.fromLTWH(247, 194, 40, 10),
      _fill(const Color(0xFF3C130A)),
    );

    // Coins from the phone to the pot.
    final trail = Path()
      ..moveTo(176, 96)
      ..cubicTo(226, 44, 268, 84, 267, 190);
    for (final m in trail.computeMetrics()) {
      for (var d = 0.0; d < m.length; d += 11) {
        c.drawPath(
          m.extractPath(d, d + 4),
          _line(const Color(0xFFFFE2A8).withValues(alpha: 0.5), 2),
        );
      }
    }
    coin(c, const Offset(204, 68), 13, turn: -0.35, wide: 0.82);
    coin(c, const Offset(246, 92), 17, turn: 0.2);
    c.save();
    c.clipRect(const Rect.fromLTWH(230, 120, 80, 79));
    coin(c, const Offset(267, 186), 18, turn: 0.1, wide: 0.9);
    c.restore();
    coin(c, const Offset(264, 138), 15, turn: -0.2, wide: 0.62);

    // The phone.
    c.save();
    c.translate(112, 154);
    c.rotate(-0.09);
    const phone = Rect.fromLTWH(-77, -146, 154, 292);
    c.drawRRect(
      RRect.fromRectAndRadius(
        phone.translate(6, 12),
        const Radius.circular(27),
      ),
      Paint()
        ..color = Colors.black.withValues(alpha: 0.4)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 12),
    );
    box(c, phone, 27, _fill(const Color(0xFF0F0B09)));
    box(c, phone.deflate(1), 26, _line(const Color(0xFF75604F), 1.4));
    final screen = RRect.fromRectAndRadius(
      phone.deflate(6),
      const Radius.circular(21),
    );
    c.save();
    c.clipRRect(screen);
    c.drawRect(phone, _fill(const Color(0xFFF1E7DA)));
    c.drawRect(const Rect.fromLTWH(-77, -146, 154, 58), _fill(_leaf));
    box(c, const Rect.fromLTWH(-20, -134, 40, 11), 6, _fill(Colors.black));
    c.drawCircle(const Offset(-54, -104), 10, _fill(_cream));
    text(
      c,
      'A',
      const Offset(-54, -104),
      size: 11,
      color: _clay,
      weight: FontWeight.w800,
      center: true,
    );
    text(
      c,
      'Asha Stores',
      const Offset(-39, -112),
      size: 11.5,
      color: Colors.white,
    );
    // The message.
    box(c, const Rect.fromLTWH(-61, -74, 124, 132), 14, _fill(Colors.white));
    text(
      c,
      'Hello Lakshmi,\na gentle reminder from Asha Stores.',
      const Offset(-51, -65),
      size: 10.5,
      weight: FontWeight.w500,
      width: 106,
      height: 1.4,
    );
    text(
      c,
      '₹1,240.00',
      const Offset(-51, -17),
      size: 19,
      weight: FontWeight.w800,
    );
    box(c, const Rect.fromLTWH(-51, 17, 104, 30), 10, _fill(_leaf));
    text(
      c,
      'Pay by UPI',
      const Offset(1, 32),
      size: 11.5,
      color: Colors.white,
      center: true,
    );
    // The thank you.
    box(
      c,
      const Rect.fromLTWH(-5, 68, 68, 25),
      11,
      _fill(const Color(0xFFCFEFD9)),
    );
    text(
      c,
      'Paid, thanks',
      const Offset(29, 80.5),
      size: 10,
      weight: FontWeight.w600,
      center: true,
    );
    c.restore();
    c.restore();
  }
}

/// A printed bill with its stamp, and the goods it is for.
class _BillPainter extends _Scene {
  const _BillPainter();

  @override
  void paint(Canvas c, Size size) {
    stage(c, floor: 310);

    // Carton behind the bill.
    c.drawPath(
      Path()
        ..moveTo(232, 196)
        ..lineTo(318, 196)
        ..lineTo(318, 306)
        ..lineTo(232, 306)
        ..close(),
      _fade(
        const Rect.fromLTWH(232, 196, 86, 110),
        const Color(0xFFD9A066),
        const Color(0xFFA86A38),
      ),
    );
    c.drawPath(
      Path()
        ..moveTo(232, 196)
        ..lineTo(244, 176)
        ..lineTo(330, 176)
        ..lineTo(318, 196)
        ..close(),
      _fill(const Color(0xFFEBBD86)),
    );
    c.drawPath(
      Path()
        ..moveTo(318, 196)
        ..lineTo(330, 176)
        ..lineTo(330, 286)
        ..lineTo(318, 306)
        ..close(),
      _fill(const Color(0xFF8A5229)),
    );
    c.drawRect(
      const Rect.fromLTWH(268, 196, 15, 110),
      _fill(_cream.withValues(alpha: 0.5)),
    );
    bottle(c, 262, 177, 1.0, _gold);
    bottle(c, 299, 179, 0.86, const Color(0xFFE9A13B));

    // The bill.
    c.save();
    c.translate(124, 152);
    c.rotate(-0.07);
    const w = 196.0, h = 280.0;
    final paper = Path()..moveTo(-w / 2, -h / 2);
    paper.lineTo(w / 2, -h / 2);
    paper.lineTo(w / 2, h / 2);
    const teeth = 14;
    for (var i = teeth; i > 0; i--) {
      final x = -w / 2 + w * i / teeth;
      paper
        ..lineTo(x - w / teeth / 2, h / 2 + 8)
        ..lineTo(x - w / teeth, h / 2);
    }
    paper.close();
    c.drawPath(
      paper.shift(const Offset(5, 12)),
      Paint()
        ..color = Colors.black.withValues(alpha: 0.38)
        ..maskFilter = const MaskFilter.blur(BlurStyle.normal, 11),
    );
    c.drawPath(
      paper,
      _fade(
        const Rect.fromLTWH(-w / 2, -h / 2, w, h),
        Colors.white,
        const Color(0xFFFFF4E2),
      ),
    );
    // Header band.
    c.drawRect(const Rect.fromLTWH(-w / 2, -h / 2, w, 48), _fill(_clay));
    text(
      c,
      'Asha Stores',
      const Offset(-84, -132),
      size: 16,
      color: Colors.white,
      weight: FontWeight.w800,
    );
    text(
      c,
      'Tax invoice',
      const Offset(-84, -112),
      size: 10.5,
      color: const Color(0xFFFFE6DA),
      weight: FontWeight.w600,
    );
    const soft = Color(0xFF6B5B52);
    void row(double y, String a, String b) {
      text(
        c,
        a,
        Offset(-84, y),
        size: 11.5,
        color: soft,
        weight: FontWeight.w500,
      );
      text(c, b, Offset(84, y), size: 11.5, end: true);
    }

    void rule(double y) {
      for (var x = -84.0; x < 84; x += 7) {
        c.drawLine(
          Offset(x, y),
          Offset(x + 3, y),
          _line(KadaColors.ink.withValues(alpha: 0.28), 1.1),
        );
      }
    }

    row(-78, 'Coconut oil × 4', '₹800.00');
    row(-57, 'Bath soap × 5', '₹200.00');
    rule(-32);
    row(-24, 'CGST 9%', '₹90.00');
    row(-3, 'SGST 9%', '₹90.00');
    rule(22);
    text(c, 'Total', const Offset(-84, 34), size: 14, weight: FontWeight.w800);
    text(
      c,
      '₹1,180.00',
      const Offset(84, 29),
      size: 20,
      weight: FontWeight.w800,
      end: true,
    );
    // Barcode.
    var x = -84.0;
    for (final (i, bar) in const [
      2.0,
      1.0,
      3.0,
      1.0,
      1.5,
      2.5,
      1.0,
      2.0,
      1.0,
      3.0,
      1.5,
      1.0,
      2.0,
      1.0,
      2.5,
    ].indexed) {
      c.drawRect(Rect.fromLTWH(x, 78, bar, 34), _fill(KadaColors.ink));
      x += bar + (i.isEven ? 2 : 1.4);
    }
    // Stamp.
    c.save();
    c.translate(52, 94);
    c.rotate(-0.28);
    final ring = _leaf.withValues(alpha: 0.88);
    c.drawCircle(Offset.zero, 32, _line(ring, 2.6));
    c.drawCircle(Offset.zero, 26.5, _line(ring, 1));
    text(
      c,
      'GST',
      const Offset(0, -6),
      size: 17,
      color: ring,
      weight: FontWeight.w900,
      center: true,
    );
    text(
      c,
      'BILL READY',
      const Offset(0, 10),
      size: 7,
      color: ring,
      weight: FontWeight.w800,
      center: true,
    );
    c.restore();
    c.restore();
  }
}
