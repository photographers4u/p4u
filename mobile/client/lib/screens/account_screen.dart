import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/ui/format.dart';

import '../links.dart';
import '../state/prefs.dart';
import '../state/session.dart';
import '../ui/kit.dart';
import '../ui/sign_in_sheet.dart';
import '../ui/tab_shell.dart';

/// Works signed out too (city, help, legal). Photographers use the Studio app.
class AccountScreen extends ConsumerWidget {
  const AccountScreen({super.key});

  Future<void> _signOut(BuildContext context, WidgetRef ref) async {
    final yes = await showDialog<bool>(
      context: context,
      builder: (context) => AlertDialog(
        title: const Text('Sign out?'),
        content: const Text('Your saved photographers stay on your account.'),
        actions: [
          TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Cancel')),
          TextButton(
            onPressed: () => Navigator.of(context).pop(true),
            style: TextButton.styleFrom(foregroundColor: C.danger),
            child: const Text('Sign out'),
          ),
        ],
      ),
    );
    if (yes ?? false) await ref.read(sessionProvider.notifier).signOut();
  }

  Future<void> _delete(BuildContext context) async {
    final deleted = await showAppSheet<bool>(context, (_) => const DeleteAccountForm());
    if ((deleted ?? false) && context.mounted) {
      toast(context, 'Account deleted. Your saved photographers have been removed.');
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionProvider);
    final user = session.user;
    final place = ref.watch(prefsProvider.select((p) => p.place));
    return Scaffold(
      body: Column(children: [
        const TitleBand('Account'),
        Expanded(
          child: ListView(
            padding: EdgeInsets.fromLTRB(20, 16, 20, tabBarSpace(context)),
            children: [
              if (session.loading)
                const Padding(padding: EdgeInsets.all(24), child: Center(child: CircularProgressIndicator()))
              else
                Container(
                  padding: const EdgeInsets.all(16),
                  decoration: BoxDecoration(border: Border.all(color: C.line), borderRadius: R.xl),
                  child: user == null
                      ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text('Sign in to Photographers4U', style: ts(17, C.heading, w600)),
                          const SizedBox(height: 2),
                          Text('Save photographers and enquire without retyping your details.', style: ts(14, C.body, FontWeight.w400, 20)),
                          const SizedBox(height: 14),
                          Btn('Sign in', height: 44, expand: false, onPressed: () => ensureSignedIn(context, ref)),
                        ])
                      : _identity(context, user),
                ),
              const SizedBox(height: 20),
              const Caps('Preferences'),
              const SizedBox(height: 8),
              _Group([
                _Item(Icons.location_on_outlined, 'City', value: place, onTap: () => context.push('/city')),
              ]),
              const SizedBox(height: 20),
              const Caps('Help & legal'),
              const SizedBox(height: 8),
              _Group([
                _Item(
                  Icons.help_outline_rounded,
                  'Help & support',
                  external: true,
                  onTap: () => openLink(Links.support, context: context, failed: 'Email us at ${Links.support.path}'),
                ),
                _Item(Icons.privacy_tip_outlined, 'Privacy policy', external: true, onTap: () => openLink(Links.privacy, context: context)),
                _Item(Icons.description_outlined, 'Terms of service', external: true, onTap: () => openLink(Links.terms, context: context)),
              ]),
              if (user != null) ...[
                const SizedBox(height: 20),
                _Group([_Item(Icons.logout_rounded, 'Sign out', onTap: () => _signOut(context, ref))]),
                const SizedBox(height: 8),
                TextButton(
                  onPressed: () => _delete(context),
                  style: TextButton.styleFrom(foregroundColor: C.danger),
                  child: const Text('Delete account'),
                ),
              ],
            ],
          ),
        ),
      ]),
    );
  }

  Widget _identity(BuildContext context, AuthUser user) => Row(children: [
        Container(
          width: 56,
          height: 56,
          alignment: Alignment.center,
          decoration: const BoxDecoration(color: C.brandSoft, borderRadius: R.xxl),
          child: user.hasRealName
              ? Text(user.name.trim().characters.first.toUpperCase(), style: ts(22, C.brand, w600))
              : const Icon(Icons.person_rounded, size: 28, color: C.brand),
        ),
        const SizedBox(width: 14),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(user.hasRealName ? titleCase(user.name) : 'Add your name', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(17, C.heading, w600)),
            Text(Fmt.phone(user.phoneNumber), style: ts(14, C.body)),
          ]),
        ),
        Btn(
          user.hasRealName ? 'Edit' : 'Add',
          style: BtnStyle.outline,
          height: 38,
          fontSize: 13,
          expand: false,
          onPressed: () => showAppSheet<void>(
            context,
            (context) => NameForm(initial: user.hasRealName ? user.name : '', onDone: () => Navigator.of(context).pop()),
          ),
        ),
      ]);
}

