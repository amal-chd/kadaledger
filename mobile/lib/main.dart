import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:intl/intl.dart';

import 'app/app.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  // Number/date formats follow the device locale (e.g. en_IN groups lakhs).
  // DateFormat needs its locale data loaded first, or non-US locales throw.
  Intl.defaultLocale = Intl.canonicalizedLocale(
    WidgetsBinding.instance.platformDispatcher.locale.toLanguageTag(),
  );
  await initializeDateFormatting();
  runApp(const ProviderScope(child: KadaLedgerApp()));
}
