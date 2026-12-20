import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../app/theme.dart';
import '../api_client.dart';

/// Shimmer-free skeleton rows (cheap, accessible, respects reduce-motion).
class SkeletonList extends StatelessWidget {
  const SkeletonList({super.key, this.rows = 6, this.header = false});
  final int rows;
  final bool header;

  @override
  Widget build(BuildContext context) {
    final c = Theme.of(context).colorScheme.field;
    Widget bar(double w, double h) => Container(
      width: w,
      height: h,
      decoration: BoxDecoration(
        color: c,
        borderRadius: BorderRadius.circular(8),
      ),
    );
    return Semantics(
      label: 'Loading',
      child: ListView(
        physics: const NeverScrollableScrollPhysics(),
        padding: const EdgeInsets.all(Space.l),
        children: [
          if (header) ...[
            Container(
              height: 172,
              decoration: BoxDecoration(
                color: c,
                borderRadius: BorderRadius.circular(Corner.hero),
              ),
            ),
            const SizedBox(height: Space.xl),
          ],
          for (var i = 0; i < rows; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: Space.l),
              child: Row(
                children: [
                  Container(
                    width: 44,
                    height: 44,
                    decoration: BoxDecoration(color: c, shape: BoxShape.circle),
                  ),
                  const SizedBox(width: Space.m),
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        bar(140, 14),
                        const SizedBox(height: 8),
                        bar(90, 12),
                      ],
                    ),
                  ),
                  bar(70, 16),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.error, required this.onRetry});
  final Object error;
  final VoidCallback onRetry;

  @override
  Widget build(BuildContext context) {
    final offline = error is ApiException && (error as ApiException).retryable;
    return _Centered(
      icon: offline ? Icons.cloud_off_rounded : Icons.error_outline_rounded,
      title: offline ? "Can't reach Kada Ledger" : 'Something went wrong',
      body: error is ApiException ? error.toString() : 'Please try again.',
      action: FilledButton.tonalIcon(
        onPressed: onRetry,
        icon: const Icon(Icons.refresh_rounded),
        label: const Text('Try again'),
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    required this.body,
    this.action,
  });
  final IconData icon;
  final String title;
  final String body;
  final Widget? action;

  @override
  Widget build(BuildContext context) =>
      _Centered(icon: icon, title: title, body: body, action: action);
}

class _Centered extends StatelessWidget {
  const _Centered({
    required this.icon,
    required this.title,
    required this.body,
    this.action,
  });
  final IconData icon;
  final String title;
  final String body;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Center(
      child: SingleChildScrollView(
        padding: const EdgeInsets.all(Space.xxl),
        child: ConstrainedBox(
          constraints: const BoxConstraints(maxWidth: 400),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: [
              Container(
                padding: const EdgeInsets.all(22),
                decoration: BoxDecoration(
                  color: t.colorScheme.primary.withValues(alpha: 0.1),
                  borderRadius: BorderRadius.circular(26),
                ),
                child: Icon(icon, size: 34, color: t.colorScheme.primary),
              ),
              const SizedBox(height: Space.l),
              Text(
                title,
                style: t.textTheme.titleLarge?.copyWith(
                  fontWeight: FontWeight.w700,
                  letterSpacing: -0.3,
                ),
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: Space.s),
              Text(
                body,
                style: t.textTheme.bodyMedium?.copyWith(
                  color: t.colorScheme.onSurfaceVariant,
                ),
                textAlign: TextAlign.center,
              ),
              if (action != null) ...[
                const SizedBox(height: Space.xl),
                action!,
              ],
            ],
          ),
        ),
      ),
    );
  }
}

/// Renders an AsyncValue with consistent loading / error / data handling.
class AsyncBody<T> extends StatelessWidget {
  const AsyncBody({
    super.key,
    required this.value,
    required this.data,
    required this.onRetry,
    this.loading,
  });
  final AsyncValue<T> value;
  final Widget Function(T data) data;
  final VoidCallback onRetry;
  final Widget? loading;

  @override
  Widget build(BuildContext context) {
    // Keep showing data while refreshing; show errors only when there's nothing to show.
    if (value.hasValue) return data(value.requireValue);
    if (value.hasError) {
      return ErrorState(error: value.error!, onRetry: onRetry);
    }
    return loading ?? const SkeletonList();
  }
}

void showSnack(BuildContext context, String message, {bool error = false}) {
  final scheme = Theme.of(context).colorScheme;
  final messenger = ScaffoldMessenger.of(context);
  messenger.hideCurrentSnackBar();
  messenger.showSnackBar(
    SnackBar(
      content: Row(
        children: [
          Icon(
            error ? Icons.error_outline_rounded : Icons.check_circle_rounded,
            size: 20,
            color: error ? scheme.onError : scheme.onStrong,
          ),
          const SizedBox(width: Space.m),
          Expanded(
            child: Text(
              message,
              style: error ? TextStyle(color: scheme.onError) : null,
            ),
          ),
        ],
      ),
      backgroundColor: error ? scheme.error : null,
    ),
  );
}
