import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/theme.dart';
import '../money.dart';

const _tabular = [FontFeature.tabularFigures()];

/// The app's signature surface: a deep ink card ruled like a ledger page, with
/// a warm light in the corner. One per screen, for the number that matters.
class InkHero extends StatelessWidget {
  const InkHero({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(Space.xl),
  });
  final Widget child;
  final EdgeInsetsGeometry padding;

  static const muted = Color(0xB8FFFFFF);
  static const credit = KadaColors.creditDark;
  static const payment = KadaColors.paymentDark;
  static const warning = Color(0xFFFFC46B);

  @override
  Widget build(BuildContext context) {
    final shape = BorderRadius.circular(Corner.hero);
    final t = Theme.of(context);
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: shape,
        boxShadow: [
          BoxShadow(
            color: KadaColors.ink.withValues(alpha: 0.12),
            blurRadius: 14,
            offset: const Offset(0, 5),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: shape,
        child: LedgerPaper(
          child: Material(
            type: MaterialType.transparency,
            textStyle: t.textTheme.bodyMedium?.copyWith(color: Colors.white),
            child: IconTheme.merge(
              data: const IconThemeData(color: Colors.white),
              child: Padding(padding: padding, child: child),
            ),
          ),
        ),
      ),
    );
  }
}

/// The ruled ink surface itself, for full-bleed use.
class LedgerPaper extends StatelessWidget {
  const LedgerPaper({super.key, required this.child, this.reach = 300});
  final Widget child;

  /// How far the corner light spreads.
  final double reach;

  @override
  Widget build(BuildContext context) =>
      CustomPaint(painter: _PaperPainter(reach), child: child);
}

class _PaperPainter extends CustomPainter {
  const _PaperPainter(this.reach);
  final double reach;

  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    canvas.drawRect(
      rect,
      Paint()
        ..shader = const LinearGradient(
          begin: Alignment.topLeft,
          end: Alignment.bottomRight,
          colors: [Color(0xFF34231B), Color(0xFF1C130F)],
        ).createShader(rect),
    );
    canvas.drawRect(
      rect,
      Paint()
        ..shader = RadialGradient(
          center: const Alignment(1.05, -1.1),
          // A fixed reach, so short cards glow like tall ones.
          radius: reach / size.shortestSide,
          colors: [
            const Color(0xFFD9622F).withValues(alpha: 0.55),
            const Color(0xFFD9622F).withValues(alpha: 0),
          ],
        ).createShader(rect),
    );
    final rule = Paint()
      ..color = Colors.white.withValues(alpha: 0.035)
      ..strokeWidth = 1;
    for (var y = 28.0; y < size.height; y += 28) {
      canvas.drawLine(Offset(0, y), Offset(size.width, y), rule);
    }
  }

  @override
  bool shouldRepaint(_PaperPainter old) => old.reach != reach;
}

/// An amount with aligned digits and quieter decimals, so the figure that
/// matters is read first. [hidden] masks it for privacy at the counter.
class MoneyText extends StatelessWidget {
  const MoneyText(
    this.money, {
    super.key,
    this.style,
    this.color,
    this.signed = false,
    this.hidden = false,
    this.prefix = '',
  });
  final Money money;
  final TextStyle? style;
  final Color? color;
  final bool signed;
  final bool hidden;
  final String prefix;

  @override
  Widget build(BuildContext context) {
    final base = (style ?? DefaultTextStyle.of(context).style).copyWith(
      color: color,
      fontFeatures: _tabular,
    );
    if (hidden) {
      return Semantics(
        label: 'Amount hidden',
        excludeSemantics: true,
        child: Text('••••••', style: base),
      );
    }
    final full = '$prefix${money.format(signed: signed)}';
    final dot = full.lastIndexOf('.');
    final split = dot > 0 && RegExp(r'^\.\d+$').hasMatch(full.substring(dot));
    if (!split) return Text(full, style: base, maxLines: 1);
    final c = base.color ?? DefaultTextStyle.of(context).style.color;
    return Text.rich(
      TextSpan(
        text: full.substring(0, dot),
        children: [
          TextSpan(
            text: full.substring(dot),
            style: TextStyle(
              fontSize: (base.fontSize ?? 14) >= 28
                  ? base.fontSize! * 0.62
                  : null,
              color: c?.withValues(alpha: 0.85),
            ),
          ),
        ],
      ),
      style: base,
      maxLines: 1,
    );
  }
}

