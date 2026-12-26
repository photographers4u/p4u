import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:p4u_core/ui/tokens.dart';

import '../../core/auth/me.dart';
import '../notifications/notifications.dart';

/// Home's banner: a tilted contact sheet of photos drifting behind the
/// greeting, with the "add" pill floating over its lower edge.
class HeroBanner extends StatelessWidget {
  const HeroBanner({super.key, required this.greeting, required this.me, required this.today, required this.onAdd});

  final String greeting;
  final Me me;

  /// One line about the day, e.g. "3 things need you".
  final String today;
  final VoidCallback onAdd;

  @override
  Widget build(BuildContext context) {
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Stack(children: [
        Positioned.fill(
          bottom: 28,
          child: ClipRRect(
            borderRadius: const BorderRadius.vertical(bottom: Radius.circular(28)),
            child: Stack(fit: StackFit.expand, children: const [
              ColoredBox(color: AppColors.ink),
              ExcludeSemantics(child: _PhotoWall()),
              // One soft veil, a little deeper under the words: no hard edge
              // between the dark side and the photos.
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    stops: [0, 0.25, 0.5, 0.75, 1],
                    colors: [Color(0xC70F172A), Color(0xBA0F172A), Color(0x9E0F172A), Color(0x780F172A), Color(0x590F172A)],
                  ),
                ),
              ),
              // And at the top and bottom, for the status bar and buttons.
              DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    stops: [0, 0.2, 0.45, 0.75, 1],
                    colors: [Color(0x660F172A), Color(0x330F172A), Color(0x000F172A), Color(0x4D0F172A), Color(0x800F172A)],
                  ),
                ),
              ),
            ]),
          ),
        ),
        Padding(
          padding: EdgeInsets.fromLTRB(Space.page, MediaQuery.paddingOf(context).top + 8, Space.page, 0),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              ClipRRect(
                borderRadius: BorderRadius.circular(8),
                child: ColoredBox(color: Colors.white, child: Image.asset('assets/brand/logo.png', width: 32, height: 32)),
              ),
              const SizedBox(width: Space.sm),
              Expanded(
                child: Text(
                  me.studioName ?? 'Photographers4U',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Colors.white, fontSize: 15, fontWeight: FontWeight.w600),
                ),
              ),
              const NotificationBell(color: Colors.white),
            ]),
            const SizedBox(height: 44),
            FractionallySizedBox(
              widthFactor: 0.8,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Semantics(
                  header: true,
                  child: Text(
                    '$greeting,\n${me.firstName}',
                    maxLines: 3,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(color: Colors.white, fontSize: 30, height: 1.22, fontWeight: FontWeight.w700, letterSpacing: -0.6),
                  ),
                ),
                const SizedBox(height: 6),
                Text(
                  today,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(color: Color(0xFFF1F5F9), fontSize: 14, height: 1.4, fontWeight: FontWeight.w500),
                ),
              ]),
            ),
            const SizedBox(height: 28),
            _AddPill(onTap: onAdd),
          ]),
        ),
      ]),
    );
  }
}

class _AddPill extends StatelessWidget {
  const _AddPill({required this.onTap});

  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(Radii.pill),
        boxShadow: const [BoxShadow(color: Color(0x290F172A), blurRadius: 20, offset: Offset(0, 10))],
      ),
      child: Material(
        color: scheme.surface,
        shape: const StadiumBorder(),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: SizedBox(
            height: 56,
            child: Row(children: [
              const SizedBox(width: 20),
              Expanded(
                child: Text.rich(
                  TextSpan(text: 'Add an ', children: [
                    TextSpan(text: 'enquiry or project', style: TextStyle(color: scheme.onSurface, fontWeight: FontWeight.w600)),
                  ]),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 15, color: scheme.onSurfaceVariant),
                ),
              ),
              const CircleAvatar(radius: 22, backgroundColor: AppColors.primary, child: Icon(Icons.add_rounded, color: Colors.white)),
              const SizedBox(width: 6),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Four tilted columns of photos drifting slowly up and down in a loop.
/// Stands still when the phone asks for reduced motion.
class _PhotoWall extends StatefulWidget {
  const _PhotoWall();

  @override
  State<_PhotoWall> createState() => _PhotoWallState();
}

class _PhotoWallState extends State<_PhotoWall> with SingleTickerProviderStateMixin {
  static const _width = 104.0;
  static const _height = 136.0;
  static const _gap = 8.0;

  /// Photo numbers per column; negative = one the client hearted.
  static const _columns = [
    [6, 2, 7, 3],
    [4, -7, 2, 5],
    [-1, 6, 3, -2],
    [3, -5, 1, 4],
  ];
  static const _loop = (_height + _gap) * 4;

  late final _drift = AnimationController(vsync: this, duration: const Duration(seconds: 80));

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (MediaQuery.disableAnimationsOf(context)) {
      _drift.stop();
    } else if (!_drift.isAnimating) {
      _drift.repeat();
    }
  }

  @override
  void dispose() {
    _drift.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => RepaintBoundary(
        child: OverflowBox(
          alignment: Alignment.centerRight,
          minWidth: 0,
          maxWidth: double.infinity,
          minHeight: 0,
          maxHeight: double.infinity,
          child: Transform.translate(
            offset: const Offset(44, 0),
            child: Transform.rotate(
              angle: 12 * math.pi / 180,
              child: SizedBox(
                width: (_width + _gap) * _columns.length,
                height: 620,
                child: ClipRect(
                  child: Row(children: [
                    for (final (i, column) in _columns.indexed)
                      Padding(padding: const EdgeInsets.only(right: _gap), child: _column(column, up: i.isEven)),
                  ]),
                ),
              ),
            ),
          ),
        ),
      );

  Widget _column(List<int> photos, {required bool up}) => SizedBox(
        width: _width,
        height: 620,
        child: AnimatedBuilder(
          animation: _drift,
          // Three rounds of the same photos, so the loop never shows a seam.
          child: Column(children: [
            for (var round = 0; round < 3; round++)
              for (final n in photos) _photo(n),
          ]),
          builder: (_, child) {
            final t = up ? _drift.value : 1 - _drift.value;
            return OverflowBox(
              alignment: Alignment.topCenter,
              maxHeight: double.infinity,
              child: Transform.translate(offset: Offset(0, -_loop * t), child: child),
            );
          },
        ),
      );

  Widget _photo(int n) => Container(
        width: _width,
        height: _height,
        margin: const EdgeInsets.only(bottom: _gap),
        clipBehavior: Clip.antiAlias,
        decoration: BoxDecoration(borderRadius: BorderRadius.circular(16), color: const Color(0xFF1E293B)),
        child: Stack(fit: StackFit.expand, children: [
          Image.asset('assets/hero/${n.abs()}.jpg', fit: BoxFit.cover),
          if (n < 0)
            const Positioned(
              right: 8,
              bottom: 8,
              child: CircleAvatar(
                radius: 12,
                backgroundColor: Colors.white,
                child: Icon(Icons.favorite_rounded, size: 14, color: Color(0xFFE11D48)),
              ),
            ),
        ]),
      );
}
