import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tab_bar.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/me.dart';
import '../../core/auth/session.dart';
import '../../core/nav/sections.dart';
import '../notifications/notifications.dart';
import '../onboarding/onboarding_screens.dart';

/// Signed-in frame: the role's bottom tabs plus "More".
class AppShell extends ConsumerWidget {
  const AppShell({super.key, required this.location, required this.child});

  final String location;
  final Widget child;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    final tabs = bottomTabsFor(me);
    var index = tabs.indexWhere((t) => location == t.path || location.startsWith('${t.path}/'));
    if (index < 0) index = tabs.length; // "More" for everything else
    final moreBadge = sectionsFor(me)
        .where((s) => !tabs.contains(s))
        .fold<int>(0, (sum, s) => sum + s.badgeCount(me));
    // Like the customer app: the bar belongs to the tabs. Pages opened on top
    // of them have a back button instead.
    final shell = GoRouter.of(context).routerDelegate.currentConfiguration.matches.lastOrNull;
    final onTab = shell is! ShellRouteMatch ||
        shell.matches.length < 2 ||
        // Sent back to a tab from a page this role can't open.
        shell.matches.last.matchedLocation == '/more' ||
        tabs.any((t) => t.path == shell.matches.last.matchedLocation);
    return Scaffold(
      extendBody: true,
      body: child,
      bottomNavigationBar: !onTab
          ? null
          : FloatingTabBar(
              index: index,
              onTap: (i) {
                HapticFeedback.selectionClick();
                context.go(i < tabs.length ? tabs[i].path : '/more');
              },
              items: [
                for (final tab in tabs)
                  TabItem(icon: _outlined(tab), selectedIcon: tab.icon, label: _short(tab.title), badge: tab.badgeCount(me)),
                TabItem(icon: Icons.grid_view_outlined, selectedIcon: Icons.grid_view_rounded, label: 'More', badge: moreBadge),
              ],
            ),
    );
  }

  static IconData _outlined(Section tab) => switch (tab.path) {
        '/home' => Icons.home_outlined,
        '/enquiries' => Icons.inbox_outlined,
        '/projects' => Icons.folder_outlined,
        '/schedule' => Icons.calendar_month_outlined,
        '/post-production' => Icons.movie_filter_outlined,
        '/contact-sheets' => Icons.photo_library_outlined,
        '/deliverables' => Icons.inventory_2_outlined,
        _ => tab.icon,
      };

  static String _short(String title) => switch (title) {
        'Crew schedule' => 'Schedule',
        'Post production' => 'Editing',
        'Contact Sheets' => 'Sheets',
        'Data backup' => 'Data',
        'Dashboard' => 'Home',
        _ => title,
      };
}

