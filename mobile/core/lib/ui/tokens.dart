import 'package:flutter/material.dart';

/// Brand palette from the website (globals.css, Tailwind v4 tokens).
abstract final class AppColors {
  static const primary = Color(0xFF1447E6); // oklch(0.488 0.243 264)
  static const primaryDark = Color(0xFF193CB8);
  static const primarySoft = Color(0xFFEEF3FF);
  static const ink = Color(0xFF0F172A); // slate-900
  static const inkSoft = Color(0xFF334155); // slate-700
  static const muted = Color(0xFF64748B); // slate-500
  static const faint = Color(0xFF94A3B8); // slate-400
  static const line = Color(0xFFE2E8F0); // slate-200
  static const surface = Color(0xFFF8FAFC); // slate-50
  static const band = Color(0xFFF2F4F7); // grey title band
  static const fieldLine = Color(0xFFCBD5E1); // slate-300
  static const card = Colors.white;
  static const success = Color(0xFF059669); // emerald-600
  static const successSoft = Color(0xFFECFDF5);
  static const warning = Color(0xFFD97706); // amber-600
  static const warningSoft = Color(0xFFFFFBEB);
  static const danger = Color(0xFFDC2626);
  static const dangerSoft = Color(0xFFFEF2F2);
  static const whatsapp = Color(0xFF25D366);
  static const violet = Color(0xFF7C3AED);
  static const violetSoft = Color(0xFFF5F3FF);

  // Dark theme
  static const darkBg = Color(0xFF0B0F1A);
  static const darkCard = Color(0xFF151B2B);
  static const darkLine = Color(0xFF232B3E);
}

abstract final class Space {
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 20.0;
  static const xxl = 28.0;

  /// Side padding of every screen.
  static const page = 16.0;
}

abstract final class Radii {
  static const sm = 10.0;
  static const md = 10.0;
  static const lg = 18.0;
  static const pill = 999.0;

  static const card = BorderRadius.all(Radius.circular(lg));
  static const field = BorderRadius.all(Radius.circular(md));
}

/// Soft card shadow (premium, not heavy).
const cardShadow = [
  BoxShadow(color: Color(0x0F0F172A), blurRadius: 18, offset: Offset(0, 6)),
  BoxShadow(color: Color(0x080F172A), blurRadius: 2, offset: Offset(0, 1)),
];

/// Tone used by pills, tiles and badges.
enum Tone { neutral, primary, success, warning, danger, violet }

extension ToneColors on Tone {
  Color get fg => switch (this) {
        Tone.neutral => AppColors.inkSoft,
        Tone.primary => AppColors.primary,
        Tone.success => AppColors.success,
        Tone.warning => AppColors.warning,
        Tone.danger => AppColors.danger,
        Tone.violet => AppColors.violet,
      };

  /// Soft tile behind an icon; works on dark pages too.
  Color softOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? fg.withValues(alpha: 0.2) : bg;

  /// Text or icon colour on [softOf], lighter on dark pages.
  Color inkOf(BuildContext context) =>
      Theme.of(context).brightness == Brightness.dark ? Color.lerp(fg, Colors.white, 0.45)! : fg;

  Color get bg => switch (this) {
        Tone.neutral => const Color(0xFFF1F5F9),
        Tone.primary => AppColors.primarySoft,
        Tone.success => AppColors.successSoft,
        Tone.warning => AppColors.warningSoft,
        Tone.danger => AppColors.dangerSoft,
        Tone.violet => AppColors.violetSoft,
      };
}
