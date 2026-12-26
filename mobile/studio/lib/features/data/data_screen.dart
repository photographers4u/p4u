import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';
import '../notifications/notifications.dart';

/// GET /api/mobile/data: card slots (crew × events that happened) by project.
final dataOverviewProvider = FutureProvider.autoDispose<Json>((ref) => ref.watch(apiProvider).get('/mobile/data'));

Tone dataTone(String status) => switch (status) {
      'copied' => Tone.warning,
      'backed_up' => Tone.success,
      _ => Tone.neutral,
    };

/// Data backup: where every crew member's footage lives after each shoot.
class DataScreen extends ConsumerStatefulWidget {
  const DataScreen({super.key});

  @override
  ConsumerState<DataScreen> createState() => _DataScreenState();
}

class _DataScreenState extends ConsumerState<DataScreen> {
  /// Projects the user opened or closed; others follow "open if incomplete".
  final Map<String, bool> _expanded = {};

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(dataOverviewProvider);
    return AppPage(
      title: 'Data backup',
      subtitle: "Where every crew member's footage lives after each shoot, so no card gets formatted too early.",
      actions: const [NotificationBell()],
      onRefresh: () async => ref.invalidate(dataOverviewProvider),
      slivers: asyncSlivers(data, onRetry: () => ref.invalidate(dataOverviewProvider), (json) {
        final projects = json.list('projects');
        final total = json.integer('total');
        final canOpen = json.flag('canOpenProjects');
        return [
          PageSliver(
            top: Space.sm,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              StatTile(
                label: 'Card slots to track',
                value: '$total',
                caption: 'Crew × events that have happened',
                icon: Icons.sd_storage_rounded,
                tone: Tone.primary,
              ),
              const SizedBox(height: Space.md),
              TileGrid(children: [
                StatTile(label: 'Copied', value: '${json.integer('recorded')}/$total', icon: Icons.sd_storage_rounded, tone: Tone.warning),
                StatTile(label: 'Backed up twice', value: '${json.integer('backedUp')}/$total', icon: Icons.verified_user_rounded, tone: Tone.success),
              ]),
            ]),
          ),
          if (projects.isEmpty)
            const SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.sd_storage_rounded,
                title: 'Nothing to track yet',
                message: "After an event with assigned crew has happened, each person's cards show up here to log.",
              ),
            )
          else
            PageList(
              top: Space.lg,
              itemCount: projects.length,
              itemBuilder: (_, i) {
                final project = projects[i];
                final id = project.str('id');
                final complete = project.integer('backedUp') == project.integer('total');
                return _ProjectCard(
                  project: project,
                  expanded: _expanded[id] ?? !complete,
                  canOpen: canOpen,
                  onToggle: () => setState(() => _expanded[id] = !(_expanded[id] ?? !complete)),
                  onSaved: () => ref.invalidate(dataOverviewProvider),
                );
              },
            ),
        ];
      }),
    );
  }
}

class _ProjectCard extends StatelessWidget {
  const _ProjectCard({
    required this.project,
    required this.expanded,
    required this.canOpen,
    required this.onToggle,
    required this.onSaved,
  });

  final Json project;
  final bool expanded;
  final bool canOpen;
  final VoidCallback onToggle;
  final VoidCallback onSaved;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final total = project.integer('total');
    final safe = project.integer('backedUp');
    final complete = safe == total;
    return SectionCard(
      padding: EdgeInsets.zero,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        InkWell(
          onTap: onToggle,
          child: Padding(
            padding: const EdgeInsets.all(Space.lg),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                const Icon(Icons.sd_storage_rounded, size: 18, color: AppColors.primary),
                const SizedBox(width: Space.sm),
                Expanded(child: Text(project.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
                StatusPill(L.of(L.shootTypeLabels, project.str('type'))),
                AnimatedRotation(
                  turns: expanded ? 0.5 : 0,
                  duration: const Duration(milliseconds: 200),
                  child: const Icon(Icons.expand_more_rounded, color: AppColors.faint),
                ),
              ]),
              const SizedBox(height: Space.md),
              Row(children: [
                Expanded(
                  child: ProgressLine(
                    value: total == 0 ? 0 : safe / total,
                    color: complete ? AppColors.success : AppColors.warning,
                  ),
                ),
                const SizedBox(width: Space.md),
                Text(
                  '$safe/$total safe',
                  style: theme.textTheme.bodySmall?.copyWith(
                    color: complete ? AppColors.success : AppColors.warning,
                    fontWeight: FontWeight.w600,
                  ),
                ),
              ]),
            ]),
          ),
        ),
        AnimatedSize(
          duration: const Duration(milliseconds: 220),
          curve: Curves.easeOutCubic,
          alignment: Alignment.topCenter,
          child: !expanded
              ? const SizedBox(width: double.infinity)
              : Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  const Divider(height: 1),
                  for (final event in project.list('events')) ...[
                    Padding(
                      padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.lg, 0),
                      child: SectionHeader('${event.str('name')} · ${Fmt.day(event.str('dateKey'))}'),
                    ),
                    for (final slot in event.list('crew'))
                      _SlotTile(project: project, event: event, slot: slot, onSaved: onSaved),
                  ],
                  if (canOpen)
                    Padding(
                      padding: const EdgeInsets.fromLTRB(Space.sm, 0, Space.sm, Space.sm),
                      child: Align(
                        alignment: Alignment.centerLeft,
                        child: TextButton.icon(
                          onPressed: () => context.push('/projects/${project.str('id')}'),
                          icon: const Icon(Icons.folder_open_rounded, size: 18),
                          label: const Text('Open project'),
                        ),
                      ),
                    )
                  else
                    const SizedBox(height: Space.sm),
                ]),
        ),
      ]),
    );
  }
}

