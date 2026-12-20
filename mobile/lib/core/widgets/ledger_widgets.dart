import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

import '../../app/theme.dart';
import '../../data/models.dart';
import '../money.dart';
import 'premium.dart';

class CustomerAvatar extends StatelessWidget {
  const CustomerAvatar({
    super.key,
    required this.name,
    required this.initials,
    this.size = 44,
  });
  final String name;
  final String initials;
  final double size;

  @override
  Widget build(BuildContext context) {
    const palette = [
      Color(0xFFC4532B),
      Color(0xFF2563EB),
      Color(0xFF0F766E),
      Color(0xFF7C3AED),
      Color(0xFFB45309),
      Color(0xFFBE185D),
    ];
    final base =
        palette[name.codeUnits.fold<int>(0, (a, b) => a + b) % palette.length];
    // The deep hues are unreadable on a dark panel: lift them.
    final color = Theme.of(context).brightness == Brightness.dark
        ? Color.lerp(base, Colors.white, 0.45)!
        : base;
    return ExcludeSemantics(
      child: CircleAvatar(
        radius: size / 2,
        backgroundColor: color.withValues(alpha: 0.14),
        child: Text(
          initials,
          style: TextStyle(
            color: color,
            fontWeight: FontWeight.w700,
            fontSize: size * 0.36,
          ),
        ),
      ),
    );
  }
}

/// Name, phone and avatar at the top of a party's [InkHero].
class PartyHeading extends StatelessWidget {
  const PartyHeading({
    super.key,
    required this.name,
    required this.initials,
    required this.phone,
  });
  final String name;
  final String initials;
  final String? phone;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context).textTheme;
    return Row(
      children: [
        ExcludeSemantics(
          child: CircleAvatar(
            radius: 23,
            backgroundColor: Colors.white.withValues(alpha: 0.14),
            child: Text(
              initials,
              style: const TextStyle(
                color: Colors.white,
                fontSize: 16,
                fontWeight: FontWeight.w700,
              ),
            ),
          ),
        ),
        const SizedBox(width: Space.m),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                name,
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: t.titleMedium?.copyWith(
                  color: Colors.white,
                  fontWeight: FontWeight.w700,
                ),
              ),
              Text(
                phone ?? 'No phone number',
                style: t.bodyMedium?.copyWith(color: InkHero.muted),
              ),
            ],
          ),
        ),
      ],
    );
  }
}

/// Balance with Khata semantics: positive = to collect, negative = advance.
class BalanceText extends StatelessWidget {
  const BalanceText(
    this.balance, {
    super.key,
    this.style,
    this.showLabel = true,
  });
  final Money balance;
  final TextStyle? style;
  final bool showLabel;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    final color = balance.isPositive
        ? s.creditColor
        : balance.isNegative
        ? s.paymentColor
        : s.onSurfaceVariant;
    final label = balance.isPositive
        ? 'To collect'
        : balance.isNegative
        ? 'Advance'
        : 'Settled';
    return TrailingPair(
      children: [
        MoneyText(
          balance.abs(),
          color: color,
          style: (style ?? Theme.of(context).textTheme.titleMedium)?.copyWith(
            fontWeight: FontWeight.w700,
          ),
        ),
        if (showLabel)
          Text(
            label,
            style: Theme.of(
              context,
            ).textTheme.labelSmall?.copyWith(color: s.onSurfaceVariant),
          ),
      ],
    );
  }
}

/// A figure and its caption at the end of a row. List rows give that slot a
/// fixed height, so very large text shrinks to fit instead of spilling over.
class TrailingPair extends StatelessWidget {
  const TrailingPair({super.key, required this.children});
  final List<Widget> children;

  @override
  Widget build(BuildContext context) => FittedBox(
    fit: BoxFit.scaleDown,
    alignment: AlignmentDirectional.centerEnd,
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.end,
      mainAxisSize: MainAxisSize.min,
      children: children,
    ),
  );
}

class EntryTile extends StatelessWidget {
  const EntryTile({
    super.key,
    required this.entry,
    this.showCustomer = true,
    this.showDay = false,
    this.hideAmount = false,
    this.onTap,
  });
  final Entry entry;
  final bool showCustomer;

  /// Prefix the time with the day for entries not from today. Use it where
  /// the list has no day headers.
  final bool showDay;
  final bool hideAmount;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    final isCredit = entry.type == EntryType.credit;
    final color = isCredit
        ? t.colorScheme.creditColor
        : t.colorScheme.paymentColor;
    final title = showCustomer
        ? entry.customerName
        : (entry.description ?? entry.typeLabel);
    final subtitleParts = [
      if (showCustomer) entry.description ?? entry.typeLabel,
      showDay ? entryWhen(entry.date) : DateFormat.jm().format(entry.date),
      if (entry.isInvoice) 'Invoice',
      if (entry.isReversed) 'Undone',
      if (entry.isReversal) 'Reversal',
    ];
    final muted = entry.isReversed || entry.isReversal;
    return Semantics(
      label:
          '${entry.typeLabel}, ${entry.amount.format()}, $title${entry.isReversed ? ', undone' : ''}',
      child: ListTile(
        onTap: onTap,
        contentPadding: const EdgeInsets.symmetric(
          horizontal: Space.l,
          vertical: 2,
        ),
        leading: showCustomer
            ? _EntryAvatar(entry: entry, color: color)
            : IconTile(
                isCredit ? Icons.north_east_rounded : Icons.south_west_rounded,
                color: color,
              ),
        title: Text(
          title,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
          style: const TextStyle(fontWeight: FontWeight.w600),
        ),
        subtitle: Text(
          subtitleParts.join(' · '),
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        trailing: MoneyText(
          entry.amount,
          hidden: hideAmount,
          prefix: isCredit ? '' : '+',
          color: muted ? t.colorScheme.onSurfaceVariant : color,
          style: t.textTheme.titleMedium?.copyWith(
            fontWeight: FontWeight.w700,
            decoration: entry.isReversed ? TextDecoration.lineThrough : null,
          ),
        ),
      ),
    );
  }
}