class _Group extends StatelessWidget {
  const _Group(this.items);

  final List<_Item> items;

  @override
  Widget build(BuildContext context) => Material(
        color: Colors.white,
        shape: const RoundedRectangleBorder(borderRadius: R.xl, side: BorderSide(color: C.line)),
        clipBehavior: Clip.antiAlias,
        child: Column(children: [
          for (final (i, item) in items.indexed) ...[if (i > 0) const Divider(color: C.hairline), item],
        ]),
      );
}

class _Item extends StatelessWidget {
  const _Item(this.icon, this.label, {required this.onTap, this.value, this.external = false});

  final IconData icon;
  final String label;
  final String? value;
  final bool external;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 15),
          child: Row(children: [
            Icon(icon, size: 20, color: C.slate),
            const SizedBox(width: 12),
            Expanded(child: Text(label, style: ts(15))),
            if (value != null) Text(value!, style: ts(15, C.subtle)),
            const SizedBox(width: 4),
            Icon(external ? Icons.open_in_new_rounded : Icons.chevron_right_rounded, size: external ? 17 : 20, color: C.muted),
          ]),
        ),
      );
}

/// Permanent deletion (both stores require it). A fresh WhatsApp code proves
/// it's them and gives the fresh session the server asks for.
class DeleteAccountForm extends ConsumerStatefulWidget {
  const DeleteAccountForm({super.key});

  @override
  ConsumerState<DeleteAccountForm> createState() => _DeleteAccountFormState();
}

class _DeleteAccountFormState extends ConsumerState<DeleteAccountForm> {
  late final String? _phone = ref.read(userProvider)?.phoneNumber;
  final _code = TextEditingController();
  bool _codeSent = false;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() body) async {
    if (_busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await body();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _send() => _run(() async {
        try {
          await ref.read(sessionProvider.notifier).sendOtp(_phone!);
          if (mounted) setState(() => _codeSent = true);
        } on ApiException catch (e) {
          if (mounted) setState(() => _error = sendCodeError(e));
        }
      });

  Future<void> _confirm() => _run(() async {
        final session = ref.read(sessionProvider.notifier);
        try {
          await session.verifyOtp(_phone!, _code.text);
        } on ApiException catch (e) {
          _code.clear();
          if (mounted) setState(() => _error = codeError(e));
          return;
        }
        try {
          await session.deleteAccount();
          if (mounted) Navigator.of(context).pop(true);
        } on ApiException catch (e) {
          // The server explains, e.g. photographers must contact support.
          if (mounted) setState(() => _error = e.message);
        }
      });

  @override
  Widget build(BuildContext context) {
    final body = ts(15, C.body, FontWeight.w400, 22);
    if (_phone == null) {
      return Column(crossAxisAlignment: CrossAxisAlignment.start, spacing: 10, children: [
        Text('Delete account', style: ts(20, C.heading, w700)),
        Text('This account has no phone number to verify with. Please contact support to delete it.', style: body),
        Btn('Close', style: BtnStyle.outline, onPressed: () => Navigator.of(context).pop()),
      ]);
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: _codeSent
          ? [
              Text("Confirm it's you", style: ts(20, C.heading, w700)),
              const SizedBox(height: 8),
              Text('Enter the code we sent on WhatsApp to ${Fmt.phone(_phone)}.', style: body),
              const SizedBox(height: 16),
              // Deleting waits for the button, never the last digit.
              CodeField(controller: _code, onCompleted: () {}, onChanged: () => setState(() {})),
              ErrorLine(_error),
              const SizedBox(height: 18),
              Btn('Delete my account', style: BtnStyle.danger, busy: _busy, onPressed: _code.text.length == 6 ? _confirm : null),
              Center(child: TextButton(onPressed: _busy ? null : _send, child: const Text("Didn't get it? Resend"))),
              Btn('Cancel', style: BtnStyle.ghost, height: 44, onPressed: _busy ? null : () => Navigator.of(context).pop()),
            ]
          : [
              const CircleAvatar(
                radius: 26,
                backgroundColor: Color(0xFFFEE2E2),
                child: Icon(Icons.warning_amber_rounded, size: 28, color: C.danger),
              ),
              const SizedBox(height: 12),
              Text('Delete your account?', style: ts(20, C.heading, w700)),
              const SizedBox(height: 8),
              Text("This permanently deletes your account, your saved photographers and your notifications. It can't be undone.", style: body),
              const SizedBox(height: 8),
              Text("Enquiries you've already sent stay with the photographers you contacted.", style: body),
              ErrorLine(_error),
              const SizedBox(height: 18),
              Btn('Continue', style: BtnStyle.danger, busy: _busy, onPressed: _send),
              const SizedBox(height: 6),
              Btn('Keep my account', style: BtnStyle.ghost, height: 44, onPressed: _busy ? null : () => Navigator.of(context).pop()),
            ],
    );
  }
}