/// Every section the account can open, grouped like the web sidebar.
class MoreScreen extends ConsumerWidget {
  const MoreScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final me = ref.watch(meProvider);
    final theme = Theme.of(context);
    final groups = <String, List<Section>>{};
    for (final section in sectionsFor(me)) {
      groups.putIfAbsent(section.group, () => []).add(section);
    }
    return AppPage(
      title: 'More',
      showBack: false,
      actions: const [NotificationBell()],
      onRefresh: () => ref.read(sessionProvider.notifier).refresh(),
      slivers: [
        PageSliver(top: Space.lg, child: _StudioCard(me: me)),
        for (final entry in groups.entries) ...[
          PageSliver(top: Space.xl, child: SectionHeader(entry.key)),
          PageSliver(
            child: TileGrid(
              columns: 3,
              gap: Space.sm,
              children: [
                for (final section in entry.value)
                  SectionCard(
                    padding: const EdgeInsets.symmetric(vertical: Space.md, horizontal: Space.sm),
                    onTap: () => context.push(section.path),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      children: [
                        CountBadge(
                          count: section.badgeCount(me),
                          child: Container(
                            width: 46,
                            height: 46,
                            decoration: BoxDecoration(
                              color: Tone.primary.softOf(context),
                              borderRadius: BorderRadius.circular(15),
                            ),
                            child: Icon(section.icon, color: theme.colorScheme.primary, size: 23),
                          ),
                        ),
                        const SizedBox(height: Space.sm),
                        Text(
                          section.title,
                          textAlign: TextAlign.center,
                          maxLines: 2,
                          style: theme.textTheme.bodySmall?.copyWith(
                            color: theme.colorScheme.onSurface,
                            fontWeight: FontWeight.w500,
                          ),
                        ),
                      ],
                    ),
                  ),
              ],
            ),
          ),
        ],
        PageSliver(
          top: Space.xl,
          child: SectionCard(
            padding: EdgeInsets.zero,
            child: Column(
              children: [
                ListTile(
                  leading: const Icon(Icons.mail_outline_rounded),
                  title: const Text('Studio invites'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => showAppSheet<void>(context, builder: (_) => const InvitesSheet()),
                ),
                const Divider(),
                ListTile(
                  leading: const Icon(Icons.cloud_upload_outlined),
                  title: const Text('Uploads'),
                  trailing: const Icon(Icons.chevron_right_rounded),
                  onTap: () => context.push('/uploads'),
                ),
                const Divider(),
                ListTile(
                  leading: const Icon(Icons.logout_rounded, color: AppColors.danger),
                  title: const Text('Sign out', style: TextStyle(color: AppColors.danger)),
                  onTap: () async {
                    final sure = await confirmSheet(
                      context,
                      title: 'Sign out?',
                      message: 'You can sign back in any time with your WhatsApp number.',
                      confirmLabel: 'Sign out',
                      destructive: true,
                    );
                    if (sure) await ref.read(sessionProvider.notifier).signOut();
                  },
                ),
              ],
            ),
          ),
        ),
      ],
    );
  }
}

class _StudioCard extends ConsumerWidget {
  const _StudioCard({required this.me});

  final Me me;

  static const _roleLabels = {
    'owner': 'Owner',
    'manager': 'Manager',
    'editor': 'Editor',
    'crew': 'Crew',
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final canSwitch = me.studios.length > 1;
    return SectionCard(
      onTap: canSwitch ? () => _switch(context, ref) : null,
      child: Row(
        children: [
          Avatar(name: me.studioName ?? me.name, size: 56),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(me.studioName ?? 'Your studio', style: theme.textTheme.titleMedium),
                Text(
                  '${me.name} · ${_roleLabels[me.role] ?? me.role ?? ''}',
                  style: theme.textTheme.bodySmall,
                ),
              ],
            ),
          ),
          if (canSwitch)
            const StatusPill('Switch', tone: Tone.primary, icon: Icons.swap_horiz_rounded),
        ],
      ),
    );
  }

  void _switch(BuildContext context, WidgetRef ref) {
    showActionsSheet(
      context,
      title: 'Switch studio',
      actions: [
        for (final studio in me.studios)
          SheetAction(
            studio.id == me.studioId ? Icons.check_circle_rounded : Icons.storefront_rounded,
            '${studio.name} · ${_roleLabels[studio.role] ?? studio.role}',
            () async {
              if (studio.id == me.studioId) return;
              await ref.read(sessionProvider.notifier).switchStudio(studio.id);
              if (context.mounted) context.go(appHome(ref.read(meProvider)));
            },
          ),
      ],
    );
  }
}

/// Holder for a screen that isn't built yet in this build.
class ComingSoonScreen extends StatelessWidget {
  const ComingSoonScreen({super.key, required this.title});

  final String title;

  @override
  Widget build(BuildContext context) => AppPage(
        title: title,
        slivers: const [
          SliverFillRemaining(
            hasScrollBody: false,
            child: EmptyState(
              icon: Icons.construction_rounded,
              title: 'Coming in the next build',
              message: 'This screen is on its way. Use the website for it meanwhile.',
            ),
          ),
        ],
      );
}
