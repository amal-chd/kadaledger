import 'package:flutter/cupertino.dart' show CupertinoPageTransitionsBuilder;
import 'package:flutter/foundation.dart';
import 'package:flutter/material.dart';

import '../core/adaptive.dart';

/// Design tokens. Colours meet WCAG AA contrast for text on their surfaces.
class KadaColors {
  static const brand = Color(0xFFB84A22); // terracotta, AA on paper and white
  static const brandDark = Color(0xFFEF9470);
  static const credit = Color(0xFFBF2B2B); // "you gave": money owed to you
  static const creditDark = Color(0xFFFF9A8E);
  static const payment = Color(0xFF14744A); // "you got"
  static const paymentDark = Color(0xFF7FE3AE);
  static const warning = Color(0xFF9A5200);

  /// The page behind the panels, and the panels themselves.
  static const paper = Color(0xFFF6F2EE);
  static const paperDark = Color(0xFF120E0C);
  static const panel = Color(0xFFFFFFFF);
  static const panelDark = Color(0xFF1E1815);

  /// Deep warm ink: balance cards in both themes, strong controls in light.
  static const ink = Color(0xFF231813);
}

class Space {
  static const xs = 4.0, s = 8.0, m = 12.0, l = 16.0, xl = 24.0, xxl = 32.0;
}

class Corner {
  static const control = 16.0, panel = 18.0, hero = 22.0;
}

extension LedgerColors on ColorScheme {
  bool get _dark => brightness == Brightness.dark;
  Color get creditColor => _dark ? KadaColors.creditDark : KadaColors.credit;
  Color get paymentColor => _dark ? KadaColors.paymentDark : KadaColors.payment;

  /// Amber for "you owe" / "due soon" text.
  Color get warningColor =>
      _dark ? const Color(0xFFFBBF24) : KadaColors.warning;

  /// Text on a [creditColor] or [paymentColor] fill; those go pale in the dark.
  Color get onLedger => _dark ? KadaColors.ink : Colors.white;

  Color get panel => _dark ? KadaColors.panelDark : KadaColors.panel;

  /// Selected chips, segments and floating buttons: ink on paper, paper on ink.
  Color get strong => _dark ? const Color(0xFFF3E8E2) : KadaColors.ink;
  Color get onStrong => _dark ? KadaColors.ink : Colors.white;

  /// Quiet fill for fields and tracks. Works on the page and on panels.
  Color get field => onSurface.withValues(alpha: _dark ? 0.08 : 0.05);
  Color get hairline => onSurface.withValues(alpha: _dark ? 0.10 : 0.08);
}

