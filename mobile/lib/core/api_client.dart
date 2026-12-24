import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:http/http.dart' as http;
import 'package:http_parser/http_parser.dart';

import 'config.dart';

class ApiException implements Exception {
  ApiException(this.message, {this.status, this.retryable = false, this.code});

  final String message;
  final int? status;

  /// Machine-readable reason from the server, such as `PRO_REQUIRED`.
  final String? code;

  /// The server refused because this needs Kada Ledger Pro.
  bool get proRequired => code == 'PRO_REQUIRED';

  /// True when the request may not have reached the server, or failed on its
  /// side; a write may be retried with the same idempotency key.
  final bool retryable;

  bool get isUnauthorized => status == 401;

  @override
  String toString() => message;
}

/// A fresh idempotency key: one per user action, reused on retries of it.
String newIdempotencyKey() {
  final r = Random.secure();
  return List.generate(
    16,
    (_) => r.nextInt(256).toRadixString(16).padLeft(2, '0'),
  ).join();
}

/// JSON client for the Kada Ledger API.
class ApiClient {
  ApiClient({http.Client? client, String? baseUrl, this.onUnauthorized})
    : _client = client ?? http.Client(),
      _base = baseUrl ?? AppConfig.apiBaseUrl;

  final http.Client _client;
  final String _base;
  String? token;

  /// Called when an authenticated request gets 401 (token expired/revoked).
  void Function()? onUnauthorized;

  Map<String, String> _headers({String? idempotencyKey}) => {
    'Content-Type': 'application/json',
    'Accept': 'application/json',
    if (token != null) 'Authorization': 'Bearer $token',
    // Server uses this to compute "today" in the user's timezone.
    'X-Timezone-Offset': DateTime.now().timeZoneOffset.inMinutes.toString(),
    'Idempotency-Key': ?idempotencyKey,
  };

  Future<dynamic> get(String path) => _send('GET', path);
  Future<dynamic> post(String path, Object? body, {String? idempotencyKey}) =>
      _send('POST', path, body: body, idempotencyKey: idempotencyKey);
  Future<dynamic> patch(String path, Object? body) =>
      _send('PATCH', path, body: body);
  Future<dynamic> delete(String path) => _send('DELETE', path);

  Future<dynamic> _send(
    String method,
    String path, {
    Object? body,
    String? idempotencyKey,
  }) async {
    final uri = Uri.parse('$_base$path');
    final request = http.Request(method, uri)
      ..headers.addAll(_headers(idempotencyKey: idempotencyKey));
    if (body != null) request.body = jsonEncode(body);

    return _handle(await _raw(request), request);
  }

  dynamic _handle(http.Response res, http.BaseRequest request) {
    dynamic data;
    if (res.body.isNotEmpty) {
      try {
        data = jsonDecode(utf8.decode(res.bodyBytes));
      } catch (_) {
        data = null;
      }
    }
    if (res.statusCode >= 200 && res.statusCode < 300) {
      if (res.statusCode != 204 && data == null) {
        throw ApiException(
          'No confirmation received. Check the ledger before trying again.',
          retryable: true,
        );
      }
      return data;
    }

    final serverMessage = data is Map
        ? (data['error'] ?? data['message'])?.toString()
        : null;
    if (res.statusCode == 401 &&
        token != null &&
        request.headers['Authorization'] == 'Bearer $token') {
      onUnauthorized?.call();
    }
    throw ApiException(
      switch (res.statusCode) {
        401 => serverMessage ?? 'Your session has ended. Please sign in again.',
        429 => 'Too many attempts. Please wait a few minutes and try again.',
        >= 500 => 'Something went wrong on our side. Please try again.',
        _ => serverMessage ?? 'Request failed (${res.statusCode}).',
      },
      status: res.statusCode,
      retryable: res.statusCode >= 500,
      code: data is Map ? data['code']?.toString() : null,
    );
  }

  Future<http.Response> _raw(
    http.BaseRequest request, {
    Duration timeout = AppConfig.requestTimeout,
  }) async {
    try {
      return await _client
          .send(request)
          .then(http.Response.fromStream)
          .timeout(timeout);
    } on TimeoutException {
      throw ApiException(
        'The server took too long to respond. Check your connection and try again.',
        retryable: true,
      );
    } on SocketException {
      throw ApiException(
        'No connection. Check your internet and try again.',
        retryable: true,
      );
    } on http.ClientException {
      throw ApiException(
        'Could not reach the server. Try again.',
        retryable: true,
      );
    }
  }

  /// multipart/form-data POST with one file (attachments).
  Future<dynamic> postFile(
    String path, {
    required Map<String, String> fields,
    required List<int> bytes,
    required String filename,
    required String contentType,
  }) async {
    final req = http.MultipartRequest('POST', Uri.parse('$_base$path'))
      ..headers.addAll({
        'Accept': 'application/json',
        if (token != null) 'Authorization': 'Bearer $token',
      })
      ..fields.addAll(fields)
      ..files.add(
        http.MultipartFile.fromBytes(
          'file',
          bytes,
          filename: filename,
          contentType: MediaType.parse(contentType),
        ),
      );
    return _handle(await _raw(req, timeout: const Duration(seconds: 60)), req);
  }

  /// Raw bytes of an authenticated GET (attachment files).
  Future<List<int>> getBytes(String path) async {
    final req = http.Request('GET', Uri.parse('$_base$path'))
      ..headers.addAll({if (token != null) 'Authorization': 'Bearer $token'});
    final res = await _raw(req, timeout: const Duration(seconds: 60));
    if (res.statusCode >= 200 && res.statusCode < 300) return res.bodyBytes;
    _handle(res, req);
    throw ApiException(
      'Could not open the file (${res.statusCode}).',
      status: res.statusCode,
    );
  }
}
