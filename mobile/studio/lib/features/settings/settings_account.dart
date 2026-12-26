import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/session.dart';
import 'settings_common.dart';

// ---------------------------------------------------------------------------
// Team access (TeamAccessSettings)
// ---------------------------------------------------------------------------

/// src/lib/studio-permissions.ts
const _accessLabels = <String, String>{
  'manager': 'Manager',
  'editor': 'Editor',
  'crew': 'Crew',
  'none': 'No login',
};

const _accessDescriptions = <String, String>{
  'manager': "Runs day to day: enquiries, quotes, projects, invoices and finances. Can't change settings, team or billing.",
  'editor': 'Post production and deliverables, plus the schedule. No money, no enquiries.',
  'crew': 'Sees the shoot schedule and fills in data backup. Nothing else.',
  'none': "On your roster for scheduling, but can't log in.",
};

class TeamAccessTab extends ConsumerWidget {
  const TeamAccessTab({super.key, required this.rows, required this.studioName});

  /// getTeamAccessRows: id, name, jobLabel, phone, accessLevel, linked,
  /// pendingInvite, fromP4uInvite.
  final List<Json> rows;
  final String studioName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SettingsBlock(
          title: 'Give your team their own login',
          description:
              'They log in with a WhatsApp OTP on the number on their team entry and only see what their access allows. Money details stay with you and your managers.',
          children: [
            for (final e in _accessLabels.entries)
              Padding(
                padding: const EdgeInsets.only(bottom: Space.sm),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  SizedBox(width: 78, child: Text(e.value, style: theme.textTheme.titleSmall)),
                  Expanded(child: Text(_accessDescriptions[e.key]!, style: theme.textTheme.bodySmall)),
                ]),
              ),
          ],
        ),
        const SizedBox(height: Space.md),
        if (rows.isEmpty)
          SectionCard(
            child: EmptyState(
              icon: Icons.groups_rounded,
              title: 'No team members yet',
              message: 'Add your crew on the Team page, then give them access here.',
              action: FilledButton(onPressed: () => context.push('/team'), child: const Text('Go to Team')),
            ),
          )
        else
          for (final row in rows)
            Padding(
              padding: const EdgeInsets.only(bottom: Space.sm),
              child: _AccessRow(row: row, studioName: studioName),
            ),
      ],
    );
  }
}

class _AccessRow extends ConsumerStatefulWidget {
  const _AccessRow({required this.row, required this.studioName});

  final Json row;
  final String studioName;

  @override
  ConsumerState<_AccessRow> createState() => _AccessRowState();
}

class _AccessRowState extends ConsumerState<_AccessRow> {
  late String _level = widget.row.str('accessLevel', 'none');
  bool _saving = false;

  @override
  void didUpdateWidget(covariant _AccessRow old) {
    super.didUpdateWidget(old);
    if (old.row.str('accessLevel') != widget.row.str('accessLevel')) _level = widget.row.str('accessLevel', 'none');
  }

  String _shareText() {
    final row = widget.row;
    final how = row.flag('fromP4uInvite')
        ? 'with your Photographers4U account'
        : 'with your WhatsApp number ${row.str('phone')} (OTP on WhatsApp)';
    final origin = AppConfig.siteBase.replaceAll(RegExp(r'/$'), '');
    return 'Hi ${row.str('name')}, you now have ${_accessLabels[_level]} access to ${widget.studioName} on P4U Studio.\n'
        'Log in $how: $origin/login?callbackUrl=/studio';
  }