ThemeData buildTheme(Brightness b) {
  final light = b == Brightness.light;
  final scheme = ColorScheme.fromSeed(
    seedColor: KadaColors.brand,
    brightness: b,
    primary: light ? KadaColors.brand : KadaColors.brandDark,
    surface: light ? KadaColors.paper : KadaColors.paperDark,
  );
  final base = ThemeData(
    useMaterial3: true,
    colorScheme: scheme,
    brightness: b,
  );
  // ThemeData.textTheme carries no font sizes until Theme.of localises it, so
  // component styles built here must start from the sized geometry.
  // Material's tracking (0.1–0.5) is tuned for Roboto; on iOS the system font
  // already has optical tracking, so the extra spacing looks stretched.
  final apple =
      defaultTargetPlatform == TargetPlatform.iOS ||
      defaultTargetPlatform == TargetPlatform.macOS;
  final textTheme = apple ? _untracked(base.textTheme) : base.textTheme;
  final text = base.typography
      .geometryThemeFor(ScriptCategory.englishLike)
      .merge(textTheme);

  // Chips need a solid fill: a see-through one picks up the chip's own canvas
  // and fades out on sheets.
  final chipFill = WidgetStateProperty.resolveWith(
    (s) => s.contains(WidgetState.selected)
        ? scheme.strong
        : light
        ? const Color(0xFFEAE5E0)
        : const Color(0xFF3A312C),
  );
  final onPicked = WidgetStateColor.resolveWith(
    (s) => s.contains(WidgetState.selected)
        ? scheme.onStrong
        : s.contains(WidgetState.disabled)
        ? scheme.onSurface.withValues(alpha: 0.38)
        : scheme.onSurface,
  );
  final controlShape = RoundedRectangleBorder(
    borderRadius: BorderRadius.circular(Corner.control),
  );
  OutlineInputBorder fieldBorder([BorderSide side = BorderSide.none]) =>
      OutlineInputBorder(
        borderRadius: BorderRadius.circular(Corner.control),
        borderSide: side,
      );

  return base.copyWith(
    // Dropdown menus draw on the canvas colour.
    canvasColor: light ? Colors.white : const Color(0xFF2A221E),
    textTheme: textTheme,
    primaryTextTheme: apple
        ? _untracked(base.primaryTextTheme)
        : base.primaryTextTheme,
    scaffoldBackgroundColor: scheme.surface,
    pageTransitionsTheme: const PageTransitionsTheme(
      builders: {
        TargetPlatform.android: AdaptiveTransitions(
          FadeForwardsPageTransitionsBuilder(),
        ),
        TargetPlatform.iOS: AdaptiveTransitions(
          CupertinoPageTransitionsBuilder(),
        ),
        TargetPlatform.macOS: AdaptiveTransitions(
          CupertinoPageTransitionsBuilder(),
        ),
      },
    ),
    appBarTheme: AppBarTheme(
      backgroundColor: scheme.surface,
      surfaceTintColor: Colors.transparent,
      foregroundColor: scheme.onSurface,
      elevation: 0,
      scrolledUnderElevation: 0,
      centerTitle: false,
      titleTextStyle: text.titleLarge?.copyWith(
        fontSize: 20,
        fontWeight: FontWeight.w700,
        letterSpacing: -0.3,
        color: scheme.onSurface,
      ),
    ),
    cardTheme: CardThemeData(
      elevation: 0,
      margin: EdgeInsets.zero,
      color: scheme.panel,
      surfaceTintColor: Colors.transparent,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Corner.panel),
        side: light ? BorderSide.none : BorderSide(color: scheme.hairline),
      ),
    ),
    listTileTheme: ListTileThemeData(
      minVerticalPadding: 10,
      minTileHeight: 62,
      // The row whose record is open beside the list.
      selectedColor: scheme.onSurface,
      selectedTileColor: scheme.primary.withValues(alpha: light ? 0.09 : 0.16),
      leadingAndTrailingTextStyle: text.titleMedium?.copyWith(
        color: scheme.onSurface,
      ),
      iconColor: scheme.onSurfaceVariant,
      titleTextStyle: text.bodyLarge?.copyWith(
        color: scheme.onSurface,
        fontWeight: FontWeight.w500,
      ),
      subtitleTextStyle: text.bodyMedium?.copyWith(
        color: scheme.onSurfaceVariant,
      ),
    ),
    dividerTheme: DividerThemeData(
      color: scheme.hairline,
      thickness: 1,
      space: 1,
    ),
    popupMenuTheme: PopupMenuThemeData(
      color: light ? Colors.white : const Color(0xFF2A221E),
      surfaceTintColor: Colors.transparent,
      elevation: 12,
      shadowColor: Colors.black.withValues(alpha: 0.3),
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(18)),
    ),
    dialogTheme: DialogThemeData(
      backgroundColor: light ? Colors.white : const Color(0xFF2A221E),
      surfaceTintColor: Colors.transparent,
      // Full-width buttons would otherwise stretch a dialog across a tablet.
      constraints: const BoxConstraints(minWidth: 280, maxWidth: 480),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(Corner.hero),
      ),
      titleTextStyle: text.titleLarge?.copyWith(
        fontWeight: FontWeight.w700,
        letterSpacing: -0.3,
        color: scheme.onSurface,
      ),
    ),
    snackBarTheme: SnackBarThemeData(
      behavior: SnackBarBehavior.floating,
      backgroundColor: scheme.strong,
      contentTextStyle: text.bodyMedium?.copyWith(
        color: scheme.onStrong,
        fontWeight: FontWeight.w500,
      ),
      shape: controlShape,
    ),
    inputDecorationTheme: InputDecorationTheme(
      filled: true,
      fillColor: scheme.field,
      // Filled + underline keeps the floating label inside the box; a plain
      // outline border would float it onto the (invisible) top edge.
      border: _InsideLabelBorder(fieldBorder()),
      enabledBorder: _InsideLabelBorder(fieldBorder()),
      disabledBorder: _InsideLabelBorder(fieldBorder()),
      focusedBorder: _InsideLabelBorder(
        fieldBorder(BorderSide(color: scheme.primary, width: 1.8)),
      ),
      errorBorder: _InsideLabelBorder(
        fieldBorder(BorderSide(color: scheme.error, width: 1.4)),
      ),
      focusedErrorBorder: _InsideLabelBorder(
        fieldBorder(BorderSide(color: scheme.error, width: 1.8)),
      ),
      contentPadding: const EdgeInsets.fromLTRB(16, 11, 16, 11),
    ),
    searchBarTheme: SearchBarThemeData(
      elevation: const WidgetStatePropertyAll(0),
      backgroundColor: WidgetStatePropertyAll(scheme.field),
      overlayColor: const WidgetStatePropertyAll(Colors.transparent),
      constraints: const BoxConstraints(minHeight: 50),
      padding: const WidgetStatePropertyAll(
        EdgeInsets.symmetric(horizontal: 14),
      ),
      shape: WidgetStatePropertyAll(controlShape),
      hintStyle: WidgetStatePropertyAll(
        text.bodyLarge?.copyWith(color: scheme.onSurfaceVariant),
      ),
    ),
    filledButtonTheme: FilledButtonThemeData(
      style: FilledButton.styleFrom(
        minimumSize: const Size.fromHeight(54),
        shape: controlShape,
        textStyle: const TextStyle(fontSize: 16, fontWeight: FontWeight.w700),
      ),
    ),
    outlinedButtonTheme: OutlinedButtonThemeData(
      style: OutlinedButton.styleFrom(
        minimumSize: const Size.fromHeight(50),
        foregroundColor: scheme.onSurface,
        side: BorderSide(color: scheme.outlineVariant),
        shape: controlShape,
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    textButtonTheme: TextButtonThemeData(
      style: TextButton.styleFrom(
        textStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600),
      ),
    ),
    floatingActionButtonTheme: FloatingActionButtonThemeData(
      backgroundColor: scheme.strong,
      foregroundColor: scheme.onStrong,
      elevation: 6,
      highlightElevation: 2,
      shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(20)),
      extendedTextStyle: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w700,
      ),
    ),
    chipTheme: base.chipTheme.copyWith(
      color: chipFill,
      labelStyle: TextStyle(
        color: onPicked,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
      secondaryLabelStyle: TextStyle(
        color: onPicked,
        fontSize: 14,
        fontWeight: FontWeight.w600,
      ),
      // The fill already shows the choice; a check would shift the row.
      showCheckmark: false,
      side: BorderSide.none,
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 8),
      shape: const StadiumBorder(),
    ),
    tabBarTheme: TabBarThemeData(
      dividerColor: Colors.transparent,
      indicatorSize: TabBarIndicatorSize.tab,
      labelColor: scheme.onSurface,
      unselectedLabelColor: scheme.onSurfaceVariant,
      labelStyle: const TextStyle(fontSize: 15, fontWeight: FontWeight.w700),
      unselectedLabelStyle: const TextStyle(
        fontSize: 15,
        fontWeight: FontWeight.w600,
      ),
      indicator: BoxDecoration(
        color: light ? Colors.white : const Color(0xFF5C4E46),
        borderRadius: BorderRadius.circular(13),
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: 0.08),
            blurRadius: 8,
            offset: const Offset(0, 2),
          ),
        ],
      ),
    ),
    progressIndicatorTheme: ProgressIndicatorThemeData(
      color: scheme.primary,
      linearTrackColor: scheme.field,
    ),
  );
}

