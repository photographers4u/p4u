import 'package:flutter/material.dart';

import '../auth/me.dart';

/// One destination in the app (a sidebar item on the web).
class Section {
  const Section({
    required this.title,
    required this.path,
    required this.icon,
    required this.group,
    this.permission = Perm.studioManage,
    this.badge,
    this.ownStudioOnly = false,
  });

  final String title;
  final String path;
  final IconData icon;
  final String group;
  final String permission;

  /// 'requests' or 'followUps' from /me badges.
  final String? badge;
  final bool ownStudioOnly;

  int badgeCount(Me me) => switch (badge) {
        'requests' => me.requestsBadge,
        'followUps' => me.followUpsBadge,
        _ => 0,
      };
}

/// Same items and permissions as src/components/studio/studio-sidebar.tsx.
const _work = [
  Section(title: 'Dashboard', path: '/home', icon: Icons.space_dashboard_rounded, group: 'Work'),
  Section(title: 'Enquiries', path: '/enquiries', icon: Icons.inbox_rounded, group: 'Work'),
  Section(title: 'Follow-ups', path: '/follow-ups', icon: Icons.event_available_rounded, group: 'Work', badge: 'followUps'),
  Section(title: 'Quotations', path: '/quotations', icon: Icons.request_quote_rounded, group: 'Work'),
  Section(title: 'Projects', path: '/projects', icon: Icons.folder_open_rounded, group: 'Work'),
  Section(title: 'Crew schedule', path: '/schedule', icon: Icons.calendar_month_rounded, group: 'Work', permission: Perm.scheduleView),
  Section(title: 'Post production', path: '/post-production', icon: Icons.movie_filter_rounded, group: 'Work', permission: Perm.productionManage),
  Section(title: 'Deliverables', path: '/deliverables', icon: Icons.inventory_2_rounded, group: 'Work', permission: Perm.productionManage),
  Section(title: 'Contact Sheets', path: '/contact-sheets', icon: Icons.photo_library_rounded, group: 'Work', permission: Perm.productionManage),
  Section(title: 'Client requests', path: '/requests', icon: Icons.forum_rounded, group: 'Work', badge: 'requests'),
  Section(title: 'Data backup', path: '/data', icon: Icons.storage_rounded, group: 'Work', permission: Perm.dataManage),
  Section(title: 'Invoices', path: '/invoices', icon: Icons.receipt_long_rounded, group: 'Work'),
  Section(title: 'Finances', path: '/finances', icon: Icons.account_balance_wallet_rounded, group: 'Work'),
];

const _studio = [
  Section(title: 'Team', path: '/team', icon: Icons.groups_rounded, group: 'Studio', permission: Perm.teamManage),
  Section(title: 'Plans & billing', path: '/billing', icon: Icons.credit_card_rounded, group: 'Studio', permission: Perm.billingManage),
  Section(title: 'Settings', path: '/settings', icon: Icons.settings_rounded, group: 'Studio', permission: Perm.settingsManage),
  Section(title: 'How it works', path: '/how-it-works', icon: Icons.play_circle_rounded, group: 'Studio', permission: Perm.scheduleView),
];

List<Section> _profile(Me me) {
  const group = 'P4U profile';
  final listing = me.listing;
  if (listing == null) {
    return const [
      Section(title: 'List on Photographers4U', path: '/profile/setup', icon: Icons.photo_camera_rounded, group: group, permission: Perm.scheduleView, ownStudioOnly: true),
    ];
  }
  if (!me.listingApproved) {
    return const [
      Section(title: 'Profile & review', path: '/profile', icon: Icons.photo_camera_rounded, group: group, permission: Perm.scheduleView, ownStudioOnly: true),
    ];
  }
  return const [
    Section(title: 'Profile', path: '/profile', icon: Icons.photo_camera_rounded, group: group, permission: Perm.scheduleView, ownStudioOnly: true),
    Section(title: 'Portfolio', path: '/profile/portfolio', icon: Icons.collections_rounded, group: group, permission: Perm.scheduleView, ownStudioOnly: true),
    Section(title: 'Profile insights', path: '/profile/insights', icon: Icons.insights_rounded, group: group, permission: Perm.scheduleView, ownStudioOnly: true),
    Section(title: 'Reviews', path: '/reviews', icon: Icons.star_rounded, group: group, ownStudioOnly: true),
  ];
}

/// Everything this account can open, in sidebar order.
List<Section> sectionsFor(Me me) => [
      ..._work,
      ..._profile(me),
      ..._studio,
    ].where((s) => me.can(s.permission) && (!s.ownStudioOnly || me.isOwnStudio)).toList();

/// Bottom bar tabs per role (the rest live under "More").
List<Section> bottomTabsFor(Me me) {
  final all = sectionsFor(me);
  Section? find(String path) {
    for (final s in all) {
      if (s.path == path) return s;
    }
    return null;
  }

  final List<String> wanted;
  if (me.can(Perm.studioManage)) {
    wanted = ['/home', '/enquiries', '/projects', '/schedule'];
  } else if (me.can(Perm.productionManage)) {
    wanted = ['/post-production', '/contact-sheets', '/deliverables', '/schedule'];
  } else {
    wanted = ['/schedule', '/data'];
  }
  return [for (final path in wanted) ?find(path)];
}

/// Web notification links (`/studio/...`) -> app routes.
String? appRouteForLink(String? link) {
  if (link == null || link.isEmpty) return null;
  final uri = Uri.tryParse(link);
  if (uri == null) return null;
  var path = uri.path;
  if (path == '/studio' || path == '/studio/') return '/home';
  if (!path.startsWith('/studio/')) return null;
  path = path.substring('/studio'.length);
  final query = uri.hasQuery ? '?${uri.query}' : '';
  return '$path$query';
}

/// The web home (`/studio`, `/studio/post-production`) -> app route.
String appHome(Me me) => appRouteForLink(me.home) ?? '/home';