/// The customer, with a small arrow showing which way the money went.
class _EntryAvatar extends StatelessWidget {
  const _EntryAvatar({required this.entry, required this.color});
  final Entry entry;
  final Color color;

  @override
  Widget build(BuildContext context) {
    final s = Theme.of(context).colorScheme;
    return SizedBox(
      width: 44,
      height: 42,
      child: Stack(
        children: [
          CustomerAvatar(
            name: entry.customerName,
            initials: Customer(
              id: '',
              name: entry.customerName,
              balance: entry.amount,
            ).initials,
            size: 40,
          ),
          Positioned(
            right: 0,
            bottom: 0,
            child: Container(
              width: 19,
              height: 19,
              decoration: BoxDecoration(
                color: color,
                shape: BoxShape.circle,
                border: Border.all(color: s.panel, width: 2),
              ),
              child: Icon(
                entry.type == EntryType.credit
                    ? Icons.north_east_rounded
                    : Icons.south_west_rounded,
                size: 10,
                color: s.panel,
              ),
            ),
          ),
        ],
      ),
    );
  }
}

/// "Today", "Yesterday", or a full date — for grouping entry lists.
String dayLabel(DateTime d) {
  final now = DateTime.now();
  final today = DateTime(now.year, now.month, now.day);
  final day = DateTime(d.year, d.month, d.day);
  final diff = today.difference(day).inDays;
  if (diff == 0) return 'Today';
  if (diff == 1) return 'Yesterday';
  return d.year == now.year
      ? DateFormat.MMMEd().format(d)
      : DateFormat.yMMMEd().format(d);
}

/// "9:06 am" today, "Yesterday 9:06 am", then "10 Dec" (with the year when
/// it differs), for entry lists without day headers.
String entryWhen(DateTime d) {
  final day = dayLabel(d);
  if (day == 'Today') return DateFormat.jm().format(d);
  if (day == 'Yesterday') return 'Yesterday ${DateFormat.jm().format(d)}';
  return d.year == DateTime.now().year
      ? DateFormat.MMMd().format(d)
      : DateFormat.yMMMd().format(d);
}

/// Groups entries (already sorted newest first) under day headers.
List<Widget> groupedEntries(
  List<Entry> entries, {
  required bool showCustomer,
  void Function(Entry)? onTap,
}) {
  final out = <Widget>[];
  var i = 0;
  while (i < entries.length) {
    final label = dayLabel(entries[i].date);
    final day = <Widget>[];
    while (i < entries.length && dayLabel(entries[i].date) == label) {
      final e = entries[i++];
      day.add(
        EntryTile(
          entry: e,
          showCustomer: showCustomer,
          onTap: onTap == null ? null : () => onTap(e),
        ),
      );
    }
    out
      ..add(SectionHeader(label, quiet: true))
      ..add(Panel(children: day));
  }
  return out;
}

class SectionHeader extends StatelessWidget {
  const SectionHeader(
    this.text, {
    super.key,
    this.trailing,
    this.quiet = false,
    this.inset = Space.l + 4,
  });
  final String text;
  final Widget? trailing;

  /// Day and count headings inside a list, below a real section title.
  final bool quiet;

  /// Side margin. Small where the list already pads its children.
  final double inset;

  @override
  Widget build(BuildContext context) {
    final t = Theme.of(context);
    return Padding(
      padding: EdgeInsets.fromLTRB(
        inset,
        quiet ? Space.l : Space.xl,
        inset,
        Space.s,
      ),
      child: LayoutBuilder(
        builder: (_, box) => Row(
          children: [
            Expanded(
              child: Semantics(
                header: true,
                child: Text(
                  text,
                  style: quiet
                      ? t.textTheme.labelLarge?.copyWith(
                          color: t.colorScheme.onSurfaceVariant,
                          fontWeight: FontWeight.w600,
                        )
                      : t.textTheme.titleMedium?.copyWith(
                          fontSize: 18,
                          fontWeight: FontWeight.w700,
                          letterSpacing: -0.3,
                        ),
                ),
              ),
            ),
            if (trailing != null)
              ConstrainedBox(
                constraints: BoxConstraints(maxWidth: box.maxWidth * 0.6),
                child: FittedBox(fit: BoxFit.scaleDown, child: trailing),
              ),
          ],
        ),
      ),
    );
  }
}
