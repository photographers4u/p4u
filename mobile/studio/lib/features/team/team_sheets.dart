import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';
import 'team_screen.dart';

/// Add or edit a roster member (the web's MemberSheet).
/// POST /studio/members or PATCH /studio/members/:id with memberInputSchema.
Future<bool> showMemberSheet(BuildContext context, {Json? member}) async =>
    await showAppSheet<bool>(context, builder: (_) => _MemberForm(member: member)) == true;

class _MemberForm extends ConsumerStatefulWidget {
  const _MemberForm({this.member});

  final Json? member;

  @override
  ConsumerState<_MemberForm> createState() => _MemberFormState();
}

class _MemberFormState extends ConsumerState<_MemberForm> {
  late final Json m = widget.member ?? {};
  late final _name = TextEditingController(text: m.str('name'));
  late final _phone = TextEditingController(text: m.str('phone'));
  late final _email = TextEditingController(text: m.str('email'));
  late final _rate = TextEditingController(text: m.numOrNull('dayRate')?.toString() ?? '');
  late String _role = m.str('role', 'photographer');
  late String _type = m.str('type', 'freelancer');

  @override
  void dispose() {
    for (final c in [_name, _phone, _email, _rate]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final editing = widget.member != null;
    return FormSheet(
      title: editing ? 'Edit ${m.str('name')}' : 'Add team member',
      subtitle: 'In-house crew and freelancers you book for shoots.',
      submitLabel: editing ? 'Save changes' : 'Add member',
      onSubmit: () async {
        final body = {
          'name': _name.text.trim(),
          'role': _role,
          'type': _type,
          'phone': textOrNull(_phone),
          'email': textOrNull(_email),
          'dayRate': intOrNull(_rate),
        };
        final api = ref.read(apiProvider);
        if (editing) {
          await api.patch('/studio/members/${m.str('id')}', body);
        } else {
          await api.post('/studio/members', body);
        }
        if (context.mounted) toast(context, editing ? 'Member updated' : 'Member added');
      },
      children: [
        AppTextField(controller: _name, label: 'Full name', required: true, hint: 'Aarav Patel', capitalization: TextCapitalization.words),
        const FieldGap(),
        Row(children: [
          Expanded(child: LabelDropdown(label: 'Role', labels: L.memberRoleLabels, value: _role, onChanged: (v) => setState(() => _role = v ?? _role))),
          const SizedBox(width: Space.md),
          Expanded(child: LabelDropdown(label: 'Works as', labels: L.memberTypeLabels, value: _type, onChanged: (v) => setState(() => _type = v ?? _type))),
        ]),
        const FieldGap(),
        AppTextField(controller: _phone, label: 'Phone', keyboard: TextInputType.phone, hint: '+91 98200 12345'),
        const FieldGap(),
        AppTextField(
          controller: _email,
          label: 'Email',
          keyboard: TextInputType.emailAddress,
          capitalization: TextCapitalization.none,
          hint: 'aarav@email.com',
          validator: (v) {
            final value = (v ?? '').trim();
            if (value.isEmpty) return null;
            return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(value) ? null : 'Please enter a valid email address';
          },
        ),
        const FieldGap(),
        AppTextField.money(_rate, 'Day rate'),
        Padding(
          padding: const EdgeInsets.only(top: Space.xs, left: Space.xs),
          child: Text('What you pay them per shoot day. Used for crew costing later.', style: Theme.of(context).textTheme.bodySmall),
        ),
      ],
    );
  }
}

/// Give or change a member's Studio login. PATCH /studio/members/:id/access.
Future<bool> showAccessSheet(BuildContext context, Json member) async =>
    await showAppSheet<bool>(context, builder: (_) => _AccessForm(member: member)) == true;

class _AccessForm extends ConsumerStatefulWidget {
  const _AccessForm({required this.member});

  final Json member;

