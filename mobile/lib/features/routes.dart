import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/auth/me.dart';
import '../core/nav/sections.dart';
import 'dashboard/dashboard_screen.dart';
import 'enquiries/enquiries_screen.dart';
import 'projects/project_detail_screen.dart';
import 'projects/projects_screen.dart';
import 'shell/shell.dart';

/// Every section route and its detail screens. Sections whose screens are
/// still being built show a placeholder.
/// Built screens by section path; the rest show a placeholder for now.
final Map<String, Widget Function(GoRouterState)> _screens = {
  '/home': (_) => const DashboardScreen(),
  '/enquiries': (_) => const EnquiriesScreen(),
  '/projects': (_) => const ProjectsScreen(),
};

List<RouteBase> featureRoutes() => [
      for (final section in _allSections)
        GoRoute(
          path: section.path,
          builder: (_, state) => _screens[section.path]?.call(state) ?? ComingSoonScreen(title: section.title),
        ),
      GoRoute(
        path: '/projects/:id',
        builder: (_, state) => ProjectDetailScreen(
          id: state.pathParameters['id']!,
          initialTab: state.uri.queryParameters['tab'],
        ),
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
