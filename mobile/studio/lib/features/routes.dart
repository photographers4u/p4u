import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../core/auth/me.dart';
import '../core/nav/sections.dart';
import 'billing/billing_screen.dart';
import 'contact_sheets/contact_sheet_screen.dart';
import 'contact_sheets/contact_sheets_screen.dart';
import 'contact_sheets/uploads_screen.dart';
import 'deliveries/deliveries_screen.dart';
import 'deliveries/delivery_editor_screen.dart';
import 'production/production_screen.dart';
import 'dashboard/dashboard_screen.dart';
import 'help/how_it_works_screen.dart';
import 'profile/portfolio_screen.dart';
import 'profile/profile_insights_screen.dart';
import 'profile/profile_screen.dart';
import 'profile/profile_setup_screen.dart';
import 'reviews/reviews_screen.dart';
import 'settings/settings_screen.dart';
import 'team/team_screen.dart';
import 'data/data_screen.dart';
import 'finance/finances_screen.dart';
import 'follow_ups/follow_ups_screen.dart';
import 'invoices/invoice_editor_screen.dart';
import 'invoices/invoices_screen.dart';
import 'quotations/quotation_detail_screen.dart';
import 'quotations/quotation_editor_screen.dart';
import 'quotations/quotations_screen.dart';
import 'requests/requests_screen.dart';
import 'schedule/schedule_screen.dart';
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
  '/schedule': (_) => const ScheduleScreen(),
  '/follow-ups': (_) => const FollowUpsScreen(),
  '/requests': (_) => const RequestsScreen(),
  '/data': (_) => const DataScreen(),
  '/quotations': (s) => QuotationsScreen(initialTab: s.uri.queryParameters['tab']),
  '/invoices': (s) => InvoicesScreen(initialStatus: s.uri.queryParameters['status']),
  '/finances': (s) => FinancesScreen(initialTab: s.uri.queryParameters['tab']),
  '/team': (s) => TeamScreen(initialType: s.uri.queryParameters['type']),
  '/billing': (_) => const BillingScreen(),
  '/settings': (s) => SettingsScreen(initialTab: s.uri.queryParameters['tab']),
  '/how-it-works': (s) => HowItWorksScreen(initialTopic: s.uri.queryParameters['topic']),
  '/profile': (_) => const ProfileScreen(),
  '/profile/portfolio': (_) => const PortfolioScreen(),
  '/profile/insights': (s) => ProfileInsightsScreen(initialRange: s.uri.queryParameters['range']),
  '/profile/setup': (_) => const ProfileSetupScreen(),
  '/reviews': (_) => const ReviewsScreen(),
  '/post-production': (_) => const ProductionScreen(),
  '/deliverables': (_) => const DeliveriesScreen(),
  '/contact-sheets': (_) => const ContactSheetsScreen(),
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
        path: '/quotations/new',
        builder: (_, s) => QuotationEditorScreen(enquiryId: s.uri.queryParameters['enquiry']),
      ),
      GoRoute(
        path: '/quotations/:id',
        builder: (_, s) => QuotationDetailScreen(id: s.pathParameters['id']!),
      ),
      GoRoute(
        path: '/quotations/:id/edit',
        builder: (_, s) => QuotationEditorScreen(id: s.pathParameters['id']!),
      ),
      GoRoute(
        path: '/invoices/new',
        builder: (_, s) => InvoiceEditorScreen(
          projectId: s.uri.queryParameters['project'],
          splitId: s.uri.queryParameters['split'],
        ),
      ),
      GoRoute(
        path: '/deliverables/:id',
        builder: (_, s) => DeliveryEditorScreen(id: s.pathParameters['id']!),
      ),
      GoRoute(
        path: '/contact-sheets/:id',
        builder: (_, s) => ContactSheetScreen(id: s.pathParameters['id']!, tab: s.uri.queryParameters['tab']),
      ),
      GoRoute(path: '/uploads', builder: (_, _) => const UploadsScreen()),
    ];

/// All section definitions regardless of role (for permission redirects).
List<Section> allSectionDefs(Me me) => _allSections;

final _allSections = <Section>[
  ...sectionsFor(_everything),
  // Profile states not covered by the "approved" listing above.
  const Section(title: 'List on Photographers4U', path: '/profile/setup', icon: Icons.photo_camera_rounded, group: 'P4U profile', permission: Perm.scheduleView, ownStudioOnly: true),
];

/// Where to send someone who can't open [path] (e.g. after switching studio),
/// or null when they can.
String? redirectFor(Me me, String path) {
  if (path == '/profile' || path.startsWith('/profile/')) return _profileRedirect(me, path);
  for (final section in allSectionDefs(me)) {
    if ((path == section.path || path.startsWith('${section.path}/')) &&
        !sectionsFor(me).any((s) => s.path == section.path)) {
      return appHome(me);
    }
  }
  return null;
}

/// The P4U profile follows the listing: none yet -> the setup form, started
/// or in review -> setup or the profile page, approved -> everything but setup.
String? _profileRedirect(Me me, String path) {
  const setup = '/profile/setup';
  if (!me.isOwnStudio || !me.can(Perm.scheduleView)) return appHome(me);
  if (me.listing == null) return path == setup ? null : setup;
  if (me.listingApproved) return path == setup ? '/profile' : null;
  return path == setup || path == '/profile' ? null : '/profile';
}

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
