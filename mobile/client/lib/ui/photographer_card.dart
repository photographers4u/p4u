import 'package:flutter/material.dart';

import '../data/photographer.dart';
import 'heart_button.dart';
import 'kit.dart';

String metaLine(List<String?> parts) => parts.nonNulls.where((p) => p.isNotEmpty).join(' · ');

/// Result card: a three-photo mosaic of real work, then who it is and the
/// starting price. [compact] shows one cover photo instead (Home carousel).
class PhotographerCard extends StatelessWidget {
  const PhotographerCard(this.item, {super.key, required this.onTap, this.speciality, this.compact = false});

  final Photographer item;
  final VoidCallback onTap;

  /// Speciality to name (the matching one under a category filter).
  final String? speciality;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final pics = item.uploads.isNotEmpty ? item.uploads : [?item.cover];
    final Widget photos = !compact && pics.length >= 3
        ? SizedBox(
            height: 213,
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Expanded(flex: 2, child: NetImage(pics[0], height: 213)),
              const SizedBox(width: 3),
              Expanded(
                child: Column(children: [
                  NetImage(pics[1], width: double.infinity, height: 105),
                  const SizedBox(height: 3),
                  NetImage(pics[2], width: double.infinity, height: 105),
                ]),
              ),
            ]),
          )
        : NetImage(pics.firstOrNull, width: double.infinity, height: compact ? 160 : 213);

    return Material(
      color: Colors.white,
      shape: const RoundedRectangleBorder(borderRadius: R.card, side: BorderSide(color: C.line)),
      clipBehavior: Clip.antiAlias,
      child: Stack(children: [
        InkWell(
          onTap: onTap,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            photos,
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
              child: Row(children: [
                NetImage(item.avatar, width: 44, height: 44, radius: R.xl, background: C.line),
                const SizedBox(width: 12),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Row(children: [
                      Flexible(
                        child: Text(titleCase(item.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(16, C.heading, w600)),
                      ),
                      if (item.verified) ...[
                        const SizedBox(width: 6),
                        const Icon(Icons.verified_rounded, size: 16, color: C.brand, semanticLabel: 'Verified'),
                      ],
                    ]),
                    Text(
                      metaLine([speciality ?? item.speciality, item.city, item.experience]),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: ts(13, C.body),
                    ),
                  ]),
                ),
                if (item.startingPrice case final price?) ...[
                  const SizedBox(width: 12),
                  Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                    Text('From', style: ts(11, C.subtle)),
                    Text(price, style: ts(15, C.heading, w600)),
                  ]),
                ],
              ]),
            ),
          ]),
        ),
        Positioned(top: 10, right: 10, child: HeartButton(id: item.id, name: item.name)),
      ]),
    );
  }
}

/// Card-shaped placeholder that gently pulses while photographers load.
class SkeletonCard extends StatefulWidget {
  const SkeletonCard({super.key});

  @override
  State<SkeletonCard> createState() => _SkeletonCardState();
}

class _SkeletonCardState extends State<SkeletonCard> with SingleTickerProviderStateMixin {
  late final _pulse = AnimationController(
    vsync: this,
    duration: const Duration(milliseconds: 700),
    lowerBound: 0.55,
  )..repeat(reverse: true);

  @override
  void dispose() {
    _pulse.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    Widget bar(double width) => Container(
          width: width,
          height: 12,
          decoration: const BoxDecoration(color: C.hairline, borderRadius: R.pill),
        );
    return Semantics(
      label: 'Loading',
      child: FadeTransition(
        opacity: _pulse,
        child: Container(
          decoration: BoxDecoration(borderRadius: R.card, border: Border.all(color: C.line)),
          clipBehavior: Clip.antiAlias,
          child: Column(mainAxisSize: MainAxisSize.min, children: [
            Container(height: 160, color: C.hairline),
            Padding(
              padding: const EdgeInsets.fromLTRB(16, 12, 16, 14),
              child: Row(children: [
                Container(
                  width: 44,
                  height: 44,
                  decoration: const BoxDecoration(color: C.hairline, borderRadius: R.xl),
                ),
                const SizedBox(width: 12),
                Column(crossAxisAlignment: CrossAxisAlignment.start, children: [bar(150), const SizedBox(height: 8), bar(100)]),
              ]),
            ),
          ]),
        ),
      ),
    );
  }
}
