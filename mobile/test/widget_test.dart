import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:photographers4u/core/api/json.dart';
import 'package:photographers4u/core/auth/me.dart';
import 'package:photographers4u/core/nav/sections.dart';
import 'package:photographers4u/core/ui/format.dart';

Me _me(String role, List<String> permissions, {bool own = true, Map<String, dynamic>? listing}) => Me.fromJson({
      'user': {'id': 'u', 'name': 'Priya Sharma', 'email': 'p@example.com'},
      'studio': {'id': 's', 'name': 'Studio'},
      'role': role,
      'isOwnStudio': own,
      'permissions': permissions,
      'home': role == 'owner' || role == 'manager'
          ? '/studio'
          : role == 'editor'
              ? '/studio/post-production'
              : '/studio/schedule',
      'listing': listing,
    });

const _owner = [
  Perm.studioManage, Perm.settingsManage, Perm.teamManage, Perm.billingManage,
  Perm.projectsView, Perm.productionManage, Perm.scheduleView, Perm.dataManage,
];
const _editor = [Perm.projectsView, Perm.productionManage, Perm.scheduleView, Perm.dataManage];
const _crew = [Perm.scheduleView, Perm.dataManage];

void main() {
  setUpAll(() => initializeDateFormatting('en_IN'));

  group('sections match the web sidebar', () {
    test('owner sees everything incl. billing', () {
      final paths = sectionsFor(_me('owner', _owner, listing: {'approved': true})).map((s) => s.path);
      expect(paths, containsAll(['/home', '/enquiries', '/finances', '/team', '/billing', '/settings', '/profile/portfolio']));
    });
    test('editor: production + schedule, no money', () {
      final paths = sectionsFor(_me('editor', _editor, own: false)).map((s) => s.path).toList();
      expect(paths, containsAll(['/post-production', '/deliverables', '/contact-sheets', '/schedule', '/data']));
      expect(paths, isNot(contains('/invoices')));
      expect(paths, isNot(contains('/enquiries')));
      expect(paths.where((p) => p.startsWith('/profile')), isEmpty, reason: "someone else's studio: no P4U profile");
    });
    test('crew: schedule and data only (+ how it works)', () {
      final paths = sectionsFor(_me('crew', _crew, own: false)).map((s) => s.path).toList();
      expect(paths, ['/schedule', '/data', '/how-it-works']);
    });
    test('bottom tabs per role', () {
      expect(bottomTabsFor(_me('owner', _owner)).map((s) => s.path), ['/home', '/enquiries', '/projects', '/schedule']);
      expect(bottomTabsFor(_me('editor', _editor, own: false)).map((s) => s.path), ['/post-production', '/contact-sheets', '/deliverables', '/schedule']);
      expect(bottomTabsFor(_me('crew', _crew, own: false)).map((s) => s.path), ['/schedule', '/data']);
    });
    test('profile items follow listing state', () {
      expect(sectionsFor(_me('owner', _owner)).map((s) => s.path), contains('/profile/setup'));
      expect(sectionsFor(_me('owner', _owner, listing: {'approved': false})).map((s) => s.title), contains('Profile & review'));
    });
  });

  group('notification links', () {
    test('web studio paths map to app routes', () {
      expect(appRouteForLink('/studio'), '/home');
      expect(appRouteForLink('/studio/projects/abc?tab=payments'), '/projects/abc?tab=payments');
      expect(appRouteForLink('https://photographers4u.com/studio/contact-sheets/x'), '/contact-sheets/x');
      expect(appRouteForLink('/p/some-photographer'), isNull);
      expect(appRouteForLink(null), isNull);
    });
    test('home per role', () {
      expect(appHome(_me('editor', _editor, own: false)), '/post-production');
      expect(appHome(_me('crew', _crew, own: false)), '/schedule');
    });
  });

  group('formatting', () {
    test('rupees in Indian grouping', () {
      expect(Fmt.inr(171100), '₹1,71,100');
      expect(Fmt.inr(null), '—');
    });
    test('calendar days ignore time zones', () {
      expect(Fmt.day('2026-12-20'), '20 Dec 2026');
      expect(Fmt.addDays('2026-12-31', 1), '2027-01-01');
    });
    test('phone normalisation matches the web', () {
      expect(PhoneNumber.normalize('98765 43210'), '+919876543210');
      expect(PhoneNumber.normalize('09876543210'), '+919876543210');
      expect(PhoneNumber.normalize('919876543210'), '+919876543210');
      expect(PhoneNumber.normalize('12345'), isNull);
      expect(Fmt.phone('+919876543210'), '+91 98765 43210');
    });
    test('placeholder phone-signup name asks for a name', () {
      final me = Me.fromJson({'user': {'id': 'u', 'name': 'New member', 'email': 'x@phone.invalid'}});
      expect(me.needsName, isTrue);
      expect(me.email, isNull);
    });
  });

  test('json accessors tolerate bad data', () {
    final Json json = {'a': '5', 'b': null, 'c': 2.6, 'd': [1, {'x': 1}]};
    expect(json.integer('a'), 5);
    expect(json.str('b', 'z'), 'z');
    expect(json.integer('c'), 3);
    expect(json.list('d').length, 1);
    expect(json.dayKey('missing'), isNull);
  });
}
