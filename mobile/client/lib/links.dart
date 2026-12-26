import 'package:flutter/material.dart';
import 'package:p4u_core/config.dart';
import 'package:url_launcher/url_launcher.dart';

import 'ui/kit.dart';

abstract final class Links {
  static final privacy = Uri.parse('${AppConfig.siteBase}/privacy-policy');
  static final terms = Uri.parse('${AppConfig.siteBase}/terms');
  static final support = Uri(scheme: 'mailto', path: 'support@photographers4u.app');

  static String profile(String slug) => '${AppConfig.siteBase}/p/$slug';
}

/// Opens a link outside the app; says so when nothing can open it.
Future<void> openLink(Uri uri, {required BuildContext context, String failed = "Couldn't open that"}) async {
  var opened = false;
  try {
    opened = await launchUrl(uri, mode: LaunchMode.externalApplication);
  } catch (_) {}
  if (!opened && context.mounted) toast(context, failed);
}