  @override
  ConsumerState<_AccessForm> createState() => _AccessFormState();
}

class _AccessFormState extends ConsumerState<_AccessForm> {
  late String _level = widget.member.str('accessLevel', 'none');

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final m = widget.member;
    final invited = m.str('inviteStatus') == 'invited';
    final canLogin = m.strOrNull('phone') != null || m.strOrNull('p4uUserId') != null;
    return FormSheet(
      title: 'Studio access',
      subtitle: m.strOrNull('p4uUserId') != null
          ? '${m.str('name')} signs in with their Photographers4U account.'
          : '${m.str('name')} signs in with WhatsApp OTP on their roster number.',
      submitLabel: 'Save access',
      onSubmit: () async {
        await ref.read(apiProvider).patch('/studio/members/${m.str('id')}/access', {'accessLevel': _level});
        if (context.mounted) toast(context, 'Access updated');
      },
      children: [
        if (invited)
          _Note("They haven't accepted your invite yet. Give access once they do.")
        else if (!canLogin)
          _Note("Add their WhatsApp number first; that's what they log in with."),
        for (final entry in accessLabels.entries)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.sm),
            child: SectionCard(
              padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
              borderColor: _level == entry.key ? theme.colorScheme.primary : null,
              onTap: () => setState(() => _level = entry.key),
              child: Row(children: [
                Icon(
                  _level == entry.key ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
                  color: _level == entry.key ? theme.colorScheme.primary : theme.colorScheme.onSurfaceVariant,
                ),
                const SizedBox(width: Space.md),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(entry.value, style: theme.textTheme.titleSmall),
                    Text(accessDescriptions[entry.key] ?? '', style: theme.textTheme.bodySmall),
                  ]),
                ),
              ]),
            ),
          ),
      ],
    );
  }
}

class _Note extends StatelessWidget {
  const _Note(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Container(
        margin: const EdgeInsets.only(bottom: Space.md),
        padding: const EdgeInsets.all(Space.md),
        decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: Radii.field),
        child: Text(text, style: const TextStyle(color: Color(0xFF92400E), fontSize: 13)),
      );
}

/// Search Photographers4U and invite one (the web's P4uInviteDialog).
/// GET /studio/team/p4u-search?q=, then POST /studio/members/invite.
Future<bool> showP4uInviteSheet(BuildContext context) async =>
    await showAppSheet<bool>(context, builder: (_) => const _P4uInvite()) == true;

class _P4uInvite extends ConsumerStatefulWidget {
  const _P4uInvite();

  @override
  ConsumerState<_P4uInvite> createState() => _P4uInviteState();
}

class _P4uInviteState extends ConsumerState<_P4uInvite> {
  final _query = TextEditingController();
  Timer? _debounce;
  int _request = 0;
  bool _searching = false;
  bool _searched = false;
  List<Json> _results = const [];
  Json? _picked;
  String _role = 'photographer';
  String _type = 'freelancer';

  @override
  void dispose() {
    _debounce?.cancel();
    _query.dispose();
    super.dispose();
  }

  void _changed(String value) {
    _debounce?.cancel();
    final q = value.trim();
    if (q.length < 2) {
      setState(() {
        _results = const [];
        _searched = false;
        _searching = false;
      });
      return;
    }
    setState(() => _searching = true);
    _debounce = Timer(const Duration(milliseconds: 300), () => _search(q));
  }