  Future<void> _change(String next) async {
    if (next == _level) return;
    final previous = _level;
    final name = widget.row.str('name');
    setState(() {
      _level = next;
      _saving = true;
    });
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).patch('/studio/members/${widget.row.str('id')}/access', {'accessLevel': next}),
      success: next == 'none' ? '$name can no longer log in' : '$name is now ${_accessLabels[next]}',
    );
    if (!mounted) return;
    setState(() {
      _saving = false;
      if (!ok) _level = previous;
    });
    if (ok) ref.invalidate(settingsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final row = widget.row;
    final phone = row.strOrNull('phone');
    final canLogIn = row.flag('fromP4uInvite') || phone != null;
    final locked = _saving || row.flag('pendingInvite') || !canLogIn;
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Avatar(name: row.str('name'), size: 38),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(row.str('name'), style: theme.textTheme.titleSmall),
              Text(row.str('jobLabel'), style: theme.textTheme.bodySmall),
            ]),
          ),
          if (row.flag('pendingInvite'))
            const StatusPill('Invite not accepted', tone: Tone.warning)
          else if (_level != 'none')
            row.flag('linked') ? const StatusPill('Has logged in', tone: Tone.success) : const StatusPill('Waiting for first login'),
        ]),
        const SizedBox(height: Space.sm),
        Text(
          row.flag('fromP4uInvite')
              ? 'Logs in with their Photographers4U account'
              : phone != null
                  ? 'Logs in with WhatsApp ${Fmt.phone(phone)}'
                  : 'Add a WhatsApp number on the Team page to give a login',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: Space.md),
        Row(children: [
          Expanded(
            child: OutlinedButton.icon(
              onPressed: locked
                  ? null
                  : () => showActionsSheet(
                        context,
                        title: 'Access for ${row.str('name')}',
                        actions: [
                          for (final e in _accessLabels.entries)
                            SheetAction(
                              e.key == _level ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
                              e.value,
                              () => _change(e.key),
                            ),
                        ],
                      ),
              icon: _saving
                  ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
                  : const Icon(Icons.shield_outlined, size: 18),
              label: Text(_accessLabels[_level] ?? _level),
            ),
          ),
          if (_level != 'none' && phone != null) ...[
            const SizedBox(width: Space.sm),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => Contact.whatsapp(context, phone, text: _shareText()),
                icon: const Icon(Icons.chat_rounded, size: 18, color: AppColors.whatsapp),
                label: const Text('Send login'),
              ),
            ),
          ],
        ]),
      ]),
    );
  }
}

// ---------------------------------------------------------------------------
// Workspace (StudioSettingsForm + NotificationSettings)
// ---------------------------------------------------------------------------

class WorkspaceTab extends ConsumerStatefulWidget {
  const WorkspaceTab({super.key, required this.workspace});

  /// name, kind, phone, city, notifyEmail.
  final Json workspace;

  @override
  ConsumerState<WorkspaceTab> createState() => _WorkspaceTabState();
}

class _WorkspaceTabState extends ConsumerState<WorkspaceTab> {
  final _form = GlobalKey<FormState>();
  late final _name = TextEditingController(text: widget.workspace.str('name'));
  late final _phone = TextEditingController(text: widget.workspace.str('phone'));
  late final _city = TextEditingController(text: widget.workspace.str('city'));
  late String _kind = widget.workspace.str('kind', 'solo');
  late bool _email = widget.workspace.flag('notifyEmail', true);
  bool _saving = false;
  bool _savingNotify = false;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _city.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();
    setState(() => _saving = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).patch('/studio', {
        'name': _name.text.trim(),
        'kind': _kind,
        'phone': textOrNull(_phone),
        'city': textOrNull(_city),
      }),
      success: 'Settings saved',
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) {
      ref.invalidate(settingsProvider);
      ref.read(sessionProvider.notifier).refresh();
    }
  }

  Future<void> _toggleEmail(bool value) async {
    final previous = _email;
    setState(() {
      _email = value;
      _savingNotify = true;
    });
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/notify-settings', {'email': value}),
      success: 'Notification settings saved',
    );
    if (!mounted) return;
    setState(() {
      _savingNotify = false;
      if (!ok) _email = previous;
    });
    if (ok) ref.invalidate(settingsProvider);
  }

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SettingsBlock(
          title: 'Workspace',
          children: [
            Form(
              key: _form,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                const SectionHeader('How do you work?'),
                _KindOption(
                  icon: Icons.photo_camera_rounded,
                  title: 'I shoot solo',
                  description: 'Freelancer who sometimes hires second shooters.',
                  selected: _kind == 'solo',
                  onTap: () => setState(() => _kind = 'solo'),
                ),
                const SizedBox(height: Space.sm),
                _KindOption(
                  icon: Icons.apartment_rounded,
                  title: 'I run a studio',
                  description: 'A team of photographers, filmmakers and editors.',
                  selected: _kind == 'studio',
                  onTap: () => setState(() => _kind = 'studio'),
                ),
                const SizedBox(height: Space.lg),
                AppTextField(
                  controller: _name,
                  label: _kind == 'studio' ? 'Studio name' : 'Business name',
                  required: true,
                  hint: 'Moments Photography',
                  capitalization: TextCapitalization.words,
                  formatters: [LengthLimitingTextInputFormatter(120)],
                ),
                const FieldGap(),
                AppTextField(controller: _phone, label: 'WhatsApp number', keyboard: TextInputType.phone, hint: '+91 98200 12345', formatters: [LengthLimitingTextInputFormatter(30)]),
                const FieldGap(),
                AppTextField(controller: _city, label: 'City', hint: 'Pune', capitalization: TextCapitalization.words, formatters: [LengthLimitingTextInputFormatter(80)]),
                const SizedBox(height: Space.lg),
                Align(
                  alignment: Alignment.centerLeft,
                  child: FilledButton(
                    onPressed: _saving ? null : _save,
                    child: Text(_saving ? 'Saving…' : 'Save changes'),
                  ),
                ),
              ]),
            ),
          ],
        ),
        const SizedBox(height: Space.md),
        SettingsBlock(
          title: 'Notifications',
          description: "You always see alerts in Studio. Choose whether they're also emailed to you.",
          children: [
            SwitchRow(
              title: 'Email',
              subtitle: 'New enquiries and client activity, with the full details.',
              value: _email,
              onChanged: _savingNotify ? null : _toggleEmail,
            ),
          ],
        ),
      ],
    );
  }
}

