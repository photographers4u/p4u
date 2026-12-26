import 'dart:io';
import 'dart:ui' as ui;

import 'package:flutter/material.dart';
import 'package:flutter/rendering.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/auth/token_store.dart';
import 'package:p4u_core/ui/tab_bar.dart';
import 'package:photographers4u/app.dart';
import 'package:photographers4u/core/router.dart';

import 'demo_server.dart';

late ProviderContainer _container;

/// The app keeps a refresh timer; stop it before the test ends.
void _screenTest(String name, Future<void> Function(WidgetTester) body) => testWidgets(name, (tester) async {
      debugDisableShadows = _shots.isEmpty;
      try {
        await body(tester);
      } finally {
        debugDisableShadows = true;
        await tester.pumpWidget(const SizedBox());
        _container.dispose();
        await tester.pump(const Duration(seconds: 1));
      }
    });

/// Save pictures of every screen:
///   flutter test test/screens_test.dart --dart-define=SHOTS=/some/folder
const _shots = String.fromEnvironment('SHOTS');

const _screens = [
  '/home', '/enquiries', '/projects', '/schedule', '/more', '/notifications',
  '/follow-ups', '/requests', '/quotations', '/invoices', '/finances',
  '/post-production', '/deliverables', '/contact-sheets', '/data', '/team',
  '/billing', '/settings', '/how-it-works', '/profile/portfolio',
  '/profile/insights', '/reviews', '/projects/p1',
];

Future<void> _font(String family, Iterable<File> files) {
  final loader = FontLoader(family);
  for (final f in files) {
    loader.addFont(f.readAsBytes().then((b) => ByteData.sublistView(b)));
  }
  return loader.load();
}

Future<ProviderContainer> _start(WidgetTester tester, {bool signedIn = true, Size size = const Size(390, 844), DemoServer? server}) async {
  tester.view
    ..physicalSize = size * 2
    ..devicePixelRatio = 2
    ..padding = const FakeViewPadding(top: 94, bottom: 68)
    ..viewPadding = const FakeViewPadding(top: 94, bottom: 68);
  addTearDown(tester.view.reset);
  FlutterSecureStorage.setMockInitialValues({if (signedIn) 'p4u.session_token': 'demo'});
  final tokens = TokenStore();
  await tokens.load();
  final container = ProviderContainer(
    overrides: [tokenStoreProvider.overrideWithValue(tokens)],
    retry: (_, _) => null,
  );
  _container = container;
  container.read(apiProvider).dio.httpClientAdapter = server ?? DemoServer();
  await tester.pumpWidget(RepaintBoundary(
    key: const Key('shot'),
    child: UncontrolledProviderScope(container: container, child: const P4uApp()),
  ));
  await _settle(tester);
  return container;
}

