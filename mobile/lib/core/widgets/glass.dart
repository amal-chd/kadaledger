import 'dart:ui' show ImageFilter;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

/// Liquid glass surface (iOS 26 style): strong blur of what's behind, a
/// translucent tint, a bright top rim and a soft shadow. Use it for chrome that
/// floats over content (tab bar, sheets), not for content itself.
class Glass extends StatelessWidget {
  const Glass({
    super.key,
    required this.child,
    this.radius = 28,
    this.padding,
    this.tint,
    this.opacity,
  });

  final Widget child;
  final double radius;
  final EdgeInsetsGeometry? padding;
  final Color? tint;

  /// How solid the tint is. Defaults suit thin chrome (tab bar); sheets that
  /// hold forms pass more so text stays crisp over the dimmed page.
  final double? opacity;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    // With "Increase contrast" on, use an opaque surface instead of see-through glass.
    final reduce = MediaQuery.maybeHighContrastOf(context) ?? false;
    final base = tint ?? (dark ? const Color(0xFF231C18) : Colors.white);
    final glass = base.withValues(alpha: opacity ?? (dark ? 0.62 : 0.70));
    final shape = BorderRadius.circular(radius);
    final surface = DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: shape,
        // A gradient replaces `color` rather than painting over it, so the
        // sheen below is blended into the tint.
        color: reduce ? base : null,
        border: Border.all(
          color: dark
              ? Colors.white.withValues(alpha: 0.10)
              : Colors.white.withValues(alpha: 0.75),
          width: 0.8,
        ),
        gradient: reduce
            ? null
            : LinearGradient(
                begin: Alignment.topCenter,
                end: Alignment.bottomCenter,
                colors: [
                  Color.alphaBlend(
                    Colors.white.withValues(alpha: dark ? 0.06 : 0.35),
                    glass,
                  ),
                  glass,
                ],
              ),
      ),
      child: Padding(padding: padding ?? EdgeInsets.zero, child: child),
    );
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: shape,
        boxShadow: [
          BoxShadow(
            color: Colors.black.withValues(alpha: dark ? 0.45 : 0.10),
            blurRadius: 30,
            offset: const Offset(0, 10),
          ),
        ],
      ),
      child: ClipRRect(
        borderRadius: shape,
        child: reduce
            ? surface
            : BackdropFilter(
                filter: ImageFilter.blur(sigmaX: 24, sigmaY: 24),
                child: surface,
              ),
      ),
    );
  }
}

/// A bottom sheet on liquid glass. Same options as [showModalBottomSheet]
/// that the app uses; the drag handle is drawn on the glass.
Future<T?> showGlassSheet<T>({
  required BuildContext context,
  required WidgetBuilder builder,
  bool isScrollControlled = false,
  bool useSafeArea = false,
  bool showDragHandle = true,
}) {
  final window = MediaQuery.sizeOf(context);
  // With room to spare, a card in the middle beats a strip along the bottom.
  if (window.width >= 600 && window.height >= 600) {
    return showDialog<T>(
      context: context,
      barrierColor: Colors.black.withValues(alpha: 0.32),
      builder: (ctx) => Dialog(
        backgroundColor: Colors.transparent,
        elevation: 0,
        insetPadding: const EdgeInsets.all(24),
        constraints: const BoxConstraints(maxWidth: 520),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 520),
          child: _SheetSurface(
            handle: false,
            child: Padding(
              padding: const EdgeInsets.only(top: 18),
              child: Builder(builder: builder),
            ),
          ),
        ),
      ),
    );
  }
  return showModalBottomSheet<T>(
    context: context,
    // Above the floating tab bar: the tab's own navigator sits under it.
    useRootNavigator: true,
    isScrollControlled: isScrollControlled,
    useSafeArea: useSafeArea,
    backgroundColor: Colors.transparent,
    elevation: 0,
    barrierColor: Colors.black.withValues(alpha: 0.28),
    builder: (ctx) => Padding(
      padding: const EdgeInsets.fromLTRB(8, 0, 8, 8),
      child: _SheetSurface(handle: showDragHandle, child: builder(ctx)),
    ),
  );
}

class _SheetSurface extends StatelessWidget {
  const _SheetSurface({required this.handle, required this.child});
  final bool handle;
  final Widget child;

