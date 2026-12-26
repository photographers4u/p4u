import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/auth/token_store.dart';

class AuthUser {
  const AuthUser({required this.id, required this.name, this.phoneNumber});

  factory AuthUser.fromJson(Json json) => AuthUser(
        id: json.str('id'),
        name: json.str('name'),
        phoneNumber: json.strOrNull('phoneNumber'),
      );

  final String id;
  final String name;
  final String? phoneNumber;

  /// Phone sign-ups start as "New member" (older ones as the number itself)
  /// until the user gives a name.
  bool get hasRealName {
    final n = name.trim();
    return n.isNotEmpty && n != 'New member' && !RegExp(r'^\+?\d[\d\s]*$').hasMatch(n);
  }
}

class SessionState {
  const SessionState({this.user, this.loading = false});

  final AuthUser? user;
  final bool loading;
}

/// The signed-in customer, or none: browsing never needs an account.
class SessionController extends Notifier<SessionState> {
  late final TokenStore _tokens = ref.read(tokenStoreProvider);
  late final ApiClient _api = ref.read(apiProvider);

  @override
  SessionState build() {
    _api.onSessionExpired = () => unawaited(_clear());
    if (_tokens.token == null) return const SessionState();
    unawaited(Future.microtask(restore));
    return const SessionState(loading: true);
  }

  /// Loads the account for the saved token. Offline, the token is kept so the
  /// next try can still sign the user in.
  Future<void> restore() async {
    if (_tokens.token == null || state.user != null) return;
    state = const SessionState(loading: true);
    try {
      final body = await _api.get('/auth/get-session');
      final user = body.objOrNull('user');
      if (user == null) return _clear();
      state = SessionState(user: AuthUser.fromJson(user));
    } on ApiException catch (error) {
      if (error.isUnauthorized) return _clear();
      state = const SessionState();
    }
  }

  /// Sends a 6-digit code on WhatsApp to a +91 number.
  Future<void> sendOtp(String phone) =>
      _api.post('/auth/phone-number/send-otp', {'phoneNumber': phone});

  Future<AuthUser> verifyOtp(String phone, String code) async {
    final (body, headers) = await _api.postWithHeaders('/auth/phone-number/verify', {
      'phoneNumber': phone,
      'code': code,
    });
    final token = headers.value('set-auth-token') ?? body.strOrNull('token');
    final json = body.objOrNull('user');
    if (token == null || token.isEmpty || json == null) {
      throw ApiException("Couldn't sign you in. Please try again.");
    }
    await _tokens.saveToken(token);
    final user = AuthUser.fromJson(json);
    state = SessionState(user: user);
    return user;
  }

  Future<void> updateName(String name) async {
    await _api.post('/auth/update-user', {'name': name.trim()});
    final user = state.user;
    if (user != null) {
      state = SessionState(
        user: AuthUser(id: user.id, name: name.trim(), phoneNumber: user.phoneNumber),
      );
    }
  }

  Future<void> signOut() async {
    try {
      await _api.post('/auth/sign-out');
    } catch (_) {
      // Signed out on this phone either way.
    }
    await _clear();
  }

  /// Permanent. The server wants a fresh session: verify a code just before.
  Future<void> deleteAccount() async {
    await _api.post('/auth/delete-user');
    await _clear();
  }

  Future<void> _clear() async {
    await _tokens.clear();
    state = const SessionState();
  }
}

final sessionProvider =
    NotifierProvider<SessionController, SessionState>(SessionController.new);

final userProvider = Provider<AuthUser?>((ref) => ref.watch(sessionProvider).user);
