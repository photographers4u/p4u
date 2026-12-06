import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';

import 'app.dart';
import 'core/api/api_client.dart';
import 'core/auth/session.dart';
import 'core/auth/token_store.dart';
import 'core/push/push_service.dart';
import 'features/notifications/notifications.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  await initializeDateFormatting('en_IN');

  final tokens = TokenStore();
  await tokens.load();
  await PushService.init();

  final container = ProviderContainer(
    overrides: [tokenStoreProvider.overrideWithValue(tokens)],
    // Screens show their own retry button; don't retry silently.
    retry: (_, _) => null,
  );

  final push = PushService(container.read(apiProvider));
  SessionHooks.onSignedIn.add((_) => push.register());
  SessionHooks.beforeSignOut.add(push.unregister);
  PushService.onForegroundMessage = () {
    unawaited(container.read(notificationsProvider.notifier).refresh());
  };

  runApp(UncontrolledProviderScope(container: container, child: const P4uApp()));
}