class _KindOption extends StatelessWidget {
  const _KindOption({required this.icon, required this.title, required this.description, required this.selected, required this.onTap});

  final IconData icon;
  final String title;
  final String description;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final primary = theme.colorScheme.primary;
    return SectionCard(
      onTap: onTap,
      padding: const EdgeInsets.all(Space.md),
      borderColor: selected ? primary : null,
      color: selected ? primary.withValues(alpha: 0.05) : null,
      child: Row(children: [
        Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(
            color: selected ? primary : theme.colorScheme.surfaceContainerHighest,
            borderRadius: BorderRadius.circular(Radii.sm),
          ),
          child: Icon(icon, size: 18, color: selected ? Colors.white : theme.colorScheme.onSurfaceVariant),
        ),
        const SizedBox(width: Space.md),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: theme.textTheme.titleSmall),
            Text(description, style: theme.textTheme.bodySmall),
          ]),
        ),
        if (selected) Icon(Icons.check_circle_rounded, color: primary, size: 20),
      ]),
    );
  }
}

// ---------------------------------------------------------------------------
// Account (AccountForm + PhoneNumberSection)
// ---------------------------------------------------------------------------

/// Phone sign-ups get a placeholder address; treat it as no email.
String _contactEmail(String? email) => email == null || email.endsWith('.invalid') ? '' : email;

class AccountTab extends ConsumerStatefulWidget {
  const AccountTab({super.key, required this.account});

  /// getAccountOverview: { pendingEmail, user }.
  final Json account;

  @override
  ConsumerState<AccountTab> createState() => _AccountTabState();
}

class _AccountTabState extends ConsumerState<AccountTab> {
  final _form = GlobalKey<FormState>();
  late final Json _user = widget.account.obj('user');
  late String _savedName = _user.str('name');
  late String _savedEmail = _contactEmail(_user.strOrNull('email'));
  late bool _verified = _user.flag('emailVerified');
  late String? _pendingEmail = widget.account.strOrNull('pendingEmail');
  late final _name = TextEditingController(text: _savedName);
  late final _email = TextEditingController(text: _savedEmail);
  bool _saving = false;
  bool _resending = false;

  @override
  void dispose() {
    _name.dispose();
    _email.dispose();
    super.dispose();
  }

  void _refreshAll() {
    ref.read(sessionProvider.notifier).refresh();
  }