/// The big figure inside an [InkHero]. Shrinks rather than wraps.
class HeroAmount extends StatelessWidget {
  const HeroAmount(
    this.money, {
    super.key,
    this.color = Colors.white,
    this.hidden = false,
    this.signed = false,
    this.size = 42,
  });
  final Money money;
  final Color color;
  final bool hidden;
  final bool signed;
  final double size;

  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: Alignment.centerLeft,
    child: MoneyText(
      money,
      hidden: hidden,
      signed: signed,
      color: color,
      style: Theme.of(context).textTheme.displaySmall?.copyWith(
        fontSize: size,
        height: 1.15,
        fontWeight: FontWeight.w700,
        letterSpacing: -1.2,
      ),
    ),
  );
}

/// Two or three small figures along the bottom of an [InkHero].
class HeroFigures extends StatelessWidget {
  const HeroFigures(this.items, {super.key, this.dense = false});

  /// Label and amount tighter together, for short cards.
  final bool dense;
  final List<(String label, Widget value)> items;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Container(
      padding: EdgeInsets.symmetric(vertical: dense ? 9 : 14),
      decoration: BoxDecoration(
        color: Colors.white.withValues(alpha: 0.07),
        borderRadius: BorderRadius.circular(18),
      ),
      child: IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            for (final (i, (label, value)) in items.indexed) ...[
              if (i > 0)
                VerticalDivider(
                  width: 1,
                  color: Colors.white.withValues(alpha: 0.12),
                ),
              Expanded(
                child: Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        label,
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: t.labelMedium?.copyWith(color: InkHero.muted),
                      ),
                      SizedBox(height: dense ? 0 : 3),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: DefaultTextStyle.merge(
                          style: t.titleMedium?.copyWith(
                            color: Colors.white,
                            fontWeight: FontWeight.w700,
                          ),
                          child: value,
                        ),
                      ),
                    ],
                  ),
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

/// Small translucent label on ink ("3 entries today", "Overdue 6 days").
class HeroPill extends StatelessWidget {
  const HeroPill(this.text, {super.key, this.icon, this.color = Colors.white});
  final String text;
  final IconData? icon;
  final Color color;

  @override
  Widget build(BuildContext context) => Container(
    padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
    decoration: BoxDecoration(
      color: color.withValues(alpha: 0.13),
      borderRadius: BorderRadius.circular(99),
    ),
    child: Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        if (icon != null) ...[
          Icon(icon, size: 14, color: color),
          const SizedBox(width: 5),
        ],
        Flexible(
          child: Text(
            text,
            style: TextStyle(
              color: color,
              fontSize: 12.5,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
      ],
    ),
  );
}

/// A round action with its label below, as in banking apps.
class RoundAction extends StatelessWidget {
  const RoundAction({
    super.key,
    required this.icon,
    required this.label,
    required this.onTap,
    this.color,
    this.onInk = false,
    this.dense = false,
  });
  final IconData icon;
  final String label;
  final VoidCallback? onTap;
  final Color? color;
  final bool onInk;

