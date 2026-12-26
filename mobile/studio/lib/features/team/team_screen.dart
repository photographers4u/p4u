import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';
import 'team_sheets.dart';

/// GET /mobile/team?type= (the web's /studio/team).
final teamProvider = FutureProvider.autoDispose.family<Json, String?>(
  (ref, type) => ref.watch(apiProvider).get('/mobile/team', query: {'type': type}),
);

/// Mirrors studioAccessLabels / studioAccessDescriptions in
/// src/lib/studio-permissions.ts.
const accessLabels = <String, String>{
  'manager': 'Manager',
  'editor': 'Editor',
  'crew': 'Crew',
  'none': 'No login',
};

const accessDescriptions = <String, String>{
  'manager': "Runs day to day: enquiries, quotes, projects, invoices and finances. Can't change settings, team or billing.",
  'editor': 'Post production and deliverables, plus the schedule. No money, no enquiries.',
  'crew': 'Sees the shoot schedule and fills in data backup. Nothing else.',
  'none': "On your roster for scheduling, but can't log in.",
};

class TeamScreen extends ConsumerStatefulWidget {
  const TeamScreen({super.key, this.initialType});

  /// `in_house` or `freelancer` (the web's ?type=).
  final String? initialType;

  @override
  ConsumerState<TeamScreen> createState() => _TeamScreenState();
}

class _TeamScreenState extends ConsumerState<TeamScreen> {
  late String? _type = L.memberTypeLabels.containsKey(widget.initialType) ? widget.initialType : null;

  void _reload() => ref.invalidate(teamProvider);

  Future<void> _add() async {
    if (await showMemberSheet(context)) _reload();
  }

  Future<void> _invite() async {
    if (await showP4uInviteSheet(context)) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(teamProvider(_type));
    return AppPage(
      title: 'Team',
      subtitle: 'Your crew, their roles and your freelancer bench.',
      actions: [
        IconButton(
          tooltip: 'Add from Photographers4U',
          icon: const Icon(Icons.person_search_rounded),
          onPressed: _invite,
        ),
      ],
      onRefresh: () async => _reload(),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _add,
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add member'),
      ),
      slivers: asyncSlivers(data, onRetry: _reload, (json) {
        final counts = json.obj('counts');
        final members = json.list('members');
        final pending = json.integer('pendingInvites');
        final bookings = json.obj('bookings');
        final profiles = json.obj('profiles');
        return [
          SliverToBoxAdapter(
            child: ChipsBar<String?>(
              options: [
                ChipOption(null, 'Everyone', count: counts.integer('all')),
                ChipOption('in_house', 'In-house', count: counts.integer('in_house')),
                ChipOption('freelancer', 'Freelancers', count: counts.integer('freelancer')),
              ],
              selected: _type,
              onSelected: (v) => setState(() => _type = v),
            ),
          ),
          if (pending > 0)
            PageSliver(
              top: Space.md,
              child: Container(
                padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
                decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: Radii.field),
                child: Text(
                  '${Fmt.plural(pending, 'invite')} waiting for a reply. Invited photographers can be assigned to events once they accept.',
                  style: const TextStyle(color: Color(0xFF92400E), fontSize: 13),
                ),
              ),
            ),
          if (members.isEmpty)
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.groups_rounded,
                title: 'No one here yet',
                message: "Add the people you shoot with so you can assign them to events and see who's free.",
                action: Wrap(
                  spacing: Space.sm,
                  runSpacing: Space.sm,
                  alignment: WrapAlignment.center,
                  children: [
                    OutlinedButton.icon(
                      onPressed: _invite,
                      icon: const Icon(Icons.person_search_rounded),
                      label: const Text('Add from Photographers4U'),
                    ),
                    FilledButton.icon(onPressed: _add, icon: const Icon(Icons.add_rounded), label: const Text('Add member')),
                  ],
                ),
              ),
            )
          else ...[
            PageSliver(
              top: Space.md,
              child: OutlinedButton.icon(
                onPressed: _invite,
                icon: const Icon(Icons.person_search_rounded),
                label: const Text('Add from Photographers4U'),
              ),
            ),
            PageList(
              top: Space.md,
              itemCount: members.length,
              itemBuilder: (context, i) {
                final m = members[i];
                final profileId = m.strOrNull('p4uPhotographerId');
                final profile = profileId == null ? null : profiles.objOrNull(profileId);
                return _MemberCard(
                  member: m,
                  profile: profile,
                  shoots: bookings.integer(m.str('id')),
                  onChanged: _reload,
                );
              },
            ),
          ],
        ];
      }),
    );
  }
}

class _MemberCard extends ConsumerWidget {
  const _MemberCard({required this.member, required this.profile, required this.shoots, required this.onChanged});