/// Like pumpAndSettle, but fine with spinners that never stop.
Future<void> _settle(WidgetTester tester) async {
  for (var i = 0; i < 10; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

/// A listing kept in memory: the server side of the setup form.
class _Listing {
  String? status;
  final saved = <int>[];
  Map? updated;
  bool photo = false;
  final Map<String, Object?> data = {'name': 'Priya Sharma'};

  Map<String, Object?> get state => {
        ...data,
        'status': status ?? 'draft',
        if (photo) 'avatar': 'https://example.invalid/a.jpg',
        'uploads': [
          if (photo) {'id': 'up1', 'imageUrl': 'https://example.invalid/b.jpg'},
        ],
      };

  static const _specialities = [
    {'id': 'sp1', 'name': 'Wedding'},
    {'id': 'sp2', 'name': 'Portrait'},
  ];

  late final server = DemoServer({
    'GET /mobile/me': (_) => {
          ...DemoServer.responses['/mobile/me']! as Map<String, Object?>,
          'listing': status == null ? null : {'approved': status == 'approved'},
        },
    'GET /specialities': (_) => {'specialities': _specialities},
    'GET /photographer/onboarding': (_) => state,
    'GET /mobile/profile': (_) => {'photographer': state, 'onboarding': state, 'specialities': _specialities, 'portfolio': []},
    'PATCH /photographer/onboarding': (body) {
      final step = Map<String, Object?>.of((body! as Map).cast())..remove('uploads');
      saved.add(step.remove('step')! as int);
      data.addAll(step);
      status = saved.last == 5 ? 'submitted' : 'draft';
      if (status == 'submitted') photo = false; // tests can't load pictures
      return state;
    },
    'PATCH /photographer': (body) {
      updated = body! as Map;
      data.addAll(updated!.cast());
      return state;
    },
  });
}

Future<void> _shoot(WidgetTester tester, String name) async {
  if (_shots.isEmpty) return;
  await tester.runAsync(() async {
    final logo = tester.elementList(find.byType(Image)).toList();
    for (final e in logo) {
      final provider = (e.widget as Image).image;
      if (provider is AssetImage) await precacheImage(provider, e);
    }
  });
  await tester.pump();
  final box = tester.renderObject<RenderRepaintBoundary>(find.byKey(const Key('shot')));
  await tester.runAsync(() async {
    final image = await box.toImage(pixelRatio: 1.5);
    final bytes = await image.toByteData(format: ui.ImageByteFormat.png);
    final file = File('$_shots/${name.replaceAll('/', '_')}.png');
    await file.writeAsBytes(bytes!.buffer.asUint8List());
  });
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en_IN');
    // Real fonts, so text takes its real width.
    await _font('Poppins', Directory('../core/lib/fonts').listSync().whereType<File>().where((f) => f.path.endsWith('.ttf')));
    final icons = File('${Platform.environment['FLUTTER_ROOT']}/bin/cache/artifacts/material_fonts/MaterialIcons-Regular.otf');
    if (icons.existsSync()) await _font('MaterialIcons', [icons]);
  });

  _screenTest('sign-in screen', (tester) async {
    await _start(tester, signedIn: false);
    expect(find.text('Send code on WhatsApp'), findsOneWidget);
    await _shoot(tester, 'login');
  });

  for (final path in _screens) {
    _screenTest('$path fits a phone', (tester) async {
      final container = await _start(tester);
      container.read(routerProvider).go(path);
      await _settle(tester);
      expect(tester.takeException(), isNull);
      await _shoot(tester, path.substring(1));
    });
  }

  _screenTest('main screens fit a small phone with large text', (tester) async {
    final container = await _start(tester, size: const Size(320, 568));
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final path in ['/home', '/enquiries', '/projects', '/schedule', '/more', '/invoices']) {
      container.read(routerProvider).go(path);
      await _settle(tester);
      expect(tester.takeException(), isNull, reason: path);
    }
  });

  _screenTest('pages opened on top of a tab have a back button, not the tab bar', (tester) async {
    final container = await _start(tester);
    container.read(routerProvider).go('/more');
    await _settle(tester);
    expect(find.byType(FloatingTabBar), findsOneWidget);
    for (final path in ['/finances', '/projects/p1', '/invoices/new', '/settings']) {
      container.read(routerProvider).push(path);
      await _settle(tester);
      expect(tester.takeException(), isNull, reason: path);
      expect(find.byType(FloatingTabBar), findsNothing, reason: path);
      await _shoot(tester, 'pushed${path.replaceAll('/', '-')}');
      await tester.tap(find.byType(BackButton).last);
      await _settle(tester);
    }
    expect(find.byType(FloatingTabBar), findsOneWidget);

    // Already listed: the setup link opens the profile, with a way back.
    container.read(routerProvider).push('/profile/setup');
    await _settle(tester);
    expect(find.text('P4U profile'), findsWidgets);
    expect(find.byType(BackButton), findsOneWidget);
  });

  _screenTest('a new photographer can list, step by step, to review', (tester) async {
    final listing = _Listing();
    await _start(tester, server: listing.server, size: const Size(390, 1100));
    await tester.tap(find.text('More'));
    await _settle(tester);
    await tester.tap(find.text('List on Photographers4U'));
    await _settle(tester);
    expect(find.text('Step 1 of 5'), findsOneWidget);
    await _shoot(tester, 'setup-1');

    Future<void> next(String label) async {
      await tester.tap(find.text(label));
      await _settle(tester);
      expect(tester.takeException(), isNull);
    }

    Future<void> choose(int dropdown, String label) async {
      await tester.tap(find.byWidgetPredicate((w) => w is DropdownButton).at(dropdown));
      await _settle(tester);
      await tester.tap(find.text(label).last);
      await _settle(tester);
    }

    // Saving the first step creates the listing.
    await choose(0, '5 years');
    await choose(1, 'Agra');
    await next('Save and continue');
    expect(listing.saved, [1]);
    expect(find.text('Step 2 of 5'), findsOneWidget, reason: 'stays in the form once the listing exists');
    await _shoot(tester, 'setup-2');
    listing.photo = true;

    // Leaving and coming back carries on from the same step.
    await tester.tap(find.byType(BackButton).last);
    await _settle(tester);
    await tester.drag(find.byType(CustomScrollView).last, const Offset(0, -300));
    await _settle(tester);
    await tester.tap(find.text('Profile & review'));
    await _settle(tester);
    expect(find.text('Step 3 of 5'), findsOneWidget);
    await tester.tap(find.text('Wedding'));
    await tester.pump();
    await tester.enterText(find.byType(TextField).last, '25000');
    await tester.pump();
    await next('Save and continue');
    expect(find.text('Step 5 of 5'), findsOneWidget);
    await _shoot(tester, 'setup-5');
    await next('Submit for review');
    expect(listing.saved, [1, 3, 5]);
    expect(find.text('Your profile has been submitted for review.'), findsOneWidget);
    await _shoot(tester, 'setup-submitted');
    await tester.pump(const Duration(seconds: 5));
  });

  _screenTest('a listed photographer can update their profile', (tester) async {
    final listing = _Listing()..status = 'approved';
    await _start(tester, server: listing.server);
    await tester.tap(find.text('More'));
    await _settle(tester);
    await tester.scrollUntilVisible(find.text('Profile'), 200, scrollable: find.byType(Scrollable).last);
    await tester.drag(find.byType(CustomScrollView).last, const Offset(0, -150));
    await _settle(tester);
    await tester.tap(find.text('Profile'));
    await _settle(tester);
    await _shoot(tester, 'profile-approved');
    await tester.tap(find.text('Edit').first);
    await _settle(tester);
    await _shoot(tester, 'profile-edit');
    await tester.enterText(find.widgetWithText(TextField, 'Priya Sharma'), 'Priya S Photography');
    await tester.tap(find.text('Save profile'));
    await _settle(tester);
    expect(listing.updated?['name'], 'Priya S Photography');
    expect(find.text('Priya S Photography'), findsOneWidget);
    await tester.pump(const Duration(seconds: 5));
  });

  for (final dark in [false, true]) {
    _screenTest('clock stays readable when Home scrolls (${dark ? 'dark' : 'light'})', (tester) async {
      if (dark) {
        tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
        addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
      }
      await _start(tester);
      Brightness? clock() => SystemChrome.latestStyle?.statusBarIconBrightness;
      expect(clock(), Brightness.light, reason: 'over the photos');
      await tester.drag(find.byType(CustomScrollView), const Offset(0, -500));
      await _settle(tester);
      expect(clock(), dark ? Brightness.light : Brightness.dark, reason: 'over the page');
      await _shoot(tester, 'home-scrolled-${dark ? 'dark' : 'light'}');
      await tester.drag(find.byType(CustomScrollView), const Offset(0, 900));
      await _settle(tester);
      expect(clock(), Brightness.light, reason: 'back over the photos');
    });
  }

  _screenTest('main screens in dark mode', (tester) async {
    tester.platformDispatcher.platformBrightnessTestValue = Brightness.dark;
    addTearDown(tester.platformDispatcher.clearPlatformBrightnessTestValue);
    final container = await _start(tester);
    for (final path in ['/home', '/enquiries', '/more']) {
      container.read(routerProvider).go(path);
      await _settle(tester);
      expect(tester.takeException(), isNull, reason: path);
      await _shoot(tester, 'dark${path.replaceAll('/', '-')}');
    }
  });
}
