import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:flutter/foundation.dart';
import 'package:google_sign_in/google_sign_in.dart';
import 'package:sign_in_with_apple/sign_in_with_apple.dart';

import 'config.dart';

enum SocialProvider {
  apple('Apple'),
  google('Google');

  const SocialProvider(this.label);
  final String label;
}

/// A token from Google or Apple that proves who is signing in. The server
/// checks it; the app never reads it.
class SocialCredential {
  const SocialCredential(this.provider, this.idToken, {this.nonce});
  final SocialProvider provider;
  final String idToken;
  final String? nonce;

  Map<String, dynamic> toJson() => {
    'provider': provider.name,
    'idToken': idToken,
    'nonce': ?nonce,
  };
}

class SocialSignInException implements Exception {
  const SocialSignInException(this.message);
  final String message;
}

/// The Google and Apple sheets.
class SocialSignIn {
  static Future<void>? _googleReady;

  static bool get _android => defaultTargetPlatform == TargetPlatform.android;

  /// What to offer on this phone. Release builds leave out a provider whose
  /// ids aren't set; Apple on an iPhone needs none.
  List<SocialProvider> get offered => [
    if (!_android || AppConfig.appleServicesId.isNotEmpty || kDebugMode)
      SocialProvider.apple,
    if (AppConfig.googleSignInReady || kDebugMode) SocialProvider.google,
  ];

  /// Null when the person closes the sheet.
  Future<SocialCredential?> ask(SocialProvider provider) => switch (provider) {
    SocialProvider.apple => _apple(),
    SocialProvider.google => _google(),
  };

  Future<SocialCredential?> _apple() async {
    if (_android && AppConfig.appleServicesId.isEmpty) {
      throw const SocialSignInException(
        "Apple sign-in isn't set up in this build yet.",
      );
    }
    final failed = SocialSignInException(
      _android
          ? 'Apple sign-in did not finish. Please try again.'
          : 'Apple sign-in did not finish. Check that this device is signed in to an Apple Account, then try again.',
    );
    final nonce = generateNonce();
    try {
      // Name and email aren't needed, so they aren't asked for.
      final c = await SignInWithApple.getAppleIDCredential(
        scopes: const [],
        nonce: sha256.convert(utf8.encode(nonce)).toString(),
        // Android has no Apple sheet: Apple's web page answers our server,
        // which hands the token back to the app.
        webAuthenticationOptions: _android
            ? WebAuthenticationOptions(
                clientId: AppConfig.appleServicesId,
                redirectUri: Uri.parse(
                  '${AppConfig.publicSiteUrl}/api/auth/apple/callback',
                ),
              )
            : null,
      );
      final token = c.identityToken;
      if (token == null) throw failed;
      return SocialCredential(SocialProvider.apple, token, nonce: nonce);
    } on SignInWithAppleAuthorizationException catch (e) {
      if (e.code == AuthorizationErrorCode.canceled) return null;
      throw failed;
    } on SignInWithAppleException {
      throw failed;
    }
  }

  Future<SocialCredential?> _google() async {
    if (!AppConfig.googleSignInReady) {
      throw const SocialSignInException(
        "Google sign-in isn't set up in this build yet.",
      );
    }
    const failed = SocialSignInException(
      'Google sign-in did not finish. Please try again.',
    );
    try {
      await (_googleReady ??= GoogleSignIn.instance.initialize(
        clientId: defaultTargetPlatform == TargetPlatform.iOS
            ? AppConfig.googleIosClientId
            : null,
        serverClientId: AppConfig.googleServerClientId,
      ));
      final account = await GoogleSignIn.instance.authenticate();
      final token = account.authentication.idToken;
      if (token == null) throw failed;
      return SocialCredential(SocialProvider.google, token);
    } on GoogleSignInException catch (e) {
      if (e.code == GoogleSignInExceptionCode.canceled) return null;
      throw failed;
    }
  }
}
