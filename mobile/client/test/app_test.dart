import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/auth/token_store.dart';
import 'package:photographers4u_client/app.dart';
import 'package:photographers4u_client/state/prefs.dart';
import 'package:photographers4u_client/state/session.dart';
import 'package:photographers4u_client/ui/heart_button.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'fake_server.dart';

late FakeServer server;
late ProviderContainer container;

/// Starts the app on an iPhone-sized screen.
Future<void> start(WidgetTester tester, {bool onboarded = true, bool signedIn = false}) async {
  tester.view
    ..physicalSize = const Size(1179, 2556)
    ..devicePixelRatio = 3;
  addTearDown(tester.view.reset);
  FlutterSecureStorage.setMockInitialValues({if (signedIn) 'p4u.session_token': 'token-0'});
  SharedPreferences.setMockInitialValues({if (onboarded) 'p4u.prefs.v1': '{"onboarded":true}'});
  final tokens = TokenStore();
  await tokens.load();
  container = ProviderContainer(
    overrides: [
      tokenStoreProvider.overrideWithValue(tokens),
      sharedPreferencesProvider.overrideWithValue(await SharedPreferences.getInstance()),
    ],
    retry: (_, _) => null,
  );
  addTearDown(container.dispose);
  container.read(apiProvider).dio.httpClientAdapter = server;
  await tester.pumpWidget(UncontrolledProviderScope(container: container, child: const ClientApp()));
  await settle(tester);
}

/// Like pumpAndSettle, but fine with spinners that never stop.
Future<void> settle(WidgetTester tester) async {
  for (var i = 0; i < 12; i++) {
    await tester.pump(const Duration(milliseconds: 100));
  }
}

Future<void> open(WidgetTester tester, String path) async {
  container.read(routerProvider).go(path);
  await settle(tester);
}

Future<void> tap(WidgetTester tester, Finder finder) async {
  await tester.ensureVisible(finder);
  await tester.pump();
  await tester.tap(finder);
  await settle(tester);
}

Future<void> signInWith(WidgetTester tester, String code) async {
  await tester.enterText(find.byKey(const Key('phone')), '9876543210');
  await tester.pump();
  await tap(tester, find.text('Send code on WhatsApp'));
  await tester.enterText(find.byKey(const Key('code')), code);
  await settle(tester);
}

