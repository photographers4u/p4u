import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/date_symbol_data_local.dart';
import 'package:p4u_core/auth/token_store.dart';
import 'package:shared_preferences/shared_preferences.dart';

import 'app.dart';
import 'state/prefs.dart';

Future<void> main() async {
  WidgetsFlutterBinding.ensureInitialized();
  SystemChrome.setEnabledSystemUIMode(SystemUiMode.edgeToEdge);
  await SystemChrome.setPreferredOrientations([DeviceOrientation.portraitUp]);
  await initializeDateFormatting('en_IN');

  final tokens = TokenStore();
  await tokens.load();
  final prefs = await SharedPreferences.getInstance();

  runApp(ProviderScope(
    overrides: [
      tokenStoreProvider.overrideWithValue(tokens),
      sharedPreferencesProvider.overrideWithValue(prefs),
    ],
    // Screens show their own retry button; don't retry silently.
    retry: (_, _) => null,
    child: const ClientApp(),
  ));
}
