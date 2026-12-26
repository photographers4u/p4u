import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

typedef Reply = (int status, Object body, Map<String, String> headers);

/// Answers the app's requests from memory, so tests never touch the real API.
class FakeServer implements HttpClientAdapter {
  final calls = <(String route, RequestOptions request)>[];
  final saved = <String>{};
  String userName = 'New member';

  /// Replies that replace the normal ones, by 'METHOD /path'.
  final overrides = <String, Reply>{};
  bool offline = false;

  static const photographer = {
    'id': 'p1',
    'name': 'asha rao',
    'slug': 'asha-rao',
    'locationCity': 'Pune',
    'isVerified': true,
    'specialities': [
      {'name': 'Wedding', 'startingPrice': 25000},
    ],
    'uploads': <String>[],
    'bio': 'Weddings, simply.',
  };

  List<Object?> bodies(String route) => [
        for (final (r, request) in calls)
          if (r == route) request.data,
      ];

  RequestOptions last(String route) => calls.lastWhere((c) => c.$1 == route).$2;

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? body, Future<void>? cancel) async {
    final route = '${options.method} ${options.uri.path.replaceFirst('/api', '')}';
    calls.add((route, options));
    if (offline) throw DioException.connectionError(requestOptions: options, reason: 'offline');
    final (status, json, headers) = overrides[route] ?? _reply(route, options);
    return ResponseBody.fromString(jsonEncode(json), status, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
      for (final h in headers.entries) h.key: [h.value],
    });
  }

  Reply _reply(String route, RequestOptions options) {
    final data = options.data is Map ? options.data as Map : const {};
    final user = {'id': 'u1', 'name': userName, 'phoneNumber': '+919876543210'};
    switch (route) {
      case 'POST /auth/phone-number/verify':
        return data['code'] == '123456'
            ? (200, {'user': user}, {'set-auth-token': 'token-1'})
            : (400, {'message': 'Invalid OTP'}, {});
      case 'GET /auth/get-session':
        return (200, {'user': user}, {});
      case 'POST /auth/update-user':
        userName = data['name'] as String;
        return (200, {'status': true}, {});
      case 'GET /photographers/explore':
        return (200, {'photographers': [photographer], 'totalCount': 1, 'hasMore': false}, {});
      case 'GET /photographers':
        return (200, {'photographers': [photographer]}, {});
      case 'GET /photographers/asha-rao':
        return (200, {'photographer': photographer}, {});
      case 'GET /bookmark/photographer':
        return (200, {'values': saved.toList()}, {});
      case 'POST /bookmark/toggle':
        final id = data['value'] as String;
        if (!saved.remove(id)) saved.add(id);
        return (200, {'isBookmarked': saved.contains(id)}, {});
      default:
        return (200, <String, Object>{'success': true}, {});
    }
  }

  @override
  void close({bool force = false}) {}
}
