/// Dart port of the server's GST calculation (lib/gst/gst.ts › computeGst),
/// used only for the live preview while filling an invoice. The server
/// recomputes everything and its numbers are what get issued.
///
/// Integer minor units throughout; tax is rounded half-up per line and per
/// component, so CGST and SGST are equal on each line.
library;

class GstLineIn {
  const GstLineIn({
    required this.qtyMilli,
    required this.unitPriceMinor,
    this.discountMinor = 0,
    required this.rateBp,
  });
  final int qtyMilli; // 1.5 → 1500
  final int unitPriceMinor;
  final int discountMinor;
  final int rateBp; // 18% → 1800
}

class GstResult {
  const GstResult({
    required this.interState,
    required this.taxable,
    required this.cgst,
    required this.sgst,
    required this.igst,
    required this.roundOff,
  });
  final bool interState;
  final int taxable, cgst, sgst, igst, roundOff;
  int get tax => cgst + sgst + igst;
  int get total => taxable + tax + roundOff;
}

int _divHalfUp(int n, int d) => (n * 2 + d) ~/ (2 * d);

GstResult computeGst(
  List<GstLineIn> lines, {
  required String sellerState,
  required String placeOfSupply,
  bool taxInclusive = false,
  bool roundOff = false,
  int decimals = 2,
}) {
  final inter = sellerState != placeOfSupply;
  var taxable = 0, cgst = 0, sgst = 0, igst = 0;
  for (final l in lines) {
    final gross = _divHalfUp(l.unitPriceMinor * l.qtyMilli, 1000);
    final discount = l.discountMinor < gross ? l.discountMinor : gross;
    final after = gross - discount;
    final base = taxInclusive
        ? _divHalfUp(after * 10000, 10000 + l.rateBp)
        : after;
    var c = 0, s = 0, i = 0;
    if (inter) {
      i = _divHalfUp(base * l.rateBp, 10000);
    } else {
      c = _divHalfUp(base * l.rateBp, 20000);
      s = c;
    }
    final tax = c + s + i;
    taxable += taxInclusive ? after - tax : base;
    cgst += c;
    sgst += s;
    igst += i;
  }
  var ro = 0;
  if (roundOff && decimals > 0) {
    var unit = 1;
    for (var k = 0; k < decimals; k++) {
      unit *= 10;
    }
    final exact = taxable + cgst + sgst + igst;
    ro = _divHalfUp(exact, unit) * unit - exact;
  }
  return GstResult(
    interState: inter,
    taxable: taxable,
    cgst: cgst,
    sgst: sgst,
    igst: igst,
    roundOff: ro,
  );
}

/// GSTIN format + GSTN mod-36 check character. Returns the state code, or null if invalid.
String? gstinState(String raw) {
  final g = raw.replaceAll(RegExp(r'\s+'), '').toUpperCase();
  if (!RegExp(
    r'^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$',
  ).hasMatch(g)) {
    return null;
  }
  const cp = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  var sum = 0;
  for (var i = 0; i < 14; i++) {
    final p = cp.indexOf(g[i]) * (i.isEven ? 1 : 2);
    sum += p ~/ 36 + p % 36;
  }
  return cp[(36 - sum % 36) % 36] == g[14] ? g.substring(0, 2) : null;
}