  Future<void> _search(String q) async {
    final id = ++_request;
    try {
      final json = await ref.read(apiProvider).get('/studio/team/p4u-search', query: {'q': q});
      if (!mounted || id != _request) return;
      setState(() {
        _results = json.list('results');
        _searched = true;
      });
    } catch (error) {
      if (mounted && id == _request) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted && id == _request) setState(() => _searching = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final picked = _picked;
    if (picked != null) {
      return FormSheet(
        title: 'Add from Photographers4U',
        submitLabel: 'Send invite',
        onSubmit: () async {
          await ref.read(apiProvider).post('/studio/members/invite', {
            'photographerId': picked.str('id'),
            'role': _role,
            'type': _type,
          });
          if (context.mounted) toast(context, 'Invite sent to ${picked.str('name')}');
        },
        children: [
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: () => setState(() => _picked = null),
              icon: const Icon(Icons.arrow_back_rounded, size: 18),
              label: const Text('Back to results'),
            ),
          ),
          _PhotographerRow(result: picked),
          const FieldGap(),
          Row(children: [
            Expanded(child: LabelDropdown(label: 'Role', labels: L.memberRoleLabels, value: _role, onChanged: (v) => setState(() => _role = v ?? _role))),
            const SizedBox(width: Space.md),
            Expanded(child: LabelDropdown(label: 'Type', labels: L.memberTypeLabels, value: _type, onChanged: (v) => setState(() => _type = v ?? _type))),
          ]),
          const FieldGap(),
          Container(
            padding: const EdgeInsets.all(Space.md),
            decoration: BoxDecoration(color: Theme.of(context).colorScheme.surfaceContainerHighest.withValues(alpha: 0.5), borderRadius: Radii.field),
            child: Text(
              '${picked.str('name')} gets a notification on Photographers4U. They show as "Invite pending" on your team until they accept, and can be assigned to events after that.',
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        ],
      );
    }

    final theme = Theme.of(context);
    final q = _query.text.trim();
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Add from Photographers4U', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text(
            'Find a photographer on the platform and invite them to your team. Their phone and email are shared with you once they accept.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: Space.lg),
          TextField(
            controller: _query,
            autofocus: true,
            maxLength: 60,
            onChanged: _changed,
            textInputAction: TextInputAction.search,
            decoration: InputDecoration(
              hintText: 'Search by name or city…',
              counterText: '',
              prefixIcon: const Icon(Icons.search_rounded),
              suffixIcon: _searching
                  ? const Padding(
                      padding: EdgeInsets.all(14),
                      child: SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2)),
                    )
                  : null,
            ),
          ),
          const SizedBox(height: Space.md),
          if (q.length < 2)
            _Hint('Type at least 2 letters to search approved photographers.')
          else if (_searched && _results.isEmpty && !_searching)
            _Hint('No photographers found. Try another name or city.')
          else
            for (final result in _results)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: Space.xs),
                child: Row(children: [
                  Expanded(child: _PhotographerRow(result: result)),
                  const SizedBox(width: Space.sm),
                  switch (result.strOrNull('status')) {
                    'invited' || 'accepted' => Row(mainAxisSize: MainAxisSize.min, children: [
                        Icon(Icons.check_rounded, size: 16, color: theme.colorScheme.onSurfaceVariant),
                        const SizedBox(width: 4),
                        Text(result.str('status') == 'accepted' ? 'On your team' : 'Invited', style: theme.textTheme.bodySmall),
                      ]),
                    final status => FilledButton.tonalIcon(
                        style: FilledButton.styleFrom(minimumSize: const Size(0, 38), padding: const EdgeInsets.symmetric(horizontal: 12)),
                        onPressed: () => setState(() => _picked = result),
                        icon: const Icon(Icons.person_add_alt_rounded, size: 18),
                        label: Text(status == 'declined' ? 'Invite again' : 'Invite'),
                      ),
                  },
                ]),
              ),
        ],
      ),
    );
  }
}

class _Hint extends StatelessWidget {
  const _Hint(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: Space.xxl),
        child: Text(text, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall),
      );
}

class _PhotographerRow extends StatelessWidget {
  const _PhotographerRow({required this.result});

  final Json result;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final city = result.strOrNull('city');
    final exp = result.strOrNull('experienceYears');
    final path = result.strOrNull('profilePath');
    return Row(children: [
      Avatar(name: result.str('name'), imageUrl: result.strOrNull('avatar')),
      const SizedBox(width: Space.md),
      Expanded(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(result.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
          Wrap(spacing: Space.sm, crossAxisAlignment: WrapCrossAlignment.center, children: [
            if (city != null)
              Row(mainAxisSize: MainAxisSize.min, children: [
                Icon(Icons.place_outlined, size: 12, color: theme.colorScheme.onSurfaceVariant),
                Text(city, style: theme.textTheme.bodySmall),
              ]),
            if (exp != null) Text('$exp yrs exp.', style: theme.textTheme.bodySmall),
            if (path != null)
              InkWell(
                onTap: () => Contact.url(context, '${AppConfig.siteBase}$path'),
                child: Text('Profile ↗', style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.primary)),
              ),
          ]),
        ]),
      ),
    ]);
  }
}
