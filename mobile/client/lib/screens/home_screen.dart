import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../data/client_api.dart';
import '../state/prefs.dart';
import '../ui/kit.dart';
import '../ui/photographer_card.dart';
import '../ui/tab_shell.dart';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  static const _tiles = <(String label, String slug, String? image, IconData? icon, Color? tint)>[
    ('Wedding', 'wedding', 'wedding', null, null),
    ('Couple shoot', 'couple-shoot', 'couple', null, null),
    ('Portrait', 'portrait', 'portrait', null, null),
    ('Fashion', 'fashion-model', 'fashion', null, null),
    ('Maternity', 'maternity-shoot', null, Icons.pregnant_woman_rounded, Color(0xFFDDE7E2)),
    ('Baby shoot', 'baby-shoot', null, Icons.child_care_rounded, Color(0xFFE5E1EC)),
    ('Event', 'event', null, Icons.celebration_rounded, Color(0xFFE8E2D9)),
  ];

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final city = ref.watch(prefsProvider.select((p) => p.city));
    final featured = ref.watch(featuredProvider(city));
    final cardWidth = (MediaQuery.sizeOf(context).width - 56).clamp(260.0, 420.0);

    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        body: RefreshIndicator(
          edgeOffset: MediaQuery.paddingOf(context).top,
          onRefresh: () => ref.refresh(featuredProvider(city).future).then((_) {}, onError: (_) {}),
          child: ListView(
            padding: EdgeInsets.only(bottom: tabBarSpace(context)),
            children: [
              const _Hero(),
              const SizedBox(height: 24),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Text('What are you shooting?', style: ts(18, C.heading, w600)),
              ),
              const SizedBox(height: 12),
              SingleChildScrollView(
                scrollDirection: Axis.horizontal,
                padding: const EdgeInsets.symmetric(horizontal: 20),
                child: Row(spacing: 10, children: [
                  for (final (label, slug, image, icon, tint) in _tiles)
                    Semantics(
                      button: true,
                      child: GestureDetector(
                        behavior: HitTestBehavior.opaque,
                        onTap: () => context.push('/results?category=$slug'),
                        child: SizedBox(
                          width: 112,
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            ClipRRect(
                              borderRadius: R.xxl,
                              child: image != null
                                  ? Image.asset('assets/home/$image.jpg', width: 112, height: 116, fit: BoxFit.cover)
                                  : Container(width: 112, height: 116, color: tint, child: Icon(icon, size: 36, color: C.slate)),
                            ),
                            const SizedBox(height: 8),
                            Text(label, style: ts(14, C.heading, w500)),
                          ]),
                        ),
                      ),
                    ),
                ]),
              ),
              const SizedBox(height: 22),
              Padding(
                padding: const EdgeInsets.only(left: 20, right: 8),
                child: Row(children: [
                  Expanded(
                    child: Text(
                      city == null ? 'Featured photographers' : 'Featured in $city',
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                      style: ts(18, C.heading, w600),
                    ),
                  ),
                  TextButton(onPressed: () => context.push('/results'), child: const Text('See all')),
                ]),
              ),
              const SizedBox(height: 4),
              switch (featured) {
                AsyncValue(isLoading: true, hasValue: false) => Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: SizedBox(width: cardWidth, child: const SkeletonCard()),
                  ),
                AsyncValue(:final value?) when value.isNotEmpty => SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Row(spacing: 12, children: [
                      for (final p in value)
                        SizedBox(
                          width: cardWidth,
                          child: PhotographerCard(p, compact: true, onTap: () => context.push('/p/${p.slug}')),
                        ),
                    ]),
                  ),
                AsyncValue(hasValue: true) => Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Notice(
                      icon: Icons.location_on_outlined,
                      title: city == null ? 'No photographers yet' : 'No photographers in $city yet',
                      body: city == null
                          ? 'New verified photographers appear here.'
                          : 'Try another city, or see everyone across India.',
                      action: city == null ? null : 'Change',
                      onAction: () => context.push('/city'),
                    ),
                  ),
                _ => Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 20),
                    child: Notice(
                      icon: Icons.wifi_off_rounded,
                      title: "Couldn't load",
                      body: 'Check your connection and try again.',
                      action: 'Retry',
                      onAction: () => ref.invalidate(featuredProvider(city)),
                    ),
                  ),
              },
            ],
          ),
        ),
      ),
    );
  }
}

