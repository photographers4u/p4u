import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// The session token and chosen studio, kept in the Android Keystore-backed
/// secure storage and mirrored in memory for every request.
class TokenStore {
  TokenStore([FlutterSecureStorage? storage])
      : _storage = storage ?? const FlutterSecureStorage();

  static const _tokenKey = 'p4u.session_token';
  static const _studioKey = 'p4u.active_studio';

  final FlutterSecureStorage _storage;
  String? _token;
  String? _studioId;

  String? get token => _token;
  String? get studioId => _studioId;

  Future<void> load() async {
    try {
      _token = await _storage.read(key: _tokenKey);
      _studioId = await _storage.read(key: _studioKey);
    } catch (_) {
      // A wiped keystore (restored backup) can't decrypt: start signed out.
      await clear();
    }
  }

  Future<void> saveToken(String token) async {
    _token = token;
    await _storage.write(key: _tokenKey, value: token);
  }

  Future<void> saveStudio(String? studioId) async {
    _studioId = studioId;
    if (studioId == null) {
      await _storage.delete(key: _studioKey);
    } else {
      await _storage.write(key: _studioKey, value: studioId);
    }
  }

  Future<void> clear() async {
    _token = null;
    _studioId = null;
    try {
      await _storage.delete(key: _tokenKey);
      await _storage.delete(key: _studioKey);
    } catch (_) {}
  }
}

/// Overridden in main() with the loaded instance.
final tokenStoreProvider = Provider<TokenStore>((ref) => TokenStore());
