import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:p4u_core/ui/tokens.dart';

/// The customer app's extra colours (AppColors holds the shared ones).
abstract final class C {
  static const brand = AppColors.primary;
  static const brandSoft = Color(0xFFEAF0FF);
  static const heading = AppColors.ink;
  static const body = Color(0xFF475569);
  static const slate = AppColors.inkSoft;
  static const subtle = AppColors.muted;
  static const muted = Color(0xFF8A94A6);
  static const line = AppColors.line;
  static const hairline = Color(0xFFF1F5F9);
  static const band = Color(0xFFF2F4F7);
  static const inputBorder = Color(0xFFCBD5E1);
  static const photo = Color(0xFFDCE3EE);
  static const success = Color(0xFF047857);
  static const successSoft = Color(0xFFD1FAE5);
  static const danger = AppColors.danger;
}

abstract final class R {
  static const lg = BorderRadius.all(Radius.circular(10));
  static const xl = BorderRadius.all(Radius.circular(14));
  static const xxl = BorderRadius.all(Radius.circular(18));
  static const card = BorderRadius.all(Radius.circular(28));
  static const pill = BorderRadius.all(Radius.circular(999));
}

/// Text style shorthand: size, colour, weight, line height in points.
TextStyle ts(double size, [Color color = C.heading, FontWeight weight = FontWeight.w400, double? line]) =>
    TextStyle(fontSize: size, color: color, fontWeight: weight, height: line == null ? null : line / size);

const w500 = FontWeight.w500;
const w600 = FontWeight.w600;
const w700 = FontWeight.w700;

/// Names arrive in whatever case the photographer typed.
String titleCase(String s) => s.replaceAllMapped(
      RegExp(r'(^|[\s(/&-])(\p{Ll})', unicode: true),
      (m) => '${m[1]}${m[2]!.toUpperCase()}',
    );

/// Remote photo with a soft placeholder; decodes at the size shown.
class NetImage extends StatelessWidget {
  const NetImage(this.url, {super.key, this.width, this.height, this.radius, this.fit = BoxFit.cover, this.background = C.photo});

  final String? url;
  final double? width;
  final double? height;
  final BorderRadius? radius;
  final BoxFit fit;
  final Color background;

  @override
  Widget build(BuildContext context) {
    final ratio = MediaQuery.devicePixelRatioOf(context);
    final target = width != null && width!.isFinite ? width! : MediaQuery.sizeOf(context).width;
    final empty = ColoredBox(color: background, child: SizedBox(width: width, height: height));
    final image = url == null
        ? empty
        : CachedNetworkImage(
            imageUrl: url!,
            width: width,
            height: height,
            fit: fit,
            // Cropped squares need more than their width for landscape photos.
            memCacheWidth: (target * ratio * 1.5).round(),
            fadeInDuration: const Duration(milliseconds: 150),
            placeholder: (_, _) => empty,
            errorWidget: (_, _, _) => empty,
          );
    return radius == null ? image : ClipRRect(borderRadius: radius!, child: image);
  }
}

enum BtnStyle { primary, outline, ghost, danger }

class Btn extends StatelessWidget {
  const Btn(
    this.label, {
    super.key,
    required this.onPressed,
    this.style = BtnStyle.primary,
    this.busy = false,
    this.icon,
    this.trailingIcon,
    this.iconColor,
    this.height = 52,
    this.fontSize = 16,
    this.expand = true,
  });

  final String label;
  final VoidCallback? onPressed;
  final BtnStyle style;
  final bool busy;
  final IconData? icon;
  final IconData? trailingIcon;
  final Color? iconColor;
  final double height;
  final double fontSize;
  final bool expand;

  @override
  Widget build(BuildContext context) {
    final (bg, fg, side) = switch (style) {
      BtnStyle.primary => (C.brand, Colors.white, BorderSide.none),
      BtnStyle.outline => (Colors.white, C.heading, const BorderSide(color: C.line)),
      BtnStyle.ghost => (Colors.transparent, C.body, BorderSide.none),
      BtnStyle.danger => (C.danger, Colors.white, BorderSide.none),
    };
    return FilledButton(
      onPressed: busy ? () {} : onPressed,
      style: FilledButton.styleFrom(
        backgroundColor: bg,
        foregroundColor: fg,
        disabledBackgroundColor: style == BtnStyle.danger ? const Color(0xFFF3A5A5) : const Color(0xFFA9BDF4),
        disabledForegroundColor: Colors.white,
        side: side,
        elevation: 0,
        minimumSize: Size(expand ? double.infinity : 0, height),
        padding: const EdgeInsets.symmetric(horizontal: 20),
        shape: const RoundedRectangleBorder(borderRadius: R.lg),
        textStyle: TextStyle(
          fontFamily: 'Poppins',
          fontSize: fontSize,
          fontWeight: style == BtnStyle.ghost ? w500 : w600,
        ),
      ),
      child: busy
          ? SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2.5, color: fg))
          : Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (icon != null) ...[Icon(icon, size: 20, color: iconColor ?? fg), const SizedBox(width: 8)],
                Flexible(child: Text(label, maxLines: 1, overflow: TextOverflow.ellipsis)),
                if (trailingIcon != null) ...[const SizedBox(width: 8), Icon(trailingIcon, size: 20)],
              ],
            ),
    );
  }
}

