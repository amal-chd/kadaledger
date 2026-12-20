import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../../app/theme.dart';
import '../adaptive.dart';

/// Opens a record beside the list when there is a pane for it, else as a page.
void openRecord(BuildContext context, String path) {
  final pane = RecordPane._find(context);
  if (pane != null && pane.split) {
    pane.open(path);
  } else {
    context.push(path);
  }
}

/// Leaves a record that no longer exists.
void closeRecord(BuildContext context) {
  final pane = RecordPane._find(context);
  if (pane != null && pane.split) {
    pane.close();
  } else {
    context.pop();
  }
}

/// What the pane beside a list is showing.
class RecordPane extends InheritedWidget {
  const RecordPane._({
    required this.split,
    required this.shown,
    required this.open,
    required this.close,
    required this.offer,
    required super.child,
  });
  final bool split;
  final String? shown;
  final ValueChanged<String> open;
  final VoidCallback close;

  /// The list's first record, shown until the person picks one. Null when the
  /// list has no records at all, which then needs no second pane.
  final void Function(String root, String? path) offer;

  static RecordPane? _find(BuildContext context) =>
      context.getInheritedWidgetOfExactType<RecordPane>();

  /// Whether [path] is the record on show, to mark its row in the list.
  static bool isShown(BuildContext context, String path) {
    final p = context.dependOnInheritedWidgetOfExactType<RecordPane>();
    return p != null && p.split && p.shown == path;
  }

  /// Call from a list's build with its first record, or null if it has none.
  static void suggest(BuildContext context, String root, String? path) =>
      _find(context)?.offer(root, path);

  @override
  bool updateShouldNotify(RecordPane old) =>
      old.split != split || old.shown != shown;
}

/// A list with the chosen record beside it where the window allows, split at
/// the fold on a foldable. On a phone it is just the list.
class ListDetail extends StatefulWidget {
  const ListDetail({
    super.key,
    required this.root,
    required this.list,
    required this.detail,
    required this.emptyIcon,
    required this.emptyText,
  });

  /// Which kind of record this list holds, e.g. `/customers`. Each kind keeps
  /// its own choice, so switching tabs and back does not lose it.
  final String root;
  final Widget list;
  final Widget Function(String path) detail;
  final IconData emptyIcon;
  final String emptyText;

  @override
  State<ListDetail> createState() => _ListDetailState();
}

class _ListDetailState extends State<ListDetail> {
  final _picked = <String, String>{};
  final _first = <String, String>{};
  final _gone = <String>{};
  final _empty = <String>{};
  bool _split = false;

  String? get _shown => _picked[widget.root] ?? _first[widget.root];

  static String _rootOf(String path) => '/${path.split('/')[1]}';

  void _offer(String root, String? path) {
    if (path == null ? _empty.contains(root) : _gone.contains(path)) return;
    // A record already on show stays put when the order changes.
    if (path != null && !_empty.contains(root) && _first[root] != null) return;
    // Lists call this while building.
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted) return;
      setState(() {
        if (path == null) {
          _empty.add(root);
          _first.remove(root);
          _picked.remove(root);
        } else {
          _empty.remove(root);
          _first[root] = path;
        }
      });
    });
  }

  void _close() => setState(() {
    final path = _shown;
    if (path == null) return;
    _gone.add(path);
    _picked.remove(widget.root);
    if (_gone.contains(_first[widget.root])) _first.remove(widget.root);
  });

  /// Folding the device keeps the record in front of the person.
  void _foldedAway(String path) {
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (!mounted || _split) return;
      _picked.remove(_rootOf(path));
      context.push(path);
    });
  }

  @override
  Widget build(BuildContext context) {
    final onScreen =
        TickerMode.valuesOf(context).enabled &&
        (ModalRoute.of(context)?.isCurrent ?? true);
    return LayoutBuilder(
      builder: (context, box) {
        final w = box.maxWidth;
        final fold = verticalFold(context);
        final left = fold == null
            ? 0.0
            : fold.left - (MediaQuery.sizeOf(context).width - w);
        final atFold = fold != null && left >= 260 && w - left >= 260;
        // A phone on its side is wide enough but far too short for two panes.
        // Large text needs more room before it can share.
        final text = MediaQuery.textScalerOf(context).scale(10) / 10;
        final roomy =
            w >= 700 * text.clamp(1.0, 1.6) &&
            MediaQuery.sizeOf(context).height >= 480;
        final split = (atFold || roomy) && !_empty.contains(widget.root);
        final picked = _picked[widget.root];
        if (_split && !split && picked != null && onScreen) _foldedAway(picked);
        _split = split;
        final shown = _shown;
        final still = MediaQuery.disableAnimationsOf(context);
        return RecordPane._(
          split: split,
          shown: shown,
          open: (p) => setState(() {
            _gone.remove(p);
            _picked[_rootOf(p)] = p;
          }),
          close: _close,
          offer: _offer,
          child: Row(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              SizedBox(
                key: const ValueKey('list'),
                width: !split
                    ? w
                    : atFold
                    ? left
                    : (w * 0.4).clamp(330.0, 420.0),
                child: widget.list,
              ),
              if (split) ...[
                if (atFold && fold.width > 1)
                  SizedBox(width: fold.width)
                else
                  VerticalDivider(
                    width: 1,
                    color: Theme.of(context).colorScheme.hairline,
                  ),
                Expanded(
                  child: AnimatedSwitcher(
                    duration: still
                        ? Duration.zero
                        : const Duration(milliseconds: 180),
                    child: shown == null
                        ? _Nothing(
                            key: const ValueKey('none'),
                            icon: widget.emptyIcon,
                            text: widget.emptyText,
                          )
                        : PageWidth(
                            key: ValueKey(shown),
                            max: 760,
                            child: widget.detail(shown),
                          ),
                  ),
                ),
              ],
            ],
          ),
        );
      },
    );
  }
}

class _Nothing extends StatelessWidget {
  const _Nothing({super.key, required this.icon, required this.text});
  final IconData icon;
  final String text;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(Space.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Icon(icon, size: 40, color: t.colorScheme.onSurfaceVariant),
            const SizedBox(height: Space.m),
            Text(
              text,
              textAlign: TextAlign.center,
              style: t.textTheme.bodyLarge?.copyWith(
                color: t.colorScheme.onSurfaceVariant,
              ),
            ),
          ],
        ),
      ),
    );
  }
}
