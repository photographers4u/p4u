import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/nav/sections.dart';

class NotificationsState {
  const NotificationsState({this.items = const [], this.unread = 0});

  final List<Json> items;
  final int unread;
}

/// Bell list. Polls every minute while the app is open; a push (once
/// Firebase is on) triggers an immediate refresh.
class NotificationsController extends AsyncNotifier<NotificationsState> {
  Timer? _poll;

  @override
  Future<NotificationsState> build() async {
    _poll?.cancel();
    _poll = Timer.periodic(const Duration(seconds: 60), (_) => refresh());
    ref.onDispose(() => _poll?.cancel());
    return _load();
  }

  Future<NotificationsState> _load() async {
    final data = await ref.read(apiProvider).get('/notification');
    return NotificationsState(
      items: data.list('notifications'),
      unread: data.integer('unreadCount'),
    );
  }

  Future<void> refresh() async {
    try {
      state = AsyncData(await _load());
    } catch (_) {
      // Keep the last list on a failed background refresh.
    }
  }

  Future<void> markRead(String id) async {
    await ref.read(apiProvider).post('/notification/$id/read');
    await refresh();
  }

  Future<void> markAllRead() async {
    await ref.read(apiProvider).post('/notification/read-all');
    await refresh();
  }
}

final notificationsProvider =
    AsyncNotifierProvider<NotificationsController, NotificationsState>(
  NotificationsController.new,
);

/// Opens a notification's web link inside the app when it maps to a
/// screen, else in the browser.
Future<void> openNotificationLink(BuildContext context, String? link) async {
  final route = appRouteForLink(link);
  if (route != null) {
    context.push(route);
    return;
  }
  if (link == null || link.isEmpty) return;
  final uri = link.startsWith('http') ? Uri.parse(link) : Uri.parse('${AppConfig.siteBase}$link');
  await launchUrl(uri, mode: LaunchMode.externalApplication);
}

class NotificationBell extends ConsumerWidget {
  const NotificationBell({super.key, this.color});

  final Color? color;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final unread = ref.watch(notificationsProvider).value?.unread ?? 0;
    return IconButton(
      tooltip: 'Notifications',
      onPressed: () => context.push('/notifications'),
      icon: CountBadge(
        count: unread,
        child: Icon(Icons.notifications_none_rounded, color: color),
      ),
    );
  }
}

class NotificationsScreen extends ConsumerWidget {
  const NotificationsScreen({super.key});

  IconData _icon(String type) {
    if (type.contains('enquir') || type.contains('lead')) return Icons.inbox_rounded;
    if (type.contains('sheet')) return Icons.photo_library_rounded;
    if (type.contains('invoice') || type.contains('payment')) return Icons.receipt_long_rounded;
    if (type.contains('review')) return Icons.star_rounded;
    if (type.contains('request')) return Icons.forum_rounded;
    if (type.contains('invite') || type.contains('team')) return Icons.group_add_rounded;
    if (type.contains('photographer')) return Icons.verified_rounded;
    if (type.contains('contract')) return Icons.draw_rounded;
    return Icons.notifications_rounded;
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final state = ref.watch(notificationsProvider);
    final controller = ref.read(notificationsProvider.notifier);
    final unread = state.value?.unread ?? 0;
    return AppPage(
      title: 'Notifications',
      onRefresh: controller.refresh,
      actions: [
        if (unread > 0)
          TextButton(
            onPressed: () => runAction(context, controller.markAllRead, success: 'All caught up'),
            child: const Text('Mark all read'),
          ),
      ],
      slivers: asyncSlivers(
        state,
        onRetry: () => ref.invalidate(notificationsProvider),
        (data) => [
          if (data.items.isEmpty)
            const SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.notifications_off_rounded,
                title: "You're all caught up",
                message: 'New enquiries, client selections and payments show up here.',
              ),
            )
          else
            PageList(
              gap: Space.sm,
              itemCount: data.items.length,
              itemBuilder: (context, index) {
                final item = data.items[index];
                final read = item['readAt'] != null;
                final theme = Theme.of(context);
                return SectionCard(
                  padding: const EdgeInsets.all(Space.md),
                  color: read ? null : AppColors.primarySoft.withValues(alpha: theme.brightness == Brightness.dark ? 0.08 : 1),
                  onTap: () async {
                    if (!read) unawaited(controller.markRead(item.str('id')));
                    await openNotificationLink(context, item.strOrNull('link'));
                  },
                  child: Row(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Container(
                        padding: const EdgeInsets.all(8),
                        decoration: BoxDecoration(
                          color: theme.colorScheme.primary.withValues(alpha: 0.1),
                          shape: BoxShape.circle,
                        ),
                        child: Icon(_icon(item.str('type')), size: 18, color: theme.colorScheme.primary),
                      ),
                      const SizedBox(width: Space.md),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              item.str('title'),
                              style: theme.textTheme.bodyMedium?.copyWith(
                                fontWeight: read ? FontWeight.w500 : FontWeight.w600,
                              ),
                            ),
                            if (item.strOrNull('body') != null)
                              Text(item.str('body'), style: theme.textTheme.bodySmall, maxLines: 3, overflow: TextOverflow.ellipsis),
                            const SizedBox(height: 2),
                            Text(Fmt.ago(item.date('createdAt')), style: theme.textTheme.bodySmall?.copyWith(fontSize: 11)),
                          ],
                        ),
                      ),
                      if (!read)
                        Container(
                          margin: const EdgeInsets.only(top: 6, left: 6),
                          width: 8,
                          height: 8,
                          decoration: BoxDecoration(color: theme.colorScheme.primary, shape: BoxShape.circle),
                        ),
                    ],
                  ),
                );
              },
            ),
        ],
      ),
    );
  }
}
