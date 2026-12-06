/// API responses are plain JSON maps; these accessors read them safely so a
/// missing or null field never crashes a screen.
typedef Json = Map<String, dynamic>;

extension JsonRead on Json {
  String str(String key, [String fallback = '']) {
    final value = this[key];
    if (value == null) return fallback;
    return value is String ? value : value.toString();
  }

  String? strOrNull(String key) {
    final value = this[key];
    if (value == null) return null;
    final text = value is String ? value : value.toString();
    return text.isEmpty ? null : text;
  }

  int integer(String key, [int fallback = 0]) {
    final value = this[key];
    if (value is int) return value;
    if (value is num) return value.round();
    if (value is String) return int.tryParse(value) ?? fallback;
    return fallback;
  }

  double number(String key, [double fallback = 0]) {
    final value = this[key];
    if (value is num) return value.toDouble();
    if (value is String) return double.tryParse(value) ?? fallback;
    return fallback;
  }

  num? numOrNull(String key) {
    final value = this[key];
    return value is num ? value : null;
  }

  bool flag(String key, [bool fallback = false]) {
    final value = this[key];
    return value is bool ? value : fallback;
  }

  Json obj(String key) {
    final value = this[key];
    return value is Map ? value.cast<String, dynamic>() : <String, dynamic>{};
  }

  Json? objOrNull(String key) {
    final value = this[key];
    return value is Map ? value.cast<String, dynamic>() : null;
  }

  List<Json> list(String key) {
    final value = this[key];
    if (value is! List) return const [];
    return value
        .whereType<Map>()
        .map((item) => item.cast<String, dynamic>())
        .toList(growable: false);
  }

  List<String> strings(String key) {
    final value = this[key];
    if (value is! List) return const [];
    return value.map((item) => item.toString()).toList(growable: false);
  }

  /// ISO timestamp -> local DateTime.
  DateTime? date(String key) {
    final value = this[key];
    if (value is! String || value.isEmpty) return null;
    return DateTime.tryParse(value)?.toLocal();
  }

  /// A stored calendar day (UTC midnight) -> its `YYYY-MM-DD` key.
  String? dayKey(String key) {
    final value = this[key];
    if (value is! String || value.length < 10) return null;
    return value.substring(0, 10);
  }
}
