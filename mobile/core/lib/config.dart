/// Build-time settings. Pass `--dart-define=API_BASE=http://10.0.2.2:3000`
/// to point a debug build at the local dev server.
abstract final class AppConfig {
  static const apiBase = String.fromEnvironment(
    'API_BASE',
    defaultValue: 'https://photographers4u.com',
  );

  /// Public site (share links, "open on web").
  static const siteBase = String.fromEnvironment(
    'SITE_BASE',
    defaultValue: 'https://photographers4u.com',
  );
}
