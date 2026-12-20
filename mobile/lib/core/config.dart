import 'package:flutter/foundation.dart';

/// Build-time configuration.
///
/// `--dart-define=API_BASE_URL=https://ledger.thekada.in` selects the backend.
/// Debug builds default to the local emulator stack (`npm run dev:local`),
/// release builds to production.
class AppConfig {
  static const String _defined = String.fromEnvironment('API_BASE_URL');

  static String get apiBaseUrl {
    if (_defined.isNotEmpty) return _defined;
    if (kReleaseMode) return publicSiteUrl;
    return !kIsWeb && defaultTargetPlatform == TargetPlatform.android
        ? 'http://10.0.2.2:3100'
        : 'http://localhost:3100';
  }

  static const String publicSiteUrl = 'https://ledger.thekada.in';

  /// Google OAuth client ids for this app. They are public identifiers, not
  /// secrets. Android needs only the server one. Also add the iOS one, reversed, as a URL
  /// scheme in ios/Runner/Info.plist: Google's SDK stops the app without it
  /// (test/social_sign_in_test.dart checks this).
  static const googleIosClientId =
      '530019096016-pcikirph7cme21aktjr1a0cgtdt2m5jg.apps.googleusercontent.com';
  static const googleServerClientId =
      '530019096016-jl7l22rsc6tq2loirit23jca6mm2g7q7.apps.googleusercontent.com';
  static bool get googleSignInReady =>
      googleServerClientId.isNotEmpty &&
      (defaultTargetPlatform != TargetPlatform.iOS ||
          googleIosClientId.isNotEmpty);

  /// Apple's Services ID, which Android needs because it signs in through
  /// Apple's web page. iPhones use the app's own id instead.
  static const appleServicesId = '';

  static const Duration requestTimeout = Duration(seconds: 20);
}