class _Hero extends ConsumerWidget {
  const _Hero();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final place = ref.watch(prefsProvider.select((p) => p.place));
    final top = MediaQuery.paddingOf(context).top;
    return SizedBox(
      height: top + 286 + 28,
      child: Stack(children: [
        Positioned.fill(
          bottom: 28,
          child: ClipRRect(
            borderRadius: const BorderRadius.vertical(bottom: Radius.circular(28)),
            child: Stack(fit: StackFit.expand, children: [
              Image.asset('assets/home/hero-garden.jpg', fit: BoxFit.cover, excludeFromSemantics: true),
              const DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    stops: [0, 0.35, 0.45, 1],
                    colors: [Color(0x800F172A), Color(0x000F172A), Color(0x000F172A), Color(0xBF0F172A)],
                  ),
                ),
              ),
            ]),
          ),
        ),
        Positioned(
          top: top + 8,
          left: 20,
          right: 20,
          child: Row(children: [
            ClipRRect(
              borderRadius: const BorderRadius.all(Radius.circular(8)),
              child: ColoredBox(color: Colors.white, child: Image.asset('assets/brand/logo.png', width: 32, height: 32)),
            ),
            const SizedBox(width: 8),
            Expanded(
              child: Text('Photographers4U', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(15, Colors.white, w600)),
            ),
            Material(
              color: Colors.white.withValues(alpha: 0.95),
              borderRadius: R.pill,
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => context.push('/city'),
                child: Container(
                  height: 38,
                  constraints: const BoxConstraints(maxWidth: 170),
                  padding: const EdgeInsets.symmetric(horizontal: 10),
                  child: Row(mainAxisSize: MainAxisSize.min, spacing: 4, children: [
                    const Icon(Icons.location_on_outlined, size: 16, color: C.brand),
                    Flexible(
                      child: Text(place, maxLines: 1, overflow: TextOverflow.ellipsis, semanticsLabel: 'City: $place. Change', style: ts(13, C.heading, w600)),
                    ),
                    const Icon(Icons.expand_more_rounded, size: 16, color: C.heading),
                  ]),
                ),
              ),
            ),
          ]),
        ),
        Positioned(
          left: 20,
          right: 40,
          bottom: 78,
          child: Semantics(
            header: true,
            child: Text(
              "Who's shooting your next big moment?",
              style: ts(28, Colors.white, w700, 34).copyWith(letterSpacing: -0.5),
            ),
          ),
        ),
        Positioned(
          left: 16,
          right: 16,
          bottom: 2,
          child: DecoratedBox(
            decoration: const BoxDecoration(
              borderRadius: R.pill,
              boxShadow: [BoxShadow(color: Color(0x290F172A), blurRadius: 20, offset: Offset(0, 10))],
            ),
            child: Material(
              color: Colors.white,
              borderRadius: R.pill,
              clipBehavior: Clip.antiAlias,
              child: InkWell(
                onTap: () => context.go('/search?focus=${DateTime.now().millisecondsSinceEpoch}'),
                child: SizedBox(
                  height: 56,
                  child: Row(children: [
                    const SizedBox(width: 20),
                    Expanded(
                      child: Text.rich(
                        TextSpan(text: 'Search by ', style: ts(15, C.subtle), children: [
                          TextSpan(text: 'name, studio or style', style: ts(15, C.heading, w600)),
                        ]),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                      ),
                    ),
                    const CircleAvatar(radius: 22, backgroundColor: C.brand, child: Icon(Icons.search_rounded, color: Colors.white)),
                    const SizedBox(width: 6),
                  ]),
                ),
              ),
            ),
          ),
        ),
      ]),
    );
  }
}
