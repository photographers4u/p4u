import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/auth/token_store.dart';

import 'app.dart';
import 'core/auth/session.dart';
import 'core/push/push_service.dart';
import 'core/router.dart';
import 'features/contact_sheets/uploader.dart';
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

  // Background photo uploads survive restarts; resume them now.
  unawaited(SheetUploader.instance.init(container.read(apiProvider)));
  SessionHooks.beforeSignOut.add(SheetUploader.instance.reset);
  SheetUploader.instance.onOpenUploads = () => rootNavigatorKey.currentContext?.push('/uploads');

  runApp(UncontrolledProviderScope(container: container, child: const P4uApp()));
}
