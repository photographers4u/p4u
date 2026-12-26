import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../features/auth/login_screen.dart';
import '../features/notifications/notifications.dart';
import '../features/onboarding/onboarding_screens.dart';
import '../features/routes.dart';
import '../features/shell/shell.dart';
import 'auth/session.dart';
import 'nav/sections.dart';
import 'push/push_service.dart';

final rootNavigatorKey = GlobalKey<NavigatorState>();

class _SessionListenable extends ChangeNotifier {
  void ping() => notifyListeners();
}

const _openPaths = {'/splash', '/offline', '/login', '/name', '/onboarding'};

final routerProvider = Provider<GoRouter>((ref) {
  final listenable = _SessionListenable();
  ref.listen(sessionProvider, (_, _) => listenable.ping());
  ref.onDispose(listenable.dispose);

  final router = GoRouter(
    navigatorKey: rootNavigatorKey,
    initialLocation: '/splash',
    refreshListenable: listenable,
    redirect: (context, state) {
      final session = ref.read(sessionProvider);
      final path = state.uri.path;
      switch (session) {
        case SessionLoading():
          return path == '/splash' ? null : '/splash';
        case SessionOffline():
          return path == '/offline' ? null : '/offline';
        case SignedOut():
          return path == '/login' ? null : '/login';
        case SignedIn(:final me):
          if (me.needsName) return path == '/name' ? null : '/name';
          if (!me.hasStudio) return path == '/onboarding' ? null : '/onboarding';
          if (_openPaths.contains(path) || path == '/') return appHome(me);
          // A section this role can't open (e.g. after switching studio).
          for (final section in allSectionDefs(me)) {
            if ((path == section.path || path.startsWith('${section.path}/')) &&
                !sectionsFor(me).any((s) => s.path == section.path)) {
              return appHome(me);
            }
          }
          return null;
      }
    },
    routes: [
      GoRoute(path: '/splash', builder: (_, _) => const _Splash()),
      GoRoute(path: '/offline', builder: (_, _) => const _Offline()),
      GoRoute(
        path: '/login',
        builder: (_, _) {
          final session = ref.read(sessionProvider);
          return LoginScreen(reason: session is SignedOut ? session.reason : null);
        },
      ),
      GoRoute(path: '/name', builder: (_, _) => const NameScreen()),
      GoRoute(path: '/onboarding', builder: (_, _) => const OnboardingScreen()),
      ShellRoute(
        builder: (context, state, child) => AppShell(location: state.uri.path, child: child),
        routes: [
          GoRoute(path: '/more', builder: (_, _) => const MoreScreen()),
          GoRoute(path: '/notifications', builder: (_, _) => const NotificationsScreen()),
          ...featureRoutes(),
        ],
      ),
    ],
  );

  PushService.onOpenLink = (link) {
    final route = appRouteForLink(link);
    if (route != null) router.push(route);
  };
  return router;
});

class _Splash extends StatelessWidget {
  const _Splash();

  @override
  Widget build(BuildContext context) => const Scaffold(
        body: Center(child: CircularProgressIndicator()),
      );
}

class _Offline extends ConsumerWidget {
  const _Offline();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    return Scaffold(
      body: SafeArea(
        child: Center(
          child: ErrorState(
            message: session is SessionOffline ? session.message : 'Please try again.',
            onRetry: () => ref.read(sessionProvider.notifier).restore(),
          ),
        ),
      ),
    );
  }
}
