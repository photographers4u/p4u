import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../auth/token_store.dart';
import '../config.dart';
import 'json.dart';

/// An error to show the user: the server's own message when it sent one.
class ApiException implements Exception {
  ApiException(this.message, {this.status});

  final String message;
  final int? status;

  bool get isUnauthorized => status == 401;
  bool get isForbidden => status == 403;
  bool get isNotFound => status == 404;
  bool get isOffline => status == null;

  @override
  String toString() => message;

  static ApiException from(Object error) {
    if (error is ApiException) return error;
    if (error is DioException) {
      final response = error.response;
      final data = response?.data;
      String? message;
      if (data is Map && data['message'] is String) {
        message = data['message'] as String;
      }
      if (response == null) {
        return ApiException(
          error.type == DioExceptionType.connectionTimeout ||
                  error.type == DioExceptionType.receiveTimeout
              ? 'The server is taking too long. Check your connection and try again.'
              : "You're offline. Check your connection and try again.",
        );
      }
      return ApiException(
        message ?? _fallback(response.statusCode),
        status: response.statusCode,
      );
    }
    return ApiException('Something went wrong. Please try again.');
  }

  static String _fallback(int? status) => switch (status) {
        401 => 'Please sign in again.',
        403 => "You don't have access to this.",
        404 => 'Not found.',
        429 => 'Too many attempts. Please wait a minute and try again.',
        _ => 'Something went wrong. Please try again.',
      };
}

/// Called when the server says the session is gone (401 on a signed-in call).
typedef SessionExpiredHandler = void Function();

/// HTTP client for /api: adds the bearer token and active studio, saves a
/// rotated token, and reports an expired session once.
class ApiClient {
  ApiClient(this._tokens) {
    _dio = Dio(
      BaseOptions(
        baseUrl: '${AppConfig.apiBase}/api',
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 45),
        sendTimeout: const Duration(seconds: 45),
        headers: {'x-p4u-client': 'android'},
      ),
    );
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) {
          final token = _tokens.token;
          if (token != null) options.headers['authorization'] = 'Bearer $token';
          final studio = _tokens.studioId;
          if (studio != null) options.headers['x-p4u-studio'] = studio;
          handler.next(options);
        },
        onResponse: (response, handler) {
          final rotated = response.headers.value('set-auth-token');
          if (rotated != null && rotated.isNotEmpty) {
            unawaited(_tokens.saveToken(rotated));
          }
          handler.next(response);
        },
        onError: (error, handler) {
          final path = error.requestOptions.path;
          if (error.response?.statusCode == 401 &&
              _tokens.token != null &&
              !path.startsWith('/auth/')) {
            onSessionExpired?.call();
          }
          handler.next(error);
        },
      ),
    );
  }

  final TokenStore _tokens;
  late final Dio _dio;
  SessionExpiredHandler? onSessionExpired;

  Dio get dio => _dio;

  Future<dynamic> _send(Future<Response<dynamic>> Function() call) async {
    try {
      final response = await call();
      return response.data;
    } catch (error) {
      throw ApiException.from(error);
    }
  }

  Future<Json> get(String path, {Map<String, dynamic>? query}) async {
    final data = await _send(
      () => _dio.get(path, queryParameters: _clean(query)),
    );
    return data is Map ? data.cast<String, dynamic>() : <String, dynamic>{};
  }

  Future<dynamic> getRaw(String path, {Map<String, dynamic>? query}) =>
      _send(() => _dio.get(path, queryParameters: _clean(query)));

  Future<Json> post(String path, [Object? body]) async =>
      _asJson(await _send(() => _dio.post(path, data: body ?? const {})));

  Future<Json> put(String path, [Object? body]) async =>
      _asJson(await _send(() => _dio.put(path, data: body ?? const {})));

  Future<Json> patch(String path, [Object? body]) async =>
      _asJson(await _send(() => _dio.patch(path, data: body ?? const {})));

  Future<Json> delete(String path, [Object? body]) async =>
      _asJson(await _send(() => _dio.delete(path, data: body)));

  /// POST that also returns the response headers (sign-in needs the token).
  Future<(Json, Headers)> postWithHeaders(String path, Object body) async {
    try {
      final response = await _dio.post(path, data: body);
      return (_asJson(response.data), response.headers);
    } catch (error) {
      throw ApiException.from(error);
    }
  }

  static Json _asJson(dynamic data) =>
      data is Map ? data.cast<String, dynamic>() : <String, dynamic>{};

  static Map<String, dynamic>? _clean(Map<String, dynamic>? query) {
    if (query == null) return null;
    final out = <String, dynamic>{};
    query.forEach((key, value) {
      if (value == null) return;
      if (value is String && value.isEmpty) return;
      out[key] = value is DateTime ? value.toIso8601String() : value;
    });
    return out;
  }
}

final apiProvider = Provider<ApiClient>((ref) {
  return ApiClient(ref.watch(tokenStoreProvider));
});
