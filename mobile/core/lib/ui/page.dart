import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shimmer/shimmer.dart';

import '../api/api_client.dart';
import 'tokens.dart';
import 'widgets.dart';

/// Every screen: ONE vertical CustomScrollView (rule 1), a large title that
/// collapses on scroll, pull to refresh, and slivers for the content.
class AppPage extends StatelessWidget {
  const AppPage({
    super.key,
    required this.title,
    required this.slivers,
    this.subtitle,
    this.actions = const [],
    this.onRefresh,
    this.header,
    this.floatingActionButton,
    this.bottomBar,
    this.showBack,
    this.controller,
    this.hero,
  });

  final String title;
  final String? subtitle;
  final List<Widget> actions;
  final List<Widget> slivers;
  final Future<void> Function()? onRefresh;

  /// Pinned under the title (tabs, filter chips, search).
  final PreferredSizeWidget? header;
  final Widget? floatingActionButton;
  final Widget? bottomBar;
  final bool? showBack;
  final ScrollController? controller;

  /// Replaces the title bar (Home's header).
  final Widget? hero;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final padding = MediaQuery.paddingOf(context);
    // Height of a floating tab bar over this page, if there is one.
    final overlap = math.max(0.0, padding.bottom - MediaQuery.viewPaddingOf(context).bottom);
    final canPop = showBack ?? Navigator.of(context).canPop();
    final edge = Border(bottom: BorderSide(color: theme.colorScheme.outline));
    final trailing = [...actions, const SizedBox(width: Space.xs)];
    Widget scroll = CustomScrollView(
      controller: controller,
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        if (hero != null)
          SliverToBoxAdapter(child: _HeroMark(child: hero!))
        else if (canPop)
          SliverAppBar.medium(
            pinned: true,
            shape: edge,
            title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
            actions: trailing,
            bottom: header,
          )
        else
          // A tab's own page: big title on the same line as its buttons.
          SliverAppBar(
            pinned: true,
            automaticallyImplyLeading: false,
            toolbarHeight: 72,
            titleSpacing: Space.page,
            shape: edge,
            title: FittedBox(
              fit: BoxFit.scaleDown,
              child: Text(title, style: theme.textTheme.headlineSmall),
            ),
            actions: trailing,
            bottom: header,
          ),
        if (subtitle != null)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(
                Space.page,
                Space.lg,
                Space.page,
                Space.xs,
              ),
              child: Text(subtitle!, style: theme.textTheme.bodySmall),
            ),
          ),
        if (hero == null) const SliverToBoxAdapter(child: SizedBox(height: Space.sm)),
        ...slivers,
        // Room above the nav bar / FAB.
        SliverToBoxAdapter(
          child: SizedBox(
            height: padding.bottom + (floatingActionButton != null ? 88 : Space.xxl),
          ),
        ),
      ],
    );
    if (onRefresh != null) {
      scroll = RefreshIndicator(
        onRefresh: onRefresh!,
        edgeOffset: 120,
        child: scroll,
      );
    }
    if (hero != null) scroll = _HeroStatusBar(child: scroll);
    return Scaffold(
      body: scroll,
      floatingActionButton: floatingActionButton == null
          ? null
          : Padding(padding: EdgeInsets.only(bottom: overlap), child: floatingActionButton),
      bottomNavigationBar: bottomBar,
    );
  }
}

/// Finds the hero's height for [_HeroStatusBar].
class _HeroMark extends StatelessWidget {
  const _HeroMark({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) =>
      KeyedSubtree(key: context.findAncestorStateOfType<_HeroStatusBarState>()?._hero, child: child);
}

/// The hero colours the clock and battery for itself. Once it has scrolled
/// away, a strip in the page's colour takes over, so they stay readable and
/// the page doesn't run underneath them.
class _HeroStatusBar extends StatefulWidget {
  const _HeroStatusBar({required this.child});

  final Widget child;

  @override
  State<_HeroStatusBar> createState() => _HeroStatusBarState();
}

class _HeroStatusBarState extends State<_HeroStatusBar> {
  /// The part of the hero below its picture (half of the floating pill).
  static const _overhang = 28.0;

  final _hero = GlobalKey();
  bool _past = false;

