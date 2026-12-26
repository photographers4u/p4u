import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/auth/token_store.dart';

import 'me.dart';

sealed class SessionState {
  const SessionState();
}

/// Reading the saved token / first /me call.
class SessionLoading extends SessionState {
  const SessionLoading();
}

class SignedOut extends SessionState {
  const SignedOut({this.reason});

  /// Shown on the login screen ("Your session ended…").
  final String? reason;
}

class SignedIn extends SessionState {
  const SignedIn(this.me);

  final Me me;
}

/// Couldn't reach the server with a saved token: keep the token, offer retry.
class SessionOffline extends SessionState {
  const SessionOffline(this.message);

  final String message;
}

/// Hooks other features register (push token, upload queue) without the
/// session importing them.
abstract final class SessionHooks {
  static final List<Future<void> Function(Me me)> onSignedIn = [];
  static final List<Future<void> Function()> beforeSignOut = [];
}

class SessionController extends Notifier<SessionState> {
  late final TokenStore _tokens = ref.read(tokenStoreProvider);
  late final ApiClient _api = ref.read(apiProvider);

  @override
  SessionState build() {
    _api.onSessionExpired = () {
      if (state is SignedIn) {
        unawaited(_clear('Your session ended. Please sign in again.'));
      }
    };
    unawaited(Future.microtask(restore));
    return const SessionLoading();
  }

  Me? get me => switch (state) {
        SignedIn(:final me) => me,
        _ => null,
      };

  Future<void> restore() async {
    if (_tokens.token == null) {
      state = const SignedOut();
      return;
    }
    state = const SessionLoading();
    await refresh();
  }

  /// Re-reads /me (after switching studio, onboarding, accepting an invite).
  Future<void> refresh() async {
    try {
      final me = Me.fromJson(await _api.get('/mobile/me'));
      // Saved studio no longer accessible: forget it.
      if (_tokens.studioId != null && me.studioId != _tokens.studioId) {
        await _tokens.saveStudio(null);
      }
      final first = state is! SignedIn;
      state = SignedIn(me);
      if (first) {
        for (final hook in SessionHooks.onSignedIn) {
          unawaited(hook(me).catchError((Object e) {
            debugPrint('[session] hook failed: $e');
          }));
        }
      }
    } on ApiException catch (error) {
      if (error.isUnauthorized) {
        await _clear('Your session ended. Please sign in again.');
      } else if (state is! SignedIn) {
        state = SessionOffline(error.message);
      }
    }
  }

  /// Saves the token from a sign-in response and loads the account.
  Future<void> signedIn(String token) async {
    await _tokens.saveToken(token);
    await _tokens.saveStudio(null);
    try {
      await _api.post('/mobile/bootstrap');
    } catch (_) {
      // Not fatal: /me tells us whether there is a studio.
    }
    await refresh();
  }

  Future<void> switchStudio(String studioId) async {
    await _tokens.saveStudio(studioId);
    await refresh();
  }

  Future<void> signOut() async {
    for (final hook in SessionHooks.beforeSignOut) {
      try {
        await hook();
      } catch (_) {}
    }
    try {
      await _api.post('/auth/sign-out');
    } catch (_) {
      // Signed out locally either way.
    }
    await _clear(null);
  }

  Future<void> _clear(String? reason) async {
    await _tokens.clear();
    state = SignedOut(reason: reason);
  }
}

final sessionProvider =
    NotifierProvider<SessionController, SessionState>(SessionController.new);

/// The signed-in account; only read under the signed-in shell.
final meProvider = Provider<Me>((ref) {
  final state = ref.watch(sessionProvider);
  if (state is SignedIn) return state.me;
  throw StateError('meProvider read while signed out');
});

/// Extract the bearer token from a better-auth sign-in response.
String? tokenFrom(Json body, String? header) {
  if (header != null && header.isNotEmpty) return header;
  final token = body['token'];
  return token is String && token.isNotEmpty ? token : null;
}
