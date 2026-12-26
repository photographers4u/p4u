import 'dart:math';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/tokens.dart';

/// Client-side copies of src/lib/delivery.ts.
abstract final class DeliveryText {
  static const statusLabels = <String, String>{
    'draft': 'Draft',
    'live': 'Live',
    'archived': 'Archived',
  };

  static const fontLabels = <String, String>{
    'sans': 'Sans serif',
    'serif': 'Serif',
    'modern': 'Modern',
  };

  static const blockLabels = <String, String>{
    'heading': 'Heading',
    'link': 'Link',
    'text': 'Text',
    'divider': 'Divider',
  };

  static const sortLabels = <String, String>{
    'updated': 'Recently updated',
    'name': 'Name (A–Z)',
    'created': 'Newest first',
  };

  static const emojis = [
    '🔗', '🎬', '🎞️', '📸', '🖼️', '📁', '💾', '💍', '💐', '🌼', //
    '🪔', '🎉', '💃', '🥂', '🎶', '❤️', '✨', '📖', '🎁', '⬇️',
  ];

  static const maxBlocks = 80;
}

class DeliveryThemeInfo {
  const DeliveryThemeInfo(this.label, this.description, this.font, this.hue, this.background);

  final String label;
  final String description;
  final String font;
  final int hue;
  final Color background;
}

const deliveryThemes = <String, DeliveryThemeInfo>{
  'classic': DeliveryThemeInfo('Classic', 'Light and clean: cover photo, logo and soft link cards.', 'sans', 110, Colors.white),
  'noir': DeliveryThemeInfo('Noir', 'Moody and cinematic: your photo full-bleed behind the links.', 'serif', 40, Color(0xFF171717)),
  'heirloom': DeliveryThemeInfo('Heirloom', 'Warm and editorial: framed photo, monogram, centred type.', 'serif', 35, Color(0xFFF7F1E6)),
};

Tone deliveryTone(String status) => switch (status) {
      'live' => Tone.success,
      'archived' => Tone.warning,
      _ => Tone.neutral,
    };

/// Public page: `/d/<slug>`.
String deliveryUrl(String slug) => '${AppConfig.siteBase}/d/$slug';

Color hueColor(num hue, {double s = 0.45, double l = 0.7}) =>
    HSLColor.fromAHSL(1, hue.toDouble().clamp(0, 360), s, l).toColor();

/// "Amit & Anagha" -> "A&A", "Priya Sharma" -> "PS".
String deliveryMonogram(String name) {
  final parts = name.split(RegExp(r'\s+')).map((p) => p.trim()).where((p) => p.isNotEmpty).toList();
  final index = parts.indexOf('&');
  if (index > 0 && index < parts.length - 1) {
    return '${parts[index - 1][0]}&${parts[index + 1][0]}'.toUpperCase();
  }
  return parts.take(2).map((p) => p[0]).join().toUpperCase();
}

final _random = Random();

String newBlockId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  final rand = List.generate(8, (_) => chars[_random.nextInt(chars.length)]).join();
  final time = DateTime.now().millisecondsSinceEpoch.toRadixString(36);
  return 'b$rand${time.substring(time.length - 4)}';
}

Json createBlock(String type) {
  final id = newBlockId();
  return switch (type) {
    'heading' => {'id': id, 'type': type, 'enabled': true, 'level': 2, 'text': ''},
    'link' => {'id': id, 'type': type, 'enabled': true, 'emoji': null, 'label': '', 'url': '', 'description': null},
    'text' => {'id': id, 'type': type, 'enabled': true, 'text': ''},
    _ => {'id': id, 'type': 'divider', 'enabled': true},
  };
}

/// Shown on the public page only when filled in.
bool blockIncomplete(Json block) {
  if (!block.flag('enabled')) return false;
  return switch (block.str('type')) {
    'link' => block.str('url').isEmpty || block.str('label').isEmpty,
    'heading' || 'text' => block.str('text').isEmpty,
    _ => false,
  };
}

/// The cover tile on list cards (cover photo, else theme colour + monogram).
class DeliveryCover extends StatelessWidget {
  const DeliveryCover({super.key, required this.delivery, this.aspect = 16 / 9});

  final Json delivery;
  final double aspect;

  @override
  Widget build(BuildContext context) {
    final theme = delivery.str('theme', 'classic');
    final design = delivery.obj('design');
    final cover = design.strOrNull('coverUrl');
    final hue = design.number('hue', 110);
    final noir = theme == 'noir';
    final decoration = BoxDecoration(
      color: noir ? const Color(0xFF171717) : (theme == 'heirloom' ? const Color(0xFFF7F1E6) : null),
      gradient: theme == 'classic'
          ? LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [hueColor(hue, s: 0.35, l: 0.82), hueColor(hue, s: 0.30, l: 0.62)],
            )
          : null,
    );
    return AspectRatio(
      aspectRatio: aspect,
      child: DecoratedBox(
        decoration: decoration,
        child: Stack(fit: StackFit.expand, children: [
          if (cover != null)
            Opacity(
              opacity: noir ? 0.7 : 1,
              child: CachedNetworkImage(
                imageUrl: cover,
                fit: BoxFit.cover,
                fadeInDuration: const Duration(milliseconds: 220),
                errorWidget: (_, _, _) => const SizedBox.shrink(),
              ),
            )
          else
            Center(
              child: Text(
                deliveryMonogram(delivery.str('name')),
                style: TextStyle(
                  fontSize: 30,
                  fontWeight: FontWeight.w600,
                  color: noir ? Colors.white.withValues(alpha: 0.8) : const Color(0x990F172A),
                ),
              ),
            ),
          Positioned(
            top: 10,
            left: 10,
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
              decoration: BoxDecoration(
                color: Colors.white.withValues(alpha: 0.9),
                borderRadius: BorderRadius.circular(Radii.pill),
              ),
              child: Text(
                deliveryThemes[theme]?.label ?? theme,
                style: const TextStyle(fontSize: 11, fontWeight: FontWeight.w500, color: AppColors.inkSoft),
              ),
            ),
          ),
        ]),
      ),
    );
  }
}