  bool _onScroll(ScrollNotification n) {
    final height = _hero.currentContext?.size?.height;
    if (n.depth != 0 || n.metrics.axis != Axis.vertical || height == null) return false;
    final past = n.metrics.pixels > height - _overhang - MediaQuery.paddingOf(context).top;
    if (past != _past) setState(() => _past = past);
    return false;
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Stack(children: [
      Positioned.fill(
        child: NotificationListener<ScrollNotification>(onNotification: _onScroll, child: widget.child),
      ),
      if (_past)
        Positioned(
          top: 0,
          left: 0,
          right: 0,
          height: MediaQuery.paddingOf(context).top,
          child: AnnotatedRegion<SystemUiOverlayStyle>(
            value: theme.appBarTheme.systemOverlayStyle ?? SystemUiOverlayStyle.dark,
            child: ColoredBox(color: theme.scaffoldBackgroundColor),
          ),
        ),
    ]);
  }
}

/// Padding every content sliver uses.
class PageSliver extends StatelessWidget {
  const PageSliver({super.key, required this.child, this.top = 0});

  final Widget child;
  final double top;

  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: EdgeInsets.fromLTRB(Space.page, top, Space.page, 0),
        sliver: SliverToBoxAdapter(child: child),
      );
}

/// A list of items as a sliver with gaps (no inner scroll view).
class PageList extends StatelessWidget {
  const PageList({
    super.key,
    required this.itemCount,
    required this.itemBuilder,
    this.gap = Space.md,
    this.top = Space.md,
  });

  final int itemCount;
  final IndexedWidgetBuilder itemBuilder;
  final double gap;
  final double top;

  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: EdgeInsets.fromLTRB(Space.page, top, Space.page, 0),
        sliver: SliverList.separated(
          itemCount: itemCount,
          itemBuilder: itemBuilder,
          separatorBuilder: (_, _) => SizedBox(height: gap),
        ),
      );
}

/// Slivers for an async load: shimmer while loading, a retry card on error.
List<Widget> asyncSlivers<T>(
  AsyncValue<T> value,
  List<Widget> Function(T data) builder, {
  VoidCallback? onRetry,
  int skeletons = 5,
}) {
  // Keep showing the last data during a refresh.
  if (value.hasValue) return builder(value.requireValue);
  if (value.hasError) {
    return [
      SliverFillRemaining(
        hasScrollBody: false,
        child: ErrorState(
          message: ApiException.from(value.error!).message,
          onRetry: onRetry,
        ),
      ),
    ];
  }
  return [SkeletonSliver(count: skeletons)];
}

class SkeletonSliver extends StatelessWidget {
  const SkeletonSliver({super.key, this.count = 5, this.height = 84});

  final int count;
  final double height;

  @override
  Widget build(BuildContext context) {
    final dark = Theme.of(context).brightness == Brightness.dark;
    return SliverPadding(
      padding: const EdgeInsets.fromLTRB(Space.page, Space.lg, Space.page, 0),
      sliver: SliverList.separated(
        itemCount: count,
        separatorBuilder: (_, _) => const SizedBox(height: Space.md),
        itemBuilder: (_, _) => Shimmer.fromColors(
          baseColor: dark ? AppColors.darkCard : const Color(0xFFEFF2F6),
          highlightColor: dark ? AppColors.darkLine : Colors.white,
          child: Container(
            height: height,
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: Radii.card,
            ),
          ),
        ),
      ),
    );
  }
}

/// Pinned header holding a horizontal chip row or tabs under the app bar.
class PinnedBar extends StatelessWidget implements PreferredSizeWidget {
  const PinnedBar({super.key, required this.child, this.height = 58});

  final Widget child;
  final double height;

  @override
  Size get preferredSize => Size.fromHeight(height);

  @override
  Widget build(BuildContext context) => SizedBox(
        height: height,
        child: Align(alignment: Alignment.centerLeft, child: OneLine(child: child)),
      );
}

/// Shows "Show more" at the end of a list the server pages by `limit`.
class LoadMoreSliver extends StatelessWidget {
  const LoadMoreSliver({
    super.key,
    required this.visible,
    required this.onPressed,
  });

  final bool visible;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    if (!visible) return const SliverToBoxAdapter(child: SizedBox.shrink());
    return SliverToBoxAdapter(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          Space.page,
          Space.lg,
          Space.page,
          0,
        ),
        child: OutlinedButton(onPressed: onPressed, child: const Text('Show more')),
      ),
    );
  }
}
