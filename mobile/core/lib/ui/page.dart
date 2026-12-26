import 'package:flutter/material.dart';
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

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final canPop = showBack ?? Navigator.of(context).canPop();
    Widget scroll = CustomScrollView(
      controller: controller,
      physics: const AlwaysScrollableScrollPhysics(),
      slivers: [
        SliverAppBar.medium(
          pinned: true,
          automaticallyImplyLeading: canPop,
          title: Text(title, maxLines: 1, overflow: TextOverflow.ellipsis),
          actions: [...actions, const SizedBox(width: Space.xs)],
          bottom: header,
        ),
        if (subtitle != null)
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(
                Space.page,
                0,
                Space.page,
                Space.md,
              ),
              child: Text(subtitle!, style: theme.textTheme.bodySmall),
            ),
          ),
        ...slivers,
        // Room above the nav bar / FAB.
        SliverToBoxAdapter(
          child: SizedBox(
            height: floatingActionButton != null ? 96 : Space.xxl,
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
    return Scaffold(
      body: scroll,
      floatingActionButton: floatingActionButton,
      bottomNavigationBar: bottomBar,
    );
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
    this.top = Space.sm,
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
      padding: const EdgeInsets.fromLTRB(Space.page, Space.sm, Space.page, 0),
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
  const PinnedBar({super.key, required this.child, this.height = 52});

  final Widget child;
  final double height;

  @override
  Size get preferredSize => Size.fromHeight(height);

  @override
  Widget build(BuildContext context) => SizedBox(
        height: height,
        child: Align(alignment: Alignment.centerLeft, child: child),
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
