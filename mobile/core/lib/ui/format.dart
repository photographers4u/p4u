import 'package:intl/intl.dart';

/// Formatting shared by every screen, matching the website (en-IN, ₹, IST).
abstract final class Fmt {
  static final _inr = NumberFormat.currency(
    locale: 'en_IN',
    symbol: '₹',
    decimalDigits: 0,
  );
  static final _inrCompact = NumberFormat.compactCurrency(
    locale: 'en_IN',
    symbol: '₹',
    decimalDigits: 1,
  );
  static final _count = NumberFormat.decimalPattern('en_IN');

  static String inr(num? value, {bool compact = false}) {
    if (value == null) return '—';
    if (compact && value.abs() >= 100000) return _inrCompact.format(value);
    return _inr.format(value);
  }

  static String count(num value) => _count.format(value);

  static DateTime _fromKey(String key) =>
      DateTime.utc(int.parse(key.substring(0, 4)),
          int.parse(key.substring(5, 7)), int.parse(key.substring(8, 10)));

  /// `YYYY-MM-DD` (a calendar day, no time zone) -> "6 Dec 2026".
  static String day(String? key, {DayStyle style = DayStyle.medium}) {
    if (key == null || key.length < 10) return '—';
    final date = _fromKey(key);
    return switch (style) {
      DayStyle.short => DateFormat('d MMM', 'en_IN').format(date),
      DayStyle.medium => DateFormat('d MMM y', 'en_IN').format(date),
      DayStyle.long => DateFormat('EEEE, d MMMM y', 'en_IN').format(date),
      DayStyle.weekday => DateFormat('EEE', 'en_IN').format(date),
      DayStyle.weekdayShort => DateFormat('EEE, d MMM', 'en_IN').format(date),
      DayStyle.month => DateFormat('MMMM y', 'en_IN').format(date),
    };
  }

  /// A moment in time, shown in the phone's zone (IST for our users).
  static String dateTime(DateTime? value) {
    if (value == null) return '—';
    return DateFormat('d MMM y, h:mm a', 'en_IN').format(value);
  }

  static String time(DateTime? value) {
    if (value == null) return '—';
    return DateFormat('h:mm a', 'en_IN').format(value);
  }

  /// "just now", "5m ago", "3h ago", "2d ago", else the date.
  static String ago(DateTime? value) {
    if (value == null) return '';
    final diff = DateTime.now().difference(value);
    if (diff.inMinutes < 1) return 'just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes}m ago';
    if (diff.inHours < 24) return '${diff.inHours}h ago';
    if (diff.inDays < 7) return '${diff.inDays}d ago';
    return DateFormat('d MMM', 'en_IN').format(value);
  }

  static String todayKey() => keyOf(DateTime.now());

  /// Local calendar day -> `YYYY-MM-DD`.
  static String keyOf(DateTime date) =>
      '${date.year.toString().padLeft(4, '0')}-'
      '${date.month.toString().padLeft(2, '0')}-'
      '${date.day.toString().padLeft(2, '0')}';

  static String addDays(String key, int days) =>
      keyOf(_fromKey(key).add(Duration(days: days)));

  static DateTime dateOfKey(String key) {
    final utc = _fromKey(key);
    return DateTime(utc.year, utc.month, utc.day);
  }

  /// `+919876543210` -> `+91 98765 43210`
  static String phone(String? e164) {
    if (e164 == null || e164.isEmpty) return '';
    final match = RegExp(r'^\+91(\d{5})(\d{5})$').firstMatch(e164);
    return match == null ? e164 : '+91 ${match[1]} ${match[2]}';
  }

  static String plural(int count, String one, [String? many]) =>
      '$count ${count == 1 ? one : (many ?? '${one}s')}';

  static String initials(String name) {
    final parts = name.trim().split(RegExp(r'\s+')).where((p) => p.isNotEmpty);
    if (parts.isEmpty) return '?';
    final letters = parts.take(2).map((p) => p[0].toUpperCase()).join();
    return letters;
  }

  static String fileSize(num bytes) {
    if (bytes < 1024) return '$bytes B';
    if (bytes < 1024 * 1024) return '${(bytes / 1024).toStringAsFixed(0)} KB';
    if (bytes < 1024 * 1024 * 1024) {
      return '${(bytes / (1024 * 1024)).toStringAsFixed(1)} MB';
    }
    return '${(bytes / (1024 * 1024 * 1024)).toStringAsFixed(2)} GB';
  }
}

enum DayStyle { short, medium, long, weekday, weekdayShort, month }

/// Indian mobile numbers, normalised like src/lib/phone.ts.
abstract final class PhoneNumber {
  static final _e164 = RegExp(r'^\+91[6-9]\d{9}$');

  static String? normalize(String input) {
    var digits = input.replaceAll(RegExp(r'[^\d+]'), '');
    if (digits.startsWith('+')) {
      digits = '+${digits.substring(1).replaceAll(RegExp(r'\D'), '')}';
    } else {
      digits = digits.replaceFirst(RegExp(r'^0+'), '');
      digits = digits.length == 12 && digits.startsWith('91')
          ? '+$digits'
          : '+91$digits';
    }
    return _e164.hasMatch(digits) ? digits : null;
  }
}
