import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';
import 'package:kada_ledger/core/widgets/ledger_widgets.dart';

void main() {
  test(
    'dates format in a non-US device locale once locale data is loaded (regression)',
    () async {
      Intl.defaultLocale = 'en_IN';
      await initializeDateFormatting();
      expect(DateFormat.jm().format(DateTime(2026, 11, 22, 18, 5)), isNotEmpty);
      expect(dayLabel(DateTime(2025, 1, 3)), isNotEmpty);
      Intl.defaultLocale = 'hi_IN';
      expect(DateFormat.yMMMEd().format(DateTime(2026, 11, 22)), isNotEmpty);
      Intl.defaultLocale = null;
    },
  );
}