  /// Smaller circle and tighter label, for heroes that also carry a balance.
  final bool dense;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final fg = onInk ? Colors.white : (color ?? s.onSurface);
    final text = onInk ? Colors.white : s.onSurface;
    return Opacity(
      opacity: onTap == null ? 0.4 : 1,
      child: Semantics(
        button: true,
        enabled: onTap != null,
        label: label,
        excludeSemantics: true,
        child: InkWell(
          onTap: onTap,
          borderRadius: BorderRadius.circular(20),
          child: Padding(
            padding: EdgeInsets.symmetric(vertical: dense ? 4 : 6),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                // Not Ink: that paints on a distant Material and is left
                // behind when the list above it changes height.
                Container(
                  width: dense ? 40 : (onInk ? 46 : 56),
                  height: dense ? 40 : (onInk ? 46 : 56),
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: onInk
                        ? Colors.white.withValues(alpha: 0.13)
                        : s.panel,
                  ),
                  child: Icon(
                    icon,
                    color: fg,
                    size: dense ? 19 : (onInk ? 21 : 24),
                  ),
                ),
                SizedBox(height: dense ? 5 : 7),
                FittedBox(
                  fit: BoxFit.scaleDown,
                  child: Text(
                    label,
                    maxLines: 1,
                    style: t.textTheme.labelMedium?.copyWith(
                      color: text,
                      fontWeight: FontWeight.w600,
                    ),
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// A soft coloured square holding an icon, for list leading slots.
class IconTile extends StatelessWidget {
  const IconTile(this.icon, {super.key, this.color, this.size = 40});
  final IconData icon;
  final Color? color;
  final double size;

  @override
  Widget build(BuildContext context) {
    final c = color ?? Theme.of(context).colorScheme.onSurface;
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: c.withValues(alpha: 0.10),
        borderRadius: BorderRadius.circular(size * 0.32),
      ),
      child: Icon(icon, color: c, size: size * 0.52),
    );
  }
}

/// Rows grouped on one rounded surface with inset hairlines between them.
class Panel extends StatelessWidget {
  const Panel({
    super.key,
    required this.children,
    this.indent = 68,
    this.margin = const EdgeInsets.symmetric(horizontal: Space.l),
  });
  final List<Widget> children;
  final double indent;
  final EdgeInsetsGeometry margin;

  @override
  Widget build(BuildContext context) => Padding(
    padding: margin,
    child: Card(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          for (final (i, c) in children.indexed) ...[
            if (i > 0) Divider(height: 1, indent: indent),
            c,
          ],
        ],
      ),
    ),
  );
}

/// One row of a [Panel] that is built lazily (long lists). Rounds the outer
/// corners of the first and last rows.
class PanelRow extends StatelessWidget {
  const PanelRow({
    super.key,
    required this.index,
    required this.count,
    required this.child,
    this.indent = 72,
  });
  final int index;
  final int count;
  final double indent;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    const r = Radius.circular(Corner.panel);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.l),
      child: Material(
        color: Theme.of(context).colorScheme.panel,
        clipBehavior: Clip.antiAlias,
        borderRadius: BorderRadius.vertical(
          top: index == 0 ? r : Radius.zero,
          bottom: index == count - 1 ? r : Radius.zero,
        ),
        child: Column(
          children: [
            child,
            if (index < count - 1) Divider(height: 1, indent: indent),
          ],
        ),
      ),
    );
  }
}

/// Large title for the five main tabs.
AppBar mainAppBar(
  BuildContext context,
  String title, {
  List<Widget>? actions,
  PreferredSizeWidget? bottom,
}) {
  final t = Theme.of(context);
  return AppBar(
    toolbarHeight: 64,
    automaticallyImplyLeading: false,
    title: Text(
      title,
      style: t.textTheme.headlineMedium?.copyWith(
        fontSize: 30,
        fontWeight: FontWeight.w800,
        letterSpacing: -0.9,
        color: t.colorScheme.onSurface,
      ),
    ),
    actions: actions,
    bottom: bottom,
  );
}

/// Two-way switch under a main title, drawn as a sliding pill.
class PillTabs extends StatelessWidget implements PreferredSizeWidget {
  const PillTabs(this.tabs, {super.key});
  final List<Widget> tabs;

  @override
  Size get preferredSize => const Size.fromHeight(60);

  @override
  Widget build(BuildContext context) => Container(
    height: 48,
    margin: const EdgeInsets.fromLTRB(Space.l, Space.xs, Space.l, Space.s),
    padding: const EdgeInsets.all(4),
    decoration: BoxDecoration(
      color: Theme.of(context).colorScheme.field,
      borderRadius: BorderRadius.circular(17),
    ),
    // The pill has a fixed height, so its labels stop growing early.
    child: MediaQuery.withClampedTextScaling(
      maxScaleFactor: 1.3,
      child: TabBar(tabs: tabs, splashBorderRadius: BorderRadius.circular(13)),
    ),
  );
}

/// One choice out of a few, drawn as a sliding pill to match [PillTabs].
class PillSegments<T> extends StatelessWidget {
  const PillSegments({
    super.key,
    required this.options,
    required this.selected,
    required this.onChanged,
    this.accent,
  });
  final List<({T value, String label, IconData? icon})> options;
  final T selected;

  /// Null while the form is saving.
  final ValueChanged<T>? onChanged;