void main() {
  setUpAll(() async {
    await initializeDateFormatting('en_IN');
    // The real font, so text takes its real width.
    final poppins = FontLoader('Poppins');
    for (final file in Directory('../core/lib/fonts').listSync().whereType<File>()) {
      if (file.path.endsWith('.ttf')) {
        poppins.addFont(file.readAsBytes().then((b) => ByteData.sublistView(b)));
      }
    }
    await poppins.load();
  });
  setUp(() => server = FakeServer());

  testWidgets('first launch shows the welcome slides once', (tester) async {
    await start(tester, onboarded: false);
    expect(find.text('Find the photographer for your big day.'), findsOneWidget);
    await tap(tester, find.text('Next'));
    await tap(tester, find.text('Next'));
    await tap(tester, find.text('Start exploring'));
    expect(find.text('What are you shooting?'), findsOneWidget);
    expect(container.read(prefsProvider).onboarded, isTrue);
  });

  testWidgets('home lists photographers without an account', (tester) async {
    await start(tester);
    expect(find.text('Asha Rao'), findsOneWidget);
    expect(server.calls.map((c) => c.$1).toSet(), {'GET /photographers/explore'});
  });

  testWidgets('saving while signed out signs in, asks a name, then saves', (tester) async {
    await start(tester);
    await open(tester, '/results');
    await tap(tester, find.byType(HeartButton).last);
    expect(find.text('Sign in to save Asha Rao'), findsOneWidget);

    await signInWith(tester, '123456');
    expect(server.bodies('POST /auth/phone-number/send-otp'), [
      {'phoneNumber': '+919876543210'},
    ]);
    // "New member" is the server's placeholder, not a name.
    expect(find.text('What should photographers call you?'), findsOneWidget);
    expect(container.read(tokenStoreProvider).token, 'token-1');

    await tester.enterText(find.byKey(const Key('name')), 'Priya Sharma');
    await tester.pump();
    await tap(tester, find.text('Save and continue'));
    expect(container.read(userProvider)!.name, 'Priya Sharma');
    expect(server.saved, {'p1'});
    expect(server.last('POST /bookmark/toggle').headers['authorization'], 'Bearer token-1');
  });

  testWidgets('signing in to save never unsaves an existing favourite', (tester) async {
    server
      ..saved.add('p1')
      ..userName = 'Priya';
    await start(tester);
    await open(tester, '/results');
    await tap(tester, find.byType(HeartButton).last);
    await signInWith(tester, '123456');
    expect(server.saved, {'p1'});
    expect(server.bodies('POST /bookmark/toggle'), isEmpty);
  });

  testWidgets('a wrong code explains itself and stays signed out', (tester) async {
    await start(tester);
    await open(tester, '/account');
    await tap(tester, find.widgetWithText(FilledButton, 'Sign in'));
    await signInWith(tester, '000000');
    expect(find.text('That code is incorrect or expired. Try again.'), findsOneWidget);
    expect(container.read(userProvider), isNull);
  });

  testWidgets('a failed save puts the heart back', (tester) async {
    server
      ..userName = 'Priya'
      ..overrides['POST /bookmark/toggle'] = (500, {'message': 'no'}, {});
    await start(tester, signedIn: true);
    await open(tester, '/results');
    await tap(tester, find.byType(HeartButton).last);
    expect(find.text("Couldn't update saved. Check your connection and try again."), findsOneWidget);
    expect(find.bySemanticsLabel('Remove from saved'), findsNothing);
  });

  testWidgets('an enquiry sends the form and lands in Enquired', (tester) async {
    server.userName = 'Priya Sharma';
    await start(tester, signedIn: true);
    await open(tester, '/p/asha-rao');
    await tap(tester, find.text('Enquire'));
    expect(find.textContaining('Sending as'), findsOneWidget);
    await tap(tester, find.text('Not fixed'));
    await tester.enterText(find.byKey(const Key('enquiry-message')), 'Two events');
    await tap(tester, find.text('Send enquiry'));

    final sent = server.bodies('POST /studio-public/profile/p1/enquiries').single! as Map;
    expect(sent['name'], 'Priya Sharma');
    expect(sent['phone'], '+919876543210');
    expect(sent['message'], 'Date not fixed yet.\nTwo events');
    expect(sent.containsKey('eventDate'), isFalse);
    expect(find.text('Enquiry sent to Asha Rao'), findsOneWidget);
    expect(container.read(prefsProvider).enquired.single.id, 'p1');
  });

  testWidgets('an enquiry needs a real name', (tester) async {
    await start(tester, signedIn: true); // still "New member"
    await open(tester, '/p/asha-rao');
    await tap(tester, find.text('Enquire'));
    await tap(tester, find.text('Send enquiry'));
    expect(find.text('Add your name and a 10-digit number so they can reach you.'), findsOneWidget);
    expect(server.bodies('POST /studio-public/profile/p1/enquiries'), isEmpty);
  });

  testWidgets('deleting an account needs a fresh code and the button', (tester) async {
    server.userName = 'Priya';
    await start(tester, signedIn: true);
    await open(tester, '/account');
    await tap(tester, find.text('Delete account'));
    await tap(tester, find.text('Continue'));
    await tester.enterText(find.byKey(const Key('code')), '123456');
    await settle(tester);
    expect(server.bodies('POST /auth/delete-user'), isEmpty);
    await tap(tester, find.text('Delete my account'));
    expect(server.bodies('POST /auth/delete-user'), hasLength(1));
    expect(container.read(userProvider), isNull);
    expect(container.read(tokenStoreProvider).token, isNull);
  });

  testWidgets('an expired session signs out, offline does not', (tester) async {
    server.offline = true;
    await start(tester, signedIn: true);
    expect(container.read(userProvider), isNull);
    expect(container.read(tokenStoreProvider).token, 'token-0');
    expect(find.text("Couldn't load"), findsOneWidget);

    server
      ..offline = false
      ..overrides['GET /auth/get-session'] = (401, {'message': 'expired'}, {});
    unawaited(container.read(sessionProvider.notifier).restore());
    await settle(tester);
    expect(container.read(tokenStoreProvider).token, isNull);
  });

  testWidgets('filters go to the API and the chip row follows', (tester) async {
    await start(tester);
    await open(tester, '/results?category=wedding');
    expect(server.last('GET /photographers/explore').queryParameters['speciality'], 'wedding');
    await tap(tester, find.text('Filters'));
    await tap(tester, find.text('Experience'));
    await tap(tester, find.text('Any'));
    await tap(tester, find.text('City'));
    await tester.enterText(find.byKey(const Key('filter-city')), 'Pune');
    await settle(tester);
    await tap(tester, find.text('Pune').last);
    await tap(tester, find.text('Show results'));
    expect(server.last('GET /photographers/explore').queryParameters['location'], 'Pune');
  });

  testWidgets('every screen fits a small phone with large text', (tester) async {
    server.userName = 'Priya';
    await start(tester, signedIn: true);
    tester.view.physicalSize = const Size(960, 1704); // 320 x 568
    tester.platformDispatcher.textScaleFactorTestValue = 1.3;
    addTearDown(tester.platformDispatcher.clearTextScaleFactorTestValue);
    for (final path in ['/welcome', '/', '/search', '/saved', '/account', '/results', '/p/asha-rao', '/city']) {
      await open(tester, path);
      expect(tester.takeException(), isNull, reason: path);
    }
  });
}
