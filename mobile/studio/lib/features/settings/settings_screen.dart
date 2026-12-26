import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'settings_account.dart';
import 'settings_common.dart';
import 'settings_contract.dart';
import 'settings_payments.dart';
import 'settings_services.dart';

/// Tabs in the web's order (src/app/studio/(workspace)/settings/page.tsx).
enum SettingsTab {
  services('services', 'Services'),
  packages('packages', 'Packages'),
  payments('payments', 'Payment & invoice'),
  contract('contract', 'Contract'),
  documents('documents', 'Documents library'),
  access('access', 'Team access'),
  domain('domain', 'Custom domain'),
  workspace('workspace', 'Workspace'),
  account('account', 'Account'),
  security('security', 'Security');

  const SettingsTab(this.key, this.label);

  final String key;
  final String label;

  static SettingsTab parse(String? key) =>
      values.firstWhere((t) => t.key == key, orElse: () => SettingsTab.services);
}

/// Settings (`/settings`, optional `?tab=`).
class SettingsScreen extends ConsumerStatefulWidget {
  const SettingsScreen({super.key, this.initialTab});

  /// One of [SettingsTab.key]; defaults to services.
  final String? initialTab;

  @override
  ConsumerState<SettingsScreen> createState() => _SettingsScreenState();
}

class _SettingsScreenState extends ConsumerState<SettingsScreen> {
  late SettingsTab _tab = SettingsTab.parse(widget.initialTab);

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(settingsProvider);
    return AppPage(
      title: 'Settings',
      subtitle: 'Manage studio services, payments, contract template and your account.',
      header: PinnedBar(
        child: ChipsBar<SettingsTab>(
          options: [for (final t in SettingsTab.values) ChipOption(t, t.label)],
          selected: _tab,
          onSelected: (t) => setState(() => _tab = t),
        ),
      ),
      onRefresh: () async => ref.invalidate(settingsProvider),
      slivers: asyncSlivers(data, onRetry: () => ref.invalidate(settingsProvider), (json) {
        return [PageSliver(top: Space.md, child: _body(json))];
      }),
    );
  }

  /// Keyed on the server data so drafts reset after a save reloads it.
  Key _key(String name, Object? value) => ValueKey('$name:${jsonEncode(value)}');

  Widget _body(Json json) {
    final workspace = json.obj('workspace');
    switch (_tab) {
      case SettingsTab.services:
        return ServicesTab(key: _key('services', json['services']), services: json.obj('services'));
      case SettingsTab.packages:
        return PackagesTab(key: _key('packages', json['packages']), packages: json.list('packages'));
      case SettingsTab.payments:
        return PaymentsTab(
          key: _key('payments', [json['paymentSplits'], json['paymentModes'], json['invoice'], json['quoteSettings']]),
          splits: json.list('paymentSplits'),
          modes: json.strings('paymentModes'),
          invoice: json.obj('invoice'),
          quoteSettings: json.obj('quoteSettings'),
          studioName: workspace.str('name'),
        );
      case SettingsTab.contract:
        return ContractTab(key: _key('contract', json['contractTemplate']), template: json.list('contractTemplate'));
      case SettingsTab.documents:
        return const _ComingSoon(
          icon: Icons.folder_open_rounded,
          title: 'Documents library is coming soon',
          message: 'Keep reusable files like price lists and brochures in one place.',
        );
      case SettingsTab.access:
        return TeamAccessTab(rows: json.list('teamAccess'), studioName: workspace.str('name'));
      case SettingsTab.domain:
        return const _ComingSoon(
          icon: Icons.language_rounded,
          title: 'Custom domain is coming soon',
          message: 'Show client portals and enquiry pages on your own domain.',
        );
      case SettingsTab.workspace:
        return WorkspaceTab(key: _key('workspace', workspace), workspace: workspace);
      case SettingsTab.account:
        return AccountTab(key: _key('account', json['account']), account: json.obj('account'));
      case SettingsTab.security:
        return const SecurityTab();
    }
  }
}

class _ComingSoon extends StatelessWidget {
  const _ComingSoon({required this.icon, required this.title, required this.message});

  final IconData icon;
  final String title;
  final String message;

  @override
  Widget build(BuildContext context) => SectionCard(
        child: EmptyState(icon: icon, title: title, message: message),
      );
}