/// Pill choice: dark when selected (filters) or soft blue (forms).
class PillChip extends StatelessWidget {
  const PillChip(this.label, {super.key, required this.selected, required this.onTap, this.brand = false, this.height = 40, this.radius = R.pill});

  final String label;
  final bool selected;
  final VoidCallback onTap;
  final bool brand;
  final double height;
  final BorderRadius radius;

  @override
  Widget build(BuildContext context) {
    final bg = !selected ? Colors.white : (brand ? C.brandSoft : C.heading);
    final edge = !selected ? C.line : (brand ? C.brand : C.heading);
    final fg = !selected ? C.slate : (brand ? C.brand : Colors.white);
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: bg,
        shape: RoundedRectangleBorder(borderRadius: radius, side: BorderSide(color: edge)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            height: height,
            padding: const EdgeInsets.symmetric(horizontal: 14),
            child: Center(widthFactor: 1, child: Text(label, style: ts(14, fg, selected && brand ? w600 : w500))),
          ),
        ),
      ),
    );
  }
}

class Caps extends StatelessWidget {
  const Caps(this.text, {super.key});

  final String text;

  @override
  Widget build(BuildContext context) =>
      Text(text.toUpperCase(), style: ts(12, C.subtle, w600).copyWith(letterSpacing: 0.6));
}

/// 44pt icon button on a white disc (over photos) or plain.
class RoundIcon extends StatelessWidget {
  const RoundIcon(this.icon, {super.key, required this.label, required this.onTap, this.size = 22, this.disc = true, this.color = C.heading});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final double size;
  final bool disc;
  final Color color;

  @override
  Widget build(BuildContext context) => IconButton(
        onPressed: onTap,
        tooltip: label,
        icon: Icon(icon, size: size, color: color),
        style: IconButton.styleFrom(
          fixedSize: const Size.square(44),
          backgroundColor: disc ? Colors.white.withValues(alpha: 0.95) : null,
        ),
      );
}

/// Bottom sheet that rises with the keyboard and scrolls if it has to.
Future<T?> showAppSheet<T>(BuildContext context, WidgetBuilder builder) => showModalBottomSheet<T>(
      context: context,
      useRootNavigator: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (context) => Padding(
        padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
        child: SingleChildScrollView(
          padding: EdgeInsets.fromLTRB(24, 0, 24, MediaQuery.viewPaddingOf(context).bottom + 16),
          child: builder(context),
        ),
      ),
    );

class ErrorLine extends StatelessWidget {
  const ErrorLine(this.message, {super.key});

  final String? message;

  @override
  Widget build(BuildContext context) => message == null
      ? const SizedBox.shrink()
      : Padding(
          padding: const EdgeInsets.only(top: 10),
          child: Semantics(liveRegion: true, child: Text(message!, style: ts(14, C.danger))),
        );
}

/// Compact message with one action, shown in place of a list.
class Notice extends StatelessWidget {
  const Notice({super.key, required this.icon, required this.title, required this.body, this.action, this.onAction});

  final IconData icon;
  final String title;
  final String body;
  final String? action;
  final VoidCallback? onAction;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(16),
        decoration: BoxDecoration(
          color: AppColors.surface,
          borderRadius: R.xxl,
          border: Border.all(color: C.line),
        ),
        child: Row(children: [
          Container(
            width: 40,
            height: 40,
            decoration: const BoxDecoration(color: C.brandSoft, shape: BoxShape.circle),
            child: Icon(icon, size: 22, color: C.brand),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(title, style: ts(15, C.heading, w600)),
              Text(body, style: ts(13, C.body, w500, 19)),
            ]),
          ),
          if (action != null && onAction != null) ...[
            const SizedBox(width: 12),
            Btn(action!, onPressed: onAction, style: BtnStyle.outline, height: 38, fontSize: 14, expand: false),
          ],
        ]),
      );
}

/// Large-title grey header (Saved, Account).
class TitleBand extends StatelessWidget {
  const TitleBand(this.title, {super.key, this.bottom});

  final String title;
  final Widget? bottom;

  @override
  Widget build(BuildContext context) => Container(
        width: double.infinity,
        color: C.band,
        padding: EdgeInsets.only(top: MediaQuery.paddingOf(context).top + 16),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 20),
            child: Semantics(
              header: true,
              child: Text(title, style: ts(34, C.heading, w700, 40).copyWith(letterSpacing: -0.8)),
            ),
          ),
          bottom ??
              Container(
                height: 22,
                decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.line))),
              ),
        ]),
      );
}

void toast(BuildContext context, String message) => ScaffoldMessenger.of(context)
  ..hideCurrentSnackBar()
  ..showSnackBar(SnackBar(content: Text(message)));

/// Input look shared by the app's forms.
InputDecoration field(String hint, {Widget? prefix, bool strong = false}) {
  OutlineInputBorder edge(Color c, double w) =>
      OutlineInputBorder(borderRadius: R.lg, borderSide: BorderSide(color: c, width: w));
  return InputDecoration(
    hintText: hint,
    hintStyle: ts(strong ? 16 : 15, C.muted),
    prefixIcon: prefix,
    counterText: '',
    filled: true,
    fillColor: Colors.white,
    contentPadding: EdgeInsets.symmetric(horizontal: 14, vertical: strong ? 15 : 13),
    enabledBorder: edge(C.inputBorder, strong ? 1.5 : 1),
    focusedBorder: edge(C.brand, 1.5),
  );
}