  final Json member;
  final Json? profile;
  final int shoots;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final m = member;
    final invited = m.str('inviteStatus') == 'invited';
    final declined = m.str('inviteStatus') == 'declined';
    final isOwner = m.flag('isOwner');
    final phone = m.strOrNull('phone');
    final access = m.str('accessLevel', 'none');
    return SectionCard(
      onTap: () => showMemberActions(context, ref, m, profile: profile, onChanged: onChanged),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Avatar(name: m.str('name'), imageUrl: profile?.strOrNull('avatar')),
              const SizedBox(width: Space.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text.rich(
                      TextSpan(children: [
                        TextSpan(text: m.str('name')),
                        if (isOwner)
                          TextSpan(text: '  (you)', style: theme.textTheme.bodySmall),
                      ]),
                      style: theme.textTheme.titleSmall,
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                    const SizedBox(height: 2),
                    Text(
                      L.of(L.memberRoleLabels, m.str('role')),
                      style: theme.textTheme.bodySmall,
                    ),
                  ],
                ),
              ),
              IconButton(
                tooltip: 'More',
                icon: const Icon(Icons.more_horiz_rounded),
                onPressed: () => showMemberActions(context, ref, m, profile: profile, onChanged: onChanged),
              ),
            ],
          ),
          const SizedBox(height: Space.sm),
          Wrap(
            spacing: 6,
            runSpacing: 6,
            children: [
              StatusPill(L.of(L.memberTypeLabels, m.str('type')), tone: m.str('type') == 'in_house' ? Tone.primary : Tone.neutral),
              if (invited) const StatusPill('Invite pending', tone: Tone.warning),
              if (declined) const StatusPill('Declined / left'),
              if (profileId(m) != null) const StatusPill('P4U', tone: Tone.primary, icon: Icons.photo_camera_rounded),
              if (!isOwner && access != 'none') StatusPill('${accessLabels[access] ?? access} access', tone: Tone.success, icon: Icons.key_rounded),
            ],
          ),
          const SizedBox(height: Space.sm),
          if (invited)
            const InfoRow(icon: Icons.lock_outline_rounded, text: 'Contact shared when they accept')
          else if (phone != null)
            InfoRow(icon: Icons.phone_rounded, text: Fmt.phone(PhoneNumber.normalize(phone) ?? phone)),
          if (m.strOrNull('email') != null) InfoRow(icon: Icons.mail_outline_rounded, text: m.str('email')),
          const SizedBox(height: Space.xs),
          Row(
            children: [
              Text(
                m.numOrNull('dayRate') == null ? 'No day rate' : '${Fmt.inr(m.numOrNull('dayRate'))} / day',
                style: theme.textTheme.bodySmall,
              ),
              const Spacer(),
              Text('${Fmt.plural(shoots, 'shoot')} · next 60 days', style: theme.textTheme.bodySmall),
            ],
          ),
          if (!invited && phone != null) ...[
            const SizedBox(height: Space.md),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => Contact.call(context, phone),
                    icon: const Icon(Icons.call_rounded, size: 18),
                    label: const Text('Call'),
                  ),
                ),
                const SizedBox(width: Space.sm),
                Expanded(
                  child: OutlinedButton.icon(
                    onPressed: () => Contact.whatsapp(context, phone),
                    icon: const Icon(Icons.chat_rounded, size: 18, color: AppColors.whatsapp),
                    label: const Text('WhatsApp'),
                  ),
                ),
              ],
            ),
          ],
        ],
      ),
    );
  }
}

String? profileId(Json member) => member.strOrNull('p4uPhotographerId');

/// The "…" menu for one member.
Future<void> showMemberActions(
  BuildContext context,
  WidgetRef ref,
  Json m, {
  Json? profile,
  required VoidCallback onChanged,
}) {
  final api = ref.read(apiProvider);
  final id = m.str('id');
  final name = m.str('name');
  final phone = m.strOrNull('phone');
  final email = m.strOrNull('email');
  final invited = m.str('inviteStatus') == 'invited';
  final profilePath = profile?.strOrNull('profilePath');
  return showActionsSheet(
    context,
    title: name,
    actions: [
      if (!invited && phone != null) ...[
        SheetAction(Icons.call_rounded, 'Call', () => Contact.call(context, phone)),
        SheetAction(Icons.chat_rounded, 'WhatsApp', () => Contact.whatsapp(context, phone)),
      ],
      if (email != null) SheetAction(Icons.mail_outline_rounded, 'Email', () => Contact.email(context, email)),
      if (profilePath != null)
        SheetAction(Icons.open_in_new_rounded, 'View P4U profile', () => Contact.url(context, '${AppConfig.siteBase}$profilePath')),
      SheetAction(Icons.edit_rounded, 'Edit', () async {
        if (await showMemberSheet(context, member: m)) onChanged();
      }),
      if (!m.flag('isOwner')) ...[
        SheetAction(Icons.key_rounded, 'Studio access', () async {
          if (await showAccessSheet(context, m)) onChanged();
        }),
        SheetAction(Icons.delete_outline_rounded, 'Remove', destructive: true, () async {
          final sure = await confirmSheet(
            context,
            title: 'Remove $name?',
            message: "They'll be taken off every event crew and unassigned from enquiries. This can't be undone.",
            confirmLabel: 'Remove',
            destructive: true,
          );
          if (sure && context.mounted && await runAction(context, () => api.delete('/studio/members/$id'), success: '$name removed')) {
            onChanged();
          }
        }),
      ],
    ],
  );
}
