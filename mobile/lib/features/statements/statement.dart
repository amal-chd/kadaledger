import '../../core/money.dart';
import '../../data/models.dart';

/// A party statement for a period, computed exactly in minor units.
///
/// Balance convention follows the party: for a customer, positive = owes you;
/// for a supplier, positive = you owe them. A "credit" entry (credit given /
/// purchase on credit) raises the balance; a payment lowers it. Reversals are
/// ordinary entries in the opposite direction, so they net out naturally.
class StatementRow {
  const StatementRow(this.entry, this.balanceAfter);
  final Entry entry;
  final Money balanceAfter;
}

class Statement {
  const Statement({
    required this.from,
    required this.to,
    required this.opening,
    required this.rows,
    required this.totalUp,
    required this.totalDown,
  });

  final DateTime? from; // null = from the beginning
  final DateTime to;
  final Money opening;
  final List<StatementRow> rows;
  final Money totalUp; // credit given / purchases
  final Money totalDown; // payments
  Money get closing => opening + totalUp - totalDown;

  /// [entries] in any order. Entries after [to] are ignored; entries before
  /// [from] make up the opening balance.
  static Statement compute(
    List<Entry> entries, {
    DateTime? from,
    required DateTime to,
    required String currency,
  }) {
    final sorted = [...entries]..sort((a, b) => a.date.compareTo(b.date));
    final endExclusive = DateTime(
      to.year,
      to.month,
      to.day,
    ).add(const Duration(days: 1));
    final start = from == null
        ? null
        : DateTime(from.year, from.month, from.day);
    var opening = Money.zero(currency),
        up = Money.zero(currency),
        down = Money.zero(currency);
    final rows = <StatementRow>[];
    var running = Money.zero(currency);
    for (final e in sorted) {
      if (!e.date.isBefore(endExclusive)) continue;
      final delta = e.type == EntryType.credit
          ? e.amount
          : Money(-e.amount.minor, currency);
      if (start != null && e.date.isBefore(start)) {
        opening += delta;
        running = opening;
        continue;
      }
      if (e.type == EntryType.credit) {
        up += e.amount;
      } else {
        down += e.amount;
      }
      running += delta;
      rows.add(StatementRow(e, running));
    }
    return Statement(
      from: start,
      to: to,
      opening: opening,
      rows: rows,
      totalUp: up,
      totalDown: down,
    );
  }
}