  /// Colours the chosen option's icon and text, e.g. credit red.
  final Color? accent;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final index = options.indexWhere((o) => o.value == selected);
    final still = MediaQuery.disableAnimationsOf(context);
    final n = options.length;
    return Container(
      height: 50,
      padding: const EdgeInsets.all(4),
      decoration: BoxDecoration(
        color: s.field,
        borderRadius: BorderRadius.circular(17),
      ),
      child: Stack(
        children: [
          if (index >= 0)
            AnimatedAlign(
              duration: still
                  ? Duration.zero
                  : const Duration(milliseconds: 220),
              curve: Curves.easeOutCubic,
              alignment: AlignmentDirectional(
                n == 1 ? 0 : -1 + 2 * index / (n - 1),
                0,
              ),
              child: FractionallySizedBox(
                widthFactor: 1 / n,
                heightFactor: 1,
                child: DecoratedBox(
                  decoration: t.tabBarTheme.indicator ?? const BoxDecoration(),
                ),
              ),
            ),
          Row(
            children: [
              for (final o in options)
                Expanded(
                  child: _PillOption(
                    label: o.label,
                    icon: o.icon,
                    selected: o.value == selected,
                    accent: accent,
                    onTap: onChanged == null
                        ? null
                        : () {
                            if (o.value == selected) return;
                            HapticFeedback.selectionClick();
                            onChanged!(o.value);
                          },
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _PillOption extends StatelessWidget {
  const _PillOption({
    required this.label,
    required this.icon,
    required this.selected,
    required this.accent,
    required this.onTap,
  });
  final String label;
  final IconData? icon;
  final bool selected;
  final Color? accent;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final color = selected ? (accent ?? s.onSurface) : s.onSurfaceVariant;
    return Semantics(
      button: true,
      selected: selected,
      inMutuallyExclusiveGroup: true,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTap: onTap,
        child: Center(
          child: Padding(
            padding: const EdgeInsets.symmetric(horizontal: Space.s),
            child: FittedBox(
              fit: BoxFit.scaleDown,
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  if (icon != null) ...[
                    Icon(icon, size: 18, color: color),
                    const SizedBox(width: 6),
                  ],
                  Text(
                    label,
                    maxLines: 1,
                    softWrap: false,
                    style: TextStyle(
                      color: color,
                      fontSize: 14.5,
                      fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

/// Paired daily bars: credit given beside money collected.
class DayBars extends StatelessWidget {
  const DayBars({super.key, required this.days, this.height = 112});
  final List<({String label, int credit, int payment, bool now})> days;
  final double height;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final s = t.colorScheme;
    final max = days.fold<int>(
      1,
      (m, d) => [m, d.credit, d.payment].reduce((a, b) => a > b ? a : b),
    );
    final still = MediaQuery.disableAnimationsOf(context);
    // Zero shows only the track; tiny amounts stay visible.
    Widget bar(int v, Color c, double w) => Container(
      width: w,
      height: height,
      alignment: Alignment.bottomCenter,
      decoration: BoxDecoration(
        color: s.field,
        borderRadius: BorderRadius.circular(w),
      ),
      child: TweenAnimationBuilder<double>(
        tween: Tween(begin: still ? null : 0, end: v / max),
        duration: still ? Duration.zero : const Duration(milliseconds: 550),
        curve: Curves.easeOutCubic,
        builder: (_, f, _) => Container(
          width: w,
          height: v <= 0 ? 0 : (height * f).clamp(w, height),
          decoration: BoxDecoration(
            color: c,
            borderRadius: BorderRadius.circular(w),
          ),
        ),
      ),
    );
    return Row(
      children: [
        for (final d in days)
          Expanded(
            child: LayoutBuilder(
              builder: (_, box) {
                final w = ((box.maxWidth - 8) / 2).clamp(3.0, 9.0);
                return Column(
                  children: [
                    Row(
                      mainAxisAlignment: MainAxisAlignment.center,
                      children: [
                        bar(d.credit, s.creditColor, w),
                        const SizedBox(width: 3),
                        bar(d.payment, s.paymentColor, w),
                      ],
                    ),
                    const SizedBox(height: 8),
                    Text(
                      d.label,
                      maxLines: 1,
                      softWrap: false,
                      overflow: TextOverflow.visible,
                      style: t.textTheme.labelSmall?.copyWith(
                        color: d.now ? s.onSurface : s.onSurfaceVariant,
                        fontWeight: d.now ? FontWeight.w800 : FontWeight.w500,
                      ),
                    ),
                  ],
                );
              },
            ),
          ),
      ],
    );
  }
}

/// Coloured dot and label for a chart.
class LegendDot extends StatelessWidget {
  const LegendDot(this.label, this.color, {super.key});
  final String label;
  final Color color;

  @override
  Widget build(BuildContext context) => Row(
    mainAxisSize: MainAxisSize.min,
    children: [
      Container(
        width: 8,
        height: 8,
        decoration: BoxDecoration(color: color, shape: BoxShape.circle),
      ),
      const SizedBox(width: 6),
      Text(
        label,
        style: Theme.of(context).textTheme.labelMedium?.copyWith(
          color: Theme.of(context).colorScheme.onSurfaceVariant,
        ),
      ),
    ],
  );
}
