import 'package:intl/intl.dart';

/// Money as integer minor units (paise, cents, fils). Never a double.
///
/// The API still returns most amounts as JSON numbers in major units; those
/// are converted through their exact decimal text, never by multiplying a
/// double. `amountMinor` strings are used when the API provides them.
class Money implements Comparable<Money> {
  const Money(this.minor, this.currency);

  final int minor;
  final String currency;

  static Money zero(String currency) => Money(0, currency);

  /// ISO-4217 minor-unit digits from CLDR data (JPY 0, INR 2, KWD 3).
  static int decimalsFor(String currency) {
    try {
      return NumberFormat.simpleCurrency(name: currency).decimalDigits ?? 2;
    } catch (_) {
      return 2;
    }
  }

  /// From an API value: an integer-string of minor units, or a JSON number
  /// in major units (rounded half-even to the currency's precision).
  static Money fromApi(Object? major, String currency, {Object? minor}) {
    if (minor is String && RegExp(r'^-?\d+$').hasMatch(minor)) {
      return Money(int.parse(minor), currency);
    }
    if (major == null) return Money(0, currency);
    final text = major is num
        ? _numToPlainString(major)
        : major.toString().trim();
    return Money(
      _decimalToMinor(text, decimalsFor(currency), rounding: true) ?? 0,
      currency,
    );
  }

  /// Strict parse of user input ("1250", "1250.5"). No separators, no signs,
  /// no excess precision. Returns null if invalid.
  static Money? tryParseInput(String input, String currency) {
    final text = input.trim();
    if (text.isEmpty || !RegExp(r'^\d+(\.\d*)?$|^\.\d+$').hasMatch(text)) {
      return null;
    }
    final minor = _decimalToMinor(text, decimalsFor(currency), rounding: false);
    return minor == null ? null : Money(minor, currency);
  }

  /// Exact decimal string ("1250.50"), as sent to the API.
  String toDecimalString() {
    final d = decimalsFor(currency);
    final negative = minor < 0;
    var digits = minor.abs().toString();
    if (d == 0) return '${negative ? '-' : ''}$digits';
    digits = digits.padLeft(d + 1, '0');
    final cut = digits.length - d;
    return '${negative ? '-' : ''}${digits.substring(0, cut)}.${digits.substring(cut)}';
  }

  /// Localised display, e.g. ₹1,250.50 (en_IN groups lakhs: ₹1,76,585.00).
  String format({String? locale, bool signed = false, bool compact = false}) {
    final d = decimalsFor(currency);
    final f = compact
        ? NumberFormat.compactSimpleCurrency(
            locale: locale,
            name: currency,
            decimalDigits: d == 0 ? 0 : 1,
          )
        : NumberFormat.simpleCurrency(
            locale: locale,
            name: currency,
            decimalDigits: d,
          );
    // Display only: the double is built from the exact decimal text.
    final value = double.parse(toDecimalString()).abs();
    final s = f.format(value);
    if (minor < 0) return '-$s';
    if (signed && minor > 0) return '+$s';
    return s;
  }

  bool get isZero => minor == 0;
  bool get isPositive => minor > 0;
  bool get isNegative => minor < 0;
  Money abs() => Money(minor.abs(), currency);
  Money operator +(Money o) => Money(minor + _same(o).minor, currency);
  Money operator -(Money o) => Money(minor - _same(o).minor, currency);

  Money _same(Money o) {
    if (o.currency != currency) {
      throw ArgumentError('Currency mismatch: $currency vs ${o.currency}');
    }
    return o;
  }

  bool operator >(Money o) => minor > _same(o).minor;
  bool operator <(Money o) => minor < _same(o).minor;
  bool operator >=(Money o) => minor >= _same(o).minor;
  bool operator <=(Money o) => minor <= _same(o).minor;

  @override
  int compareTo(Money other) => minor.compareTo(_same(other).minor);
  @override
  bool operator ==(Object other) =>
      other is Money && other.minor == minor && other.currency == currency;
  @override
  int get hashCode => Object.hash(minor, currency);
  @override
  String toString() => '$currency ${toDecimalString()}';
}

String _numToPlainString(num n) {
  if (n is int) return n.toString();
  final s = n
      .toString(); // shortest round-trip text, e.g. 250.5, 0.30000000000000004
  if (!s.contains('e') && !s.contains('E')) return s;
  return n.toStringAsFixed(6);
}

/// Decimal text → minor units. `rounding` rounds excess digits half-even;
/// otherwise excess precision is rejected (returns null).
int? _decimalToMinor(String text, int decimals, {required bool rounding}) {
  final m = RegExp(r'^(-)?(\d*)(?:\.(\d*))?$').firstMatch(text);
  if (m == null) return null;
  final negative = m.group(1) != null;
  final intPart = (m.group(2) ?? '').isEmpty ? '0' : m.group(2)!;
  var frac = m.group(3) ?? '';
  if ((m.group(2) ?? '').isEmpty && frac.isEmpty) return null;
  BigInt value;
  if (frac.length <= decimals) {
    value = BigInt.parse(intPart + frac.padRight(decimals, '0'));
  } else {
    if (!rounding) return null;
    final raw = BigInt.parse(intPart + frac);
    final divisor = BigInt.from(10).pow(frac.length - decimals);
    var q = raw ~/ divisor;
    final r = raw.remainder(divisor) * BigInt.two;
    if (r > divisor || (r == divisor && q.isOdd)) q += BigInt.one;
    value = q;
  }
  if (value > BigInt.from(9007199254740991)) {
    return null; // beyond exact int range on web
  }
  final v = value.toInt();
  return negative ? -v : v;
}
