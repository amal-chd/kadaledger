import 'dart:ui' show DisplayFeature, DisplayFeatureType;

import 'package:flutter/material.dart';

/// Material window size classes, the only width breakpoints in the app. They
/// follow the space the window has, so a folded phone, a split-screen tablet
/// and a resized window all land in the right one.
enum WindowSize {
  compact,
  medium,
  expanded,
  large;

  static WindowSize of(BuildContext context) =>
      forWidth(MediaQuery.sizeOf(context).width);

  static WindowSize forWidth(double w) => w < 600
      ? compact
      : w < 840
      ? medium
      : w < 1200
      ? expanded
      : large;

  /// Navigation moves from the bottom bar to the side.
  bool get hasSideNav => this != compact;
}

/// Where an upright fold or hinge crosses the window, if one does.
Rect? verticalFold(BuildContext context) {
  final size = MediaQuery.sizeOf(context);
  for (final DisplayFeature f in MediaQuery.displayFeaturesOf(context)) {
    final fold =
        f.type == DisplayFeatureType.fold || f.type == DisplayFeatureType.hinge;
    if (fold && f.bounds.top <= 0 && f.bounds.bottom >= size.height) {
      return f.bounds;
    }
  }
  return null;
}

/// Keeps a single column readable on wide windows.
class PageWidth extends StatelessWidget {
  const PageWidth({super.key, required this.child, this.max = 720});
  final Widget child;
  final double max;

  @override
  Widget build(BuildContext context) => ColoredBox(
    color: Theme.of(context).colorScheme.surface,
    child: Align(
      alignment: Alignment.topCenter,
      child: ConstrainedBox(
        constraints: BoxConstraints(maxWidth: max),
        child: child,
      ),
    ),
  );
}

/// Two columns side by side when there is room, one after the other when not.
class TwoColumns extends StatelessWidget {
  const TwoColumns({
    super.key,
    required this.first,
    required this.second,
    this.breakAt = 760,
  });
  final List<Widget> first;
  final List<Widget> second;
  final double breakAt;

  @override
  Widget build(BuildContext context) => LayoutBuilder(
    builder: (_, box) {
      if (box.maxWidth < breakAt || second.isEmpty) {
        return Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [...first, ...second],
        );
      }
      Widget column(List<Widget> c) => Expanded(
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: c,
        ),
      );
      return Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [column(first), column(second)],
      );
    },
  );
}

/// Pages slide on phones. Beside a side bar only the page changes, so it fades
/// and the bar appears to stay where it is.
class AdaptiveTransitions extends PageTransitionsBuilder {
  const AdaptiveTransitions(this.phone);
  final PageTransitionsBuilder phone;

  @override
  Duration get transitionDuration => phone.transitionDuration;

  @override
  DelegatedTransitionBuilder? get delegatedTransition =>
      (context, animation, secondary, snapshot, child) =>
          WindowSize.of(context).hasSideNav
          ? child
          : phone.delegatedTransition?.call(
              context,
              animation,
              secondary,
              snapshot,
              child,
            );

  @override
  Widget buildTransitions<T>(
    PageRoute<T> route,
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
    Widget child,
  ) => WindowSize.of(context).hasSideNav
      ? FadeTransition(
          opacity: CurvedAnimation(
            parent: animation,
            curve: const Interval(0, 0.5, curve: Curves.easeOut),
          ),
          child: child,
        )
      : phone.buildTransitions(
          route,
          context,
          animation,
          secondaryAnimation,
          child,
        );
}