  Future<void> _save() async {
    if (!(_form.currentState?.validate() ?? false)) return;
    FocusScope.of(context).unfocus();
    final nextName = _name.text.trim();
    final nextEmail = _email.text.trim().toLowerCase();
    final nameChanged = nextName != _savedName;
    final emailChanged = nextEmail != _savedEmail.toLowerCase();
    if (nextEmail.isEmpty && _savedEmail.isNotEmpty) {
      toast(context, "Your email can't be removed, only changed.", error: true);
      return;
    }
    if (!nameChanged && !emailChanged) {
      toast(context, "There aren't any changes to save yet.");
      return;
    }
    setState(() => _saving = true);
    final api = ref.read(apiProvider);
    try {
      if (nameChanged) {
        await api.post('/auth/update-user', {'name': nextName});
        _savedName = nextName;
      }
      if (emailChanged) {
        final payload = await api.post('/account/change-email', {'newEmail': nextEmail});
        if (!mounted) return;
        if (payload['emailUpdated'] == false && payload['currentEmail'] is String) {
          final current = payload.str('currentEmail');
          final pending = payload.strOrNull('pendingEmail');
          setState(() {
            _pendingEmail = pending;
            _email.text = current;
          });
          toast(context, 'We sent an approval email to $current. Open that inbox to approve switching to ${pending ?? nextEmail}.');
        } else {
          setState(() {
            _savedEmail = nextEmail;
            _verified = false;
            _pendingEmail = null;
          });
          toast(
            context,
            payload['verificationEmailSent'] != false
                ? 'Your email was updated. Check your inbox for the verification link.'
                : "Your email was updated, but we couldn't send the verification email automatically. Use the resend button below.",
          );
        }
      } else if (mounted) {
        toast(context, 'Your profile details were updated.');
      }
      _refreshAll();
    } catch (error) {
      if (mounted) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted) setState(() => _saving = false);
    }
  }

  Future<void> _resend() async {
    setState(() => _resending = true);
    try {
      final payload = await ref.read(apiProvider).post('/account/resend-verification');
      if (mounted) toast(context, 'We sent another verification email to ${payload.strOrNull('email') ?? _savedEmail}.');
    } catch (error) {
      if (mounted) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted) setState(() => _resending = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final phone = _user.strOrNull('phoneNumber');
    final phoneVerified = phone != null && _user.flag('phoneNumberVerified');
    final hasEmail = _savedEmail.isNotEmpty;
    final busy = _saving || _resending;
    final emailStatus = !hasEmail ? 'Not added' : (_verified ? 'Verified' : 'Unverified');
    final emailDescription = !hasEmail
        ? 'Optional. Add an email to get receipts and updates, or to log in with email.'
        : _pendingEmail != null
            ? 'We sent an approval email to $_savedEmail. Open that inbox to approve switching this account to $_pendingEmail.'
            : _verified
                ? "Changing your email? We'll send a link to your current inbox to confirm before switching."
                : 'This email address is unverified. Resend the verification link if you need another copy.';

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SettingsBlock(
          title: 'WhatsApp number',
          description: phoneVerified
              ? 'You log in with codes sent to this number.'
              : 'Add your number to log in with a WhatsApp code, no password needed.',
          trailing: phoneVerified
              ? OutlinedButton(
                  style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                  onPressed: () => _linkPhone(context),
                  child: const Text('Change'),
                )
              : null,
          children: [
            if (phoneVerified)
              Row(children: [
                Text(Fmt.phone(phone), style: theme.textTheme.titleMedium),
                const SizedBox(width: Space.sm),
                const StatusPill('Verified', tone: Tone.success, icon: Icons.check_rounded),
              ])
            else
              Align(
                alignment: Alignment.centerLeft,
                child: FilledButton.icon(
                  onPressed: () => _linkPhone(context),
                  icon: const Icon(Icons.chat_rounded, size: 18),
                  label: const Text('Send code on WhatsApp'),
                ),
              ),
          ],
        ),
        const SizedBox(height: Space.md),
        SettingsBlock(
          title: 'Profile',
          children: [
            Form(
              key: _form,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                AppTextField(controller: _name, label: 'Display name', required: true, hint: 'Your name', capitalization: TextCapitalization.words),
                Padding(
                  padding: const EdgeInsets.only(top: 4, left: 4),
                  child: Text('How your name appears across the app.', style: theme.textTheme.bodySmall),
                ),
                const SizedBox(height: Space.lg),
                Row(children: [
                  Text('Email address', style: theme.textTheme.labelLarge),
                  const SizedBox(width: Space.sm),
                  StatusPill(emailStatus, tone: !hasEmail ? Tone.neutral : (_verified ? Tone.success : Tone.warning)),
                  const Spacer(),
                  if (hasEmail && !_verified)
                    TextButton(
                      onPressed: busy ? null : _resend,
                      child: Text(_resending ? 'Sending…' : 'Resend verification'),
                    ),
                ]),
                const SizedBox(height: Space.sm),
                AppTextField(
                  controller: _email,
                  label: 'Email',
                  hint: 'you@example.com',
                  keyboard: TextInputType.emailAddress,
                  capitalization: TextCapitalization.none,
                  validator: (v) {
                    final value = (v ?? '').trim();
                    if (value.isEmpty) return null;
                    return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(value) ? null : 'Enter a valid email address.';
                  },
                ),
                Padding(
                  padding: const EdgeInsets.only(top: 4, left: 4),
                  child: Text(emailDescription, style: theme.textTheme.bodySmall),
                ),
                const SizedBox(height: Space.lg),
                Row(children: [
                  FilledButton(onPressed: busy ? null : _save, child: Text(_saving ? 'Saving changes…' : 'Save changes')),
                  const SizedBox(width: Space.sm),
                  OutlinedButton(
                    onPressed: busy
                        ? null
                        : () => setState(() {
                              _name.text = _savedName;
                              _email.text = _savedEmail;
                            }),
                    child: const Text('Reset'),
                  ),
                ]),
              ]),
            ),
          ],
        ),
      ],
    );
  }

  Future<void> _linkPhone(BuildContext context) async {
    final done = await _showPhoneLink(context);
    if (done && mounted) {
      toast(this.context, 'WhatsApp number verified.');
      ref.invalidate(settingsProvider);
      _refreshAll();
    }
  }
}

