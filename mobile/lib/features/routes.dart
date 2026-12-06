import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/auth/me.dart';
import '../core/nav/sections.dart';
import 'shell/shell.dart';

/// Every section route and its detail screens. Sections whose screens are
/// still being built show a placeholder.
List<RouteBase> featureRoutes() => [
      for (final section in _allSections)
        GoRoute(
          path: section.path,
          builder: (_, _) => ComingSoonScreen(title: section.title),
        ),
      GoRoute(
        path: '/uploads',
        builder: (_, _) => const ComingSoonScreen(title: 'Uploads'),
      ),
    ];

/// All section definitions regardless of role (for permission redirects).
List<Section> allSectionDefs(Me me) => _allSections;

final _allSections = <Section>[
  ...sectionsFor(_everything),
  // Profile states not covered by the "approved" listing above.
  const Section(title: 'List on Photographers4U', path: '/profile/setup', icon: Icons.photo_camera_rounded, group: 'P4U profile', permission: Perm.scheduleView, ownStudioOnly: true),
];

/// A pretend owner with every permission and an approved listing, used to
/// enumerate every route once.
final _everything = Me.fromJson({
  'user': {'id': '', 'name': 'x'},
  'studio': {'id': 'x', 'name': 'x'},
  'role': 'owner',
  'isOwnStudio': true,
  'permissions': [
    Perm.studioManage,
    Perm.settingsManage,
    Perm.teamManage,
    Perm.billingManage,
    Perm.projectsView,
    Perm.productionManage,
    Perm.scheduleView,
    Perm.dataManage,
  ],
  'listing': {'approved': true},
});