class _SlotTile extends StatelessWidget {
  const _SlotTile({required this.project, required this.event, required this.slot, required this.onSaved});

  final Json project;
  final Json event;
  final Json slot;
  final VoidCallback onSaved;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = slot.str('status', 'pending');
    final primary = slot.strOrNull('primaryLocation');
    final backup = slot.strOrNull('backupLocation');

    Future<void> edit() async {
      final saved = await showAppSheet<bool>(
        context,
        builder: (_) => _RecordForm(project: project, event: event, slot: slot),
      );
      if (saved == true) {
        onSaved();
        if (context.mounted) toast(context, 'Data record saved');
      }
    }

    return InkWell(
      onTap: edit,
      child: Padding(
        padding: const EdgeInsets.fromLTRB(Space.lg, Space.sm, Space.sm, Space.sm),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Avatar(name: slot.str('memberName'), size: 34),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(
                  child: Text(
                    slot.str('memberName'),
                    style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                StatusPill(L.of(L.dataStatusLabels, status), tone: dataTone(status)),
              ]),
              Text(L.of(L.memberRoleLabels, slot.str('role')), style: theme.textTheme.bodySmall),
              const SizedBox(height: Space.xs),
              if (primary == null && backup == null)
                Text('No location logged', style: theme.textTheme.bodySmall?.copyWith(color: AppColors.faint))
              else ...[
                Text('Primary: ${primary ?? '—'}', style: theme.textTheme.bodySmall),
                Text('Backup: ${backup ?? '—'}', style: theme.textTheme.bodySmall),
              ],
              if (slot.strOrNull('notes') != null)
                Text(slot.str('notes'), style: theme.textTheme.bodySmall?.copyWith(fontStyle: FontStyle.italic)),
            ]),
          ),
          IconButton(
            tooltip: 'Update data record',
            icon: const Icon(Icons.edit_rounded, size: 20),
            onPressed: edit,
          ),
        ]),
      ),
    );
  }
}

/// PUT /api/studio/data: status and where the cards were copied.
class _RecordForm extends ConsumerStatefulWidget {
  const _RecordForm({required this.project, required this.event, required this.slot});

  final Json project;
  final Json event;
  final Json slot;

  @override
  ConsumerState<_RecordForm> createState() => _RecordFormState();
}

class _RecordFormState extends ConsumerState<_RecordForm> {
  late String _status = widget.slot.str('status') == 'backed_up' ? 'backed_up' : 'copied';
  late final _primary = TextEditingController(text: widget.slot.str('primaryLocation'));
  late final _backup = TextEditingController(text: widget.slot.str('backupLocation'));
  late final _notes = TextEditingController(text: widget.slot.str('notes'));

  @override
  void dispose() {
    for (final c in [_primary, _backup, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  String? Function(String?) _max(int max) => (v) => (v ?? '').trim().length > max ? 'Keep it under $max characters' : null;

  @override
  Widget build(BuildContext context) => FormSheet(
        title: '${widget.slot.str('memberName')} · ${widget.event.str('name')}',
        subtitle: "Where this person's cards were copied, and whether there's a second copy.",
        onSubmit: () => ref.read(apiProvider).put('/studio/data', {
          'projectId': widget.project.str('id'),
          'eventId': widget.event.str('id'),
          'memberId': widget.slot.str('memberId'),
          'status': _status,
          'primaryLocation': textOrNull(_primary),
          'backupLocation': textOrNull(_backup),
          'notes': textOrNull(_notes),
        }),
        children: [
          LabelDropdown(
            label: 'Status',
            labels: L.dataStatusLabels,
            value: _status,
            onChanged: (v) => setState(() => _status = v ?? _status),
          ),
          const FieldGap(),
          AppTextField(
            controller: _primary,
            label: 'Primary copy',
            hint: 'SSD-04 / 2026 / Sharma wedding',
            capitalization: TextCapitalization.none,
            validator: _max(200),
          ),
          const SizedBox(height: Space.xs),
          Text('Drive name, NAS folder or cloud path', style: Theme.of(context).textTheme.bodySmall),
          const FieldGap(),
          AppTextField(
            controller: _backup,
            label: 'Backup copy',
            hint: 'Google Drive / NAS-02',
            capitalization: TextCapitalization.none,
            validator: _max(200),
          ),
          const FieldGap(),
          AppTextField(
            controller: _notes,
            label: 'Notes',
            hint: '2 cards, 412 GB, card B formatted',
            validator: _max(500),
          ),
        ],
      );
}
