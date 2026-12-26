import 'package:flutter/material.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/theme.dart';

import 'screens/account_screen.dart';
import 'screens/city_screen.dart';
import 'screens/enquiry_sent_screen.dart';
import 'screens/enquiry_sheet.dart';
import 'screens/home_screen.dart';
import 'screens/profile_screen.dart';
import 'screens/results_screen.dart';
import 'screens/saved_screen.dart';
import 'screens/search_screen.dart';
import 'screens/welcome_screen.dart';
import 'state/prefs.dart';
import 'ui/kit.dart';
import 'ui/tab_shell.dart';

/// Welcome (first launch only) -> tabs. Results, profiles, the city picker and
/// the confirmation stack on top. Sign-in is a sheet, never a screen.
final routerProvider = Provider<GoRouter>((ref) {
  final root = GlobalKey<NavigatorState>();
  StatefulShellBranch tab(String path, Widget Function(GoRouterState state) screen) =>
      StatefulShellBranch(routes: [GoRoute(path: path, builder: (_, state) => screen(state))]);

  final router = GoRouter(
    navigatorKey: root,
    initialLocation: ref.read(prefsProvider).onboarded ? '/' : '/welcome',
    routes: [
      GoRoute(path: '/welcome', builder: (_, _) => const WelcomeScreen()),
      StatefulShellRoute.indexedStack(
        builder: (_, _, shell) => TabShell(shell: shell),
        branches: [
          tab('/', (_) => const HomeScreen()),
          tab('/search', (state) => SearchScreen(focusToken: state.uri.queryParameters['focus'])),
          tab('/saved', (_) => const SavedScreen()),
          tab('/account', (_) => const AccountScreen()),
        ],
      ),
      GoRoute(
        path: '/results',
        parentNavigatorKey: root,
        builder: (_, state) => ResultsScreen(
          category: state.uri.queryParameters['category'],
          q: state.uri.queryParameters['q'],
        ),
      ),
      GoRoute(
        path: '/p/:slug',
        parentNavigatorKey: root,
        builder: (_, state) => ProfileScreen(
          slug: state.pathParameters['slug']!,
          enquire: state.uri.queryParameters.containsKey('enquire'),
        ),
      ),
      GoRoute(
        path: '/city',
        parentNavigatorKey: root,
        pageBuilder: (_, _) => const MaterialPage(fullscreenDialog: true, child: CityScreen()),
      ),
      GoRoute(
        path: '/sent',
        parentNavigatorKey: root,
        // Restored without its details (app killed): just go home.
        redirect: (_, state) => state.extra is EnquirySummary ? null : '/',
        builder: (_, state) => EnquirySentScreen(state.extra! as EnquirySummary),
      ),
    ],
  );
  ref.onDispose(router.dispose);
  return router;
});

class ClientApp extends ConsumerWidget {
  const ClientApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = AppTheme.light();
    return MaterialApp.router(
      title: 'Photographers4U',
      debugShowCheckedModeBanner: false,
      theme: theme.copyWith(
        scaffoldBackgroundColor: Colors.white,
        bottomSheetTheme: theme.bottomSheetTheme.copyWith(backgroundColor: Colors.white, dragHandleColor: C.inputBorder),
      ),
      scrollBehavior: const NoScrollbarBehavior(),
      routerConfig: ref.watch(routerProvider),
      locale: const Locale('en', 'IN'),
      supportedLocales: const [Locale('en', 'IN'), Locale('en')],
      localizationsDelegates: GlobalMaterialLocalizations.delegates,
    );
  }
}