/// PhoneOtpForm with purpose "link": send a WhatsApp code, then verify with
/// updatePhoneNumber so it becomes the account's number. Resolves true once
/// verified.
Future<bool> _showPhoneLink(BuildContext context) async {
  String? sentTo;
  while (true) {
    if (!context.mounted) return false;
    final sent = await showAppSheet<bool>(
      context,
      builder: (_) => _PhoneStep(onSent: (phone) => sentTo = phone),
    );
    if (sent != true || sentTo == null || !context.mounted) return false;
    final verified = await showAppSheet<bool>(context, builder: (_) => _CodeStep(phone: sentTo!));
    if (verified == true) return true;
    if (verified != false) return false;
    // false = "Use a different number": back to the first step.
  }
}

class _PhoneStep extends ConsumerStatefulWidget {
  const _PhoneStep({required this.onSent});

  final ValueChanged<String> onSent;

  @override
  ConsumerState<_PhoneStep> createState() => _PhoneStepState();
}

class _PhoneStepState extends ConsumerState<_PhoneStep> {
  final _phone = TextEditingController();

  @override
  void dispose() {
    _phone.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'WhatsApp number',
        subtitle: "We'll send a code on WhatsApp to confirm it's yours.",
        submitLabel: 'Send code on WhatsApp',
        onSubmit: () async {
          final normalized = PhoneNumber.normalize(_phone.text);
          if (normalized == null) throw ApiException('Enter a valid 10-digit mobile number');
          await ref.read(apiProvider).post('/auth/phone-number/send-otp', {'phoneNumber': normalized});
          widget.onSent(normalized);
        },
        children: [
          AppTextField(
            controller: _phone,
            label: 'Mobile number',
            keyboard: TextInputType.phone,
            hint: '98200 12345',
            formatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d+ ]')), LengthLimitingTextInputFormatter(16)],
          ),
        ],
      );
}

class _CodeStep extends ConsumerStatefulWidget {
  const _CodeStep({required this.phone});

  final String phone;

  @override
  ConsumerState<_CodeStep> createState() => _CodeStepState();
}

class _CodeStepState extends ConsumerState<_CodeStep> {
  final _code = TextEditingController();

  @override
  void dispose() {
    _code.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Enter the code',
        subtitle: 'Code sent on WhatsApp to ${Fmt.phone(widget.phone)}',
        submitLabel: 'Verify',
        onSubmit: () async {
          final code = _code.text.trim();
          if (code.length < 4) throw ApiException('Enter the code from WhatsApp');
          await ref.read(apiProvider).post('/auth/phone-number/verify', {
            'phoneNumber': widget.phone,
            'code': code,
            'updatePhoneNumber': true,
          });
        },
        children: [
          AppTextField(
            controller: _code,
            label: 'Code',
            keyboard: TextInputType.number,
            formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(8)],
          ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Use a different number')),
          ),
        ],
      );
}

// ---------------------------------------------------------------------------
// Security (ChangePasswordForm + SignOutButton)
// ---------------------------------------------------------------------------

final _hasPasswordProvider = FutureProvider.autoDispose<bool>((ref) async {
  final data = await ref.watch(apiProvider).getRaw('/auth/list-accounts');
  if (data is! List) throw ApiException("We couldn't determine whether this account already has a password.");
  return data.whereType<Map>().any((a) => a['providerId'] == 'credential' || a['provider'] == 'credential');
});