  @override
  Widget build(BuildContext context) => Glass(
    radius: 32,
    opacity: 0.94,
    tint: Theme.of(context).brightness == Brightness.dark
        ? const Color(0xFF1E1815)
        : const Color(0xFFFDFCFB),
    child: Material(
      type: MaterialType.transparency,
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (handle)
            Center(
              child: Container(
                margin: const EdgeInsets.only(top: 10, bottom: 6),
                width: 40,
                height: 5,
                decoration: BoxDecoration(
                  color: Theme.of(
                    context,
                  ).colorScheme.onSurface.withValues(alpha: 0.22),
                  borderRadius: BorderRadius.circular(3),
                ),
              ),
            ),
          Flexible(child: child),
        ],
      ),
    ),
  );
}

/// Floating glass tab bar. Put it in `Scaffold.bottomNavigationBar` with
/// `extendBody: true` so lists scroll underneath it.
class GlassTabBar extends StatelessWidget {
  const GlassTabBar({
    super.key,
    required this.selectedIndex,
    required this.onSelected,
    required this.items,
  });

  final int selectedIndex;
  final ValueChanged<int> onSelected;
  final List<GlassTab> items;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final bottom = MediaQuery.paddingOf(context).bottom;
    return Padding(
      padding: EdgeInsets.fromLTRB(12, 0, 12, bottom > 0 ? bottom : 12),
      child: Glass(
        radius: 30,
        padding: const EdgeInsets.all(6),
        // Labels stay on one line; the bar never grows past the thumb's reach.
        child: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.2,
          child: Row(
            children: [
              for (var i = 0; i < items.length; i++)
                Expanded(
                  child: _TabButton(
                    tab: items[i],
                    selected: i == selectedIndex,
                    onTap: () {
                      if (i != selectedIndex) HapticFeedback.selectionClick();
                      onSelected(i);
                    },
                    scheme: scheme,
                  ),
                ),
            ],
          ),
        ),
      ),
    );
  }
}

class GlassTab {
  const GlassTab({
    this.key,
    required this.icon,
    required this.selectedIcon,
    required this.label,
  });
  final Key? key;
  final IconData icon;
  final IconData selectedIcon;
  final String label;
}

class _TabButton extends StatelessWidget {
  const _TabButton({
    required this.tab,
    required this.selected,
    required this.onTap,
    required this.scheme,
  });
  final GlassTab tab;
  final bool selected;
  final VoidCallback onTap;
  final ColorScheme scheme;

  @override
  Widget build(BuildContext context) {
    final color = selected
        ? scheme.primary
        : scheme.onSurface.withValues(alpha: 0.72);
    return Semantics(
      key: tab.key,
      button: true,
      selected: selected,
      label: tab.label,
      excludeSemantics: true,
      child: InkWell(
        onTap: onTap,
        borderRadius: BorderRadius.circular(24),
        child: AnimatedContainer(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          height: 54,
          decoration: BoxDecoration(
            color: selected
                ? scheme.primary.withValues(alpha: 0.13)
                : Colors.transparent,
            borderRadius: BorderRadius.circular(24),
          ),
          child: Column(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              Icon(
                selected ? tab.selectedIcon : tab.icon,
                size: 23,
                color: color,
              ),
              const SizedBox(height: 2),
              Text(
                tab.label,
                maxLines: 1,
                overflow: TextOverflow.fade,
                softWrap: false,
                style: TextStyle(
                  fontSize: 11,
                  fontWeight: selected ? FontWeight.w700 : FontWeight.w600,
                  color: color,
                ),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Lifts a floating action button clear of the floating [GlassTabBar].
///
/// The home shell uses `extendBody`, so a screen inside it gets the tab bar's
/// height as bottom `MediaQuery` padding. A screen's own `Scaffold` hides that
/// padding from its FAB slot and places the button against the screen edge,
/// underneath the bar. This reads the padding the screen's Scaffold was given
/// and lifts the button by it. Outside the shell it adds nothing.
class AboveTabBar extends StatelessWidget {
  const AboveTabBar({super.key, required this.child});
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final host = context.findAncestorStateOfType<ScaffoldState>()?.context;
    final outer = host == null ? null : MediaQuery.maybeOf(host);
    final lift = outer == null
        ? 0.0
        : outer.padding.bottom - outer.viewPadding.bottom;
    return Padding(
      padding: EdgeInsets.only(bottom: lift > 0 ? lift : 0),
      child: child,
    );
  }
}