/// A rounded outline that still reports "not an outline" to the decorator, so
/// the floating label sits inside the field instead of cutting the border.
class _InsideLabelBorder extends InputBorder {
  _InsideLabelBorder(this.inner) : super(borderSide: inner.borderSide);
  final OutlineInputBorder inner;

  @override
  bool get isOutline => false;
  @override
  EdgeInsetsGeometry get dimensions => EdgeInsets.zero;
  @override
  InputBorder copyWith({BorderSide? borderSide}) =>
      _InsideLabelBorder(inner.copyWith(borderSide: borderSide));
  @override
  ShapeBorder scale(double t) => _InsideLabelBorder(inner.scale(t));
  @override
  ShapeBorder? lerpFrom(ShapeBorder? a, double t) => a is _InsideLabelBorder
      ? _InsideLabelBorder(inner.lerpFrom(a.inner, t)! as OutlineInputBorder)
      : super.lerpFrom(a, t);
  @override
  ShapeBorder? lerpTo(ShapeBorder? b, double t) => b is _InsideLabelBorder
      ? _InsideLabelBorder(inner.lerpTo(b.inner, t)! as OutlineInputBorder)
      : super.lerpTo(b, t);
  @override
  Path getInnerPath(Rect rect, {TextDirection? textDirection}) =>
      inner.getInnerPath(rect, textDirection: textDirection);
  @override
  Path getOuterPath(Rect rect, {TextDirection? textDirection}) =>
      inner.getOuterPath(rect, textDirection: textDirection);
  @override
  void paint(
    Canvas canvas,
    Rect rect, {
    double? gapStart,
    double gapExtent = 0,
    double gapPercentage = 0,
    TextDirection? textDirection,
  }) => inner.paint(canvas, rect, textDirection: textDirection);

  @override
  bool operator ==(Object other) =>
      other is _InsideLabelBorder && other.inner == inner;
  @override
  int get hashCode => inner.hashCode;
}

TextTheme _untracked(TextTheme t) {
  // A hair tighter than zero: rows read as one word, not spaced letters.
  TextStyle? z(TextStyle? s) => s?.copyWith(letterSpacing: -0.2);
  return t.copyWith(
    displayLarge: z(t.displayLarge),
    displayMedium: z(t.displayMedium),
    displaySmall: z(t.displaySmall),
    headlineLarge: z(t.headlineLarge),
    headlineMedium: z(t.headlineMedium),
    headlineSmall: z(t.headlineSmall),
    titleLarge: z(t.titleLarge),
    titleMedium: z(t.titleMedium),
    titleSmall: z(t.titleSmall),
    bodyLarge: z(t.bodyLarge),
    bodyMedium: z(t.bodyMedium),
    bodySmall: z(t.bodySmall),
    labelLarge: z(t.labelLarge),
    labelMedium: z(t.labelMedium),
    labelSmall: z(t.labelSmall),
  );
}