class SecurityTab extends ConsumerWidget {
  const SecurityTab({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final hasPassword = ref.watch(_hasPasswordProvider);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SettingsBlock(
          title: 'Password',
          children: [
            hasPassword.when(
              loading: () => const Padding(padding: EdgeInsets.all(Space.lg), child: Center(child: CircularProgressIndicator())),
              error: (error, _) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text("Couldn't load your sign-in methods", style: theme.textTheme.titleSmall),
                Text(ApiException.from(error).message, style: theme.textTheme.bodySmall),
                const SizedBox(height: Space.sm),
                OutlinedButton(onPressed: () => ref.invalidate(_hasPasswordProvider), child: const Text('Try again')),
              ]),
              data: (has) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                  has
                      ? 'Change the password you use to sign in with email.'
                      : "Your account uses code sign-in and doesn't have a password. Set one up to also sign in with email and password.",
                  style: theme.textTheme.bodySmall,
                ),
                const SizedBox(height: Space.md),
                OutlinedButton.icon(
                  onPressed: () async {
                    final done = await showAppSheet<bool>(context, builder: (_) => _PasswordSheet(hasPassword: has));
                    if (done == true && context.mounted) {
                      toast(
                        context,
                        has ? 'Password updated successfully.' : 'Password set successfully. You can now sign in with email and password.',
                      );
                      ref.invalidate(_hasPasswordProvider);
                    }
                  },
                  icon: const Icon(Icons.lock_outline_rounded, size: 18),
                  label: Text(has ? 'Change password' : 'Set password'),
                ),
              ]),
            ),
          ],
        ),
        const SizedBox(height: Space.md),
        SettingsBlock(
          title: 'Sign out',
          description: 'End your current session on this device.',
          borderColor: AppColors.danger.withValues(alpha: 0.4),
          children: [
            Align(
              alignment: Alignment.centerLeft,
              child: FilledButton(
                style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
                onPressed: () async {
                  final sure = await confirmSheet(
                    context,
                    title: 'Leaving already?',
                    message: 'You’ll be logged out on this device. You can always come back anytime.',
                    confirmLabel: 'Yes, log me out',
                    destructive: true,
                  );
                  if (sure) await ref.read(sessionProvider.notifier).signOut();
                },
                child: const Text('Log out'),
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _PasswordSheet extends ConsumerStatefulWidget {
  const _PasswordSheet({required this.hasPassword});

  final bool hasPassword;

  @override
  ConsumerState<_PasswordSheet> createState() => _PasswordSheetState();
}

class _PasswordSheetState extends ConsumerState<_PasswordSheet> {
  final _current = TextEditingController();
  final _next = TextEditingController();
  final _confirm = TextEditingController();

  @override
  void dispose() {
    _current.dispose();
    _next.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Widget _field(TextEditingController c, String label, {String? Function(String?)? validator, String? helper}) => TextFormField(
        controller: c,
        obscureText: true,
        autocorrect: false,
        enableSuggestions: false,
        decoration: InputDecoration(labelText: label, helperText: helper),
        validator: validator,
      );

  @override
  Widget build(BuildContext context) => FormSheet(
        title: widget.hasPassword ? 'Change password' : 'Set password',
        submitLabel: widget.hasPassword ? 'Update password' : 'Set password',
        onSubmit: () async {
          final api = ref.read(apiProvider);
          if (widget.hasPassword) {
            try {
              await api.post('/auth/change-password', {
                'currentPassword': _current.text,
                'newPassword': _next.text,
                'revokeOtherSessions': false,
              });
            } on ApiException catch (error) {
              if (error.status == 400 || error.status == 401) throw ApiException('Your current password is incorrect');
              rethrow;
            }
          } else {
            await api.post('/account/set-password', {'newPassword': _next.text});
          }
        },
        children: [
          if (widget.hasPassword) ...[
            _field(_current, 'Current password', helper: "Needed to confirm it's really you", validator: (v) => (v ?? '').isEmpty ? 'Enter your current password' : null),
            const FieldGap(),
          ],
          _field(_next, 'New password', helper: 'At least 8 characters', validator: (v) => (v ?? '').length < 8 ? 'Must be at least 8 characters' : null),
          const FieldGap(),
          _field(_confirm, 'Confirm new password', validator: (v) => v != _next.text ? "Passwords don't match" : null),
        ],
      );
}
