import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../../app/theme.dart';

/// Numeric PIN entry (4–6 digits) with dots, a keypad and an explicit OK.
/// [onSubmit] returns an error message to show, or null on success.
class PinPad extends StatefulWidget {
  const PinPad({
    super.key,
    required this.title,
    this.subtitle,
    required this.onSubmit,
    this.leading,
    this.footer,
    this.enabled = true,
  });

  final String title;
  final String? subtitle;
  final Future<String?> Function(String pin) onSubmit;
  final Widget? leading;
  final Widget? footer;
  final bool enabled;

  @override
  State<PinPad> createState() => _PinPadState();
}

class _PinPadState extends State<PinPad> {
  String _pin = '';
  String? _error;
  bool _busy = false;

  void _tap(String d) {
    if (_busy || !widget.enabled || _pin.length >= 6) return;
    HapticFeedback.selectionClick();
    setState(() {
      _pin += d;
      _error = null;
    });
  }

  void _back() {
    if (_busy || _pin.isEmpty) return;
    setState(() => _pin = _pin.substring(0, _pin.length - 1));
  }

  Future<void> _submit() async {
    if (_busy || _pin.length < 4) return;
    setState(() => _busy = true);
    final err = await widget.onSubmit(_pin);
    if (!mounted) return;
    setState(() {
      _busy = false;
      _pin = '';
      _error = err;
    });
    if (err != null) HapticFeedback.heavyImpact();
  }

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    Widget key(
      String label, {
      VoidCallback? onTap,
      Widget? child,
      String? semantics,
      Key? k,
    }) => Semantics(
      button: true,
      label: semantics ?? label,
      child: InkWell(
        key: k,
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Container(
          width: 74,
          height: 74,
          margin: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
          decoration: label.isEmpty
              ? null
              : BoxDecoration(
                  color: t.colorScheme.field,
                  shape: BoxShape.circle,
                ),
          child: Center(
            child:
                child ??
                Text(
                  label,
                  style: t.textTheme.headlineMedium?.copyWith(
                    fontWeight: FontWeight.w600,
                  ),
                ),
          ),
        ),
      ),
    );

    return Column(
      mainAxisSize: MainAxisSize.min,
      children: [
        ?widget.leading,
        Text(
          widget.title,
          style: t.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w800),
          textAlign: TextAlign.center,
        ),
        if (widget.subtitle != null) ...[
          const SizedBox(height: Space.xs),
          Text(
            widget.subtitle!,
            style: t.textTheme.bodyMedium?.copyWith(
              color: t.colorScheme.onSurfaceVariant,
            ),
            textAlign: TextAlign.center,
          ),
        ],
        const SizedBox(height: Space.xl),
        Semantics(
          label: '${_pin.length} digits entered',
          child: Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (var i = 0; i < 6; i++)
                AnimatedContainer(
                  duration: const Duration(milliseconds: 120),
                  margin: const EdgeInsets.symmetric(horizontal: 7),
                  width: 14,
                  height: 14,
                  decoration: BoxDecoration(
                    shape: BoxShape.circle,
                    color: i < _pin.length
                        ? t.colorScheme.primary
                        : Colors.transparent,
                    border: Border.all(
                      color: i < 4 || i < _pin.length
                          ? t.colorScheme.outline
                          : t.colorScheme.outlineVariant,
                      width: 1.5,
                    ),
                  ),
                ),
            ],
          ),
        ),
        SizedBox(
          height: 40,
          child: Center(
            child: _busy
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2),
                  )
                : Text(
                    _error ?? '',
                    key: const Key('pin.error'),
                    style: TextStyle(
                      color: t.colorScheme.error,
                      fontWeight: FontWeight.w600,
                    ),
                    textAlign: TextAlign.center,
                  ),
          ),
        ),
        for (final row in const [
          ['1', '2', '3'],
          ['4', '5', '6'],
          ['7', '8', '9'],
        ])
          Row(
            mainAxisAlignment: MainAxisAlignment.center,
            children: [
              for (final d in row)
                key(d, onTap: () => _tap(d), k: Key('pin.$d')),
            ],
          ),
        Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            key(
              '',
              onTap: _back,
              semantics: 'Delete',
              child: const Icon(Icons.backspace_outlined),
            ),
            key('0', onTap: () => _tap('0'), k: const Key('pin.0')),
            key(
              '',
              k: const Key('pin.ok'),
              onTap: _pin.length >= 4 ? _submit : null,
              semantics: 'OK',
              child: Icon(
                Icons.check_circle_rounded,
                size: 40,
                color: _pin.length >= 4
                    ? t.colorScheme.primary
                    : t.colorScheme.outlineVariant,
              ),
            ),
          ],
        ),
        ?widget.footer,
      ],
    );
  }
}
