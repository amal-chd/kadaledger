import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/widgets.dart' as pw;

/// Scripts bundled for PDFs, so names typed in Hindi, Malayalam, Tamil,
/// Arabic and the like print instead of coming out blank (Helvetica, the
/// PDF default, only covers Latin-1). Noto Sans, SIL Open Font License.
const _fallbacks = [
  'NotoSansDevanagari',
  'NotoSansMalayalam',
  'NotoSansTamil',
  'NotoSansTelugu',
  'NotoSansKannada',
  'NotoSansBengali',
  'NotoSansGujarati',
  'NotoSansArabic',
];

Future<pw.ThemeData?>? _theme;

/// Theme for every PDF the app makes. Null only if the fonts can't be read,
/// in which case PDFs fall back to the built-in Latin font.
Future<pw.ThemeData?> pdfTheme() => _theme ??= _load();

Future<pw.ThemeData?> _load() async {
  Future<pw.Font> font(String name) async =>
      pw.Font.ttf(await rootBundle.load('assets/fonts/$name.ttf'));
  try {
    return pw.ThemeData.withFont(
      base: await font('NotoSans-Regular'),
      bold: await font('NotoSans-Bold'),
      fontFallback: [for (final f in _fallbacks) await font('$f-Regular')],
    );
  } catch (_) {
    _theme = null; // try again next time
    return null;
  }
}
