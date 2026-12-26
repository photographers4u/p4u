import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';

/// Events of a project with crew (Schedule tab).
class ProjectScheduleTab extends ConsumerWidget {
  const ProjectScheduleTab({super.key, required this.data, required this.onChanged});

  final Json data;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final project = data.obj('project');
    final events = [...project.list('events')]..sort((a, b) => a.str('date').compareTo(b.str('date')));
    final members = data.list('members');
    final busy = data.obj('busy');
    final names = {for (final m in members) m.str('id'): m.str('name')};
    final theme = Theme.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (events.isEmpty)
        const EmptyState(icon: Icons.event_rounded, title: 'No events yet', message: 'Add the shoot days: haldi, wedding, reception…'),
      for (final event in events) ...[
        SectionCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text(event.str('name'), style: theme.textTheme.titleSmall)),
              IconButton(
                visualDensity: VisualDensity.compact,
                icon: const Icon(Icons.more_horiz_rounded),
                onPressed: () => showActionsSheet(context, title: event.str('name'), actions: [
                  SheetAction(Icons.edit_rounded, 'Edit event', () async {
                    if (await showEventSheet(context, projectId: project.str('id'), event: event)) onChanged();
                  }),
                  SheetAction(Icons.groups_rounded, 'Assign crew', () async {
                    if (await showCrewPicker(context, projectId: project.str('id'), event: event, members: members, busy: busy.obj(event.str('id')))) onChanged();
                  }),
                  SheetAction(Icons.delete_outline_rounded, 'Delete event', destructive: true, () async {
                    final sure = await confirmSheet(context, title: 'Delete ${event.str('name')}?', confirmLabel: 'Delete', destructive: true);
                    if (sure && context.mounted &&
                        await runAction(context, () => ref.read(apiProvider).delete('/studio/projects/${project.str('id')}/events/${event.str('id')}'), success: 'Event deleted')) {
                      onChanged();
                    }
                  }),
                ]),
              ),
            ]),
            InfoRow(
              icon: Icons.event_rounded,
              text: [
                Fmt.day(event.dayKey('date'), style: DayStyle.weekdayShort),
                if (event.strOrNull('startTime') != null) '${event.str('startTime')}${event.strOrNull('endTime') == null ? '' : '–${event.str('endTime')}'}',
              ].join(' · '),
            ),
            if (event.strOrNull('venue') != null)
              InfoRow(
                icon: Icons.place_rounded,
                text: event.str('venue'),
                trailing: event.strOrNull('mapsUrl') == null
                    ? null
                    : IconButton(visualDensity: VisualDensity.compact, icon: const Icon(Icons.map_rounded, size: 18), onPressed: () => Contact.url(context, event.str('mapsUrl'))),
              ),
            if (event.strOrNull('contactNumber') != null)
              InfoRow(
                icon: Icons.call_rounded,
                text: event.str('contactNumber'),
                trailing: IconButton(visualDensity: VisualDensity.compact, icon: const Icon(Icons.call_rounded, size: 18), onPressed: () => Contact.call(context, event.str('contactNumber'))),
              ),
            const SizedBox(height: Space.sm),
            Wrap(spacing: 6, runSpacing: 6, children: [
              for (final crew in event.list('crew'))
                StatusPill('${names[crew.str('memberId')] ?? 'Crew'} · ${L.of(L.memberRoleLabels, crew.str('role'))}', tone: Tone.primary),
              if (event.integer('crewNeeded') > event.list('crew').length)
                StatusPill('${event.integer('crewNeeded') - event.list('crew').length} open', tone: Tone.warning, icon: Icons.person_add_alt_rounded),
            ]),
            if (event.strings('services').isNotEmpty) ...[
              const SizedBox(height: Space.sm),
              Text(event.strings('services').map((s) => L.of(L.eventServiceLabels, s)).join(' · '), style: theme.textTheme.bodySmall),
            ],
          ]),
        ),
        const SizedBox(height: Space.md),
      ],
      OutlinedButton.icon(
        onPressed: () async {
          if (await showEventSheet(context, projectId: project.str('id'))) onChanged();
        },
        icon: const Icon(Icons.add_rounded),
        label: const Text('Add event'),
      ),
    ]);
  }
}

Future<bool> showEventSheet(BuildContext context, {required String projectId, Json? event}) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _EventForm(projectId: projectId, event: event));
  return saved ?? false;
}

class _EventForm extends ConsumerStatefulWidget {
  const _EventForm({required this.projectId, this.event});

  final String projectId;
  final Json? event;

  @override
  ConsumerState<_EventForm> createState() => _EventFormState();
}

class _EventFormState extends ConsumerState<_EventForm> {
  late final Json e = widget.event ?? {};
  late final _name = TextEditingController(text: e.str('name'));
  late final _venue = TextEditingController(text: e.str('venue'));
  late final _maps = TextEditingController(text: e.str('mapsUrl'));
  late final _contact = TextEditingController(text: e.str('contactNumber'));
  late final _guests = TextEditingController(text: e.numOrNull('guestCount')?.toString() ?? '');
  late final _notes = TextEditingController(text: e.str('notes'));
  late String _date = e.dayKey('date') ?? Fmt.todayKey();
  late String? _start = e.strOrNull('startTime');
  late String? _end = e.strOrNull('endTime');
  late final Map<String, int> _sizes = {
    for (final entry in e.obj('crewSizes').entries)
      if (entry.value is num) entry.key: (entry.value as num).toInt(),
  };
  late final Set<String> _services = e.strings('services').toSet();

  @override
  void dispose() {
    for (final c in [_name, _venue, _maps, _contact, _guests, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: widget.event == null ? 'Add event' : 'Edit event',
        onSubmit: () {
          final body = {
            'name': _name.text.trim(),
            'date': _date,
            'startTime': _start,
            'endTime': _end,
            'venue': textOrNull(_venue),
            'guestCount': intOrNull(_guests),
            'contactNumber': textOrNull(_contact),
            'mapsUrl': textOrNull(_maps),
            'crewSizes': {for (final s in _sizes.entries) if (s.value > 0) s.key: s.value},
            'services': _services.toList(),
            'notes': textOrNull(_notes),
          };
          final api = ref.read(apiProvider);
          final id = widget.event?.strOrNull('id');
          return id == null
              ? api.post('/studio/projects/${widget.projectId}/events', body)
              : api.patch('/studio/projects/${widget.projectId}/events/$id', body);
        },
        children: [
          Wrap(spacing: 8, children: [
            for (final name in const ['Haldi', 'Mehendi', 'Sangeet', 'Wedding', 'Reception', 'Pre-wedding'])
              ActionChip(label: Text(name), onPressed: () => setState(() => _name.text = name)),
          ]),
          const FieldGap(),
          AppTextField(controller: _name, label: 'Event name', required: true),
          const FieldGap(),
          DayField(label: 'Date', value: _date, clearable: false, onChanged: (v) => setState(() => _date = v ?? _date)),
          const FieldGap(),
          Row(children: [
            Expanded(child: TimeField(label: 'Starts', value: _start, onChanged: (v) => setState(() => _start = v))),
            const SizedBox(width: 12),
            Expanded(child: TimeField(label: 'Ends', value: _end, onChanged: (v) => setState(() => _end = v))),
          ]),
          const FieldGap(),
          AppTextField(controller: _venue, label: 'Venue'),
          const FieldGap(),
          AppTextField(controller: _maps, label: 'Google Maps link', keyboard: TextInputType.url, capitalization: TextCapitalization.none),
          const FieldGap(),
          Row(children: [
            Expanded(child: AppTextField(controller: _contact, label: 'Contact on the day', keyboard: TextInputType.phone)),
            const SizedBox(width: 12),
            Expanded(child: AppTextField(controller: _guests, label: 'Guests', keyboard: TextInputType.number)),
          ]),
          const SizedBox(height: 18),
          const SectionHeader('Crew needed'),
          for (final slot in L.crewSlotLabels.entries)
            Row(children: [
              Expanded(child: Text(slot.value)),
              IconButton(icon: const Icon(Icons.remove_circle_outline_rounded), onPressed: (_sizes[slot.key] ?? 0) == 0 ? null : () => setState(() => _sizes[slot.key] = (_sizes[slot.key] ?? 0) - 1)),
              SizedBox(width: 24, child: Text('${_sizes[slot.key] ?? 0}', textAlign: TextAlign.center, style: const TextStyle(fontWeight: FontWeight.w600))),
              IconButton(icon: const Icon(Icons.add_circle_outline_rounded), onPressed: () => setState(() => _sizes[slot.key] = (_sizes[slot.key] ?? 0) + 1)),
            ]),
          const SizedBox(height: 12),
          const SectionHeader('Services'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final s in L.eventServiceLabels.entries)
              FilterChip(label: Text(s.value), selected: _services.contains(s.key), onSelected: (on) => setState(() => on ? _services.add(s.key) : _services.remove(s.key))),
          ]),
          const FieldGap(),
          AppTextField(controller: _notes, label: 'Notes for the crew', maxLines: 3),
        ],
      );
}

/// Pick who works an event; warns when someone's already booked that day.
Future<bool> showCrewPicker(
  BuildContext context, {
  required String projectId,
  required Json event,
  required List<Json> members,
  required Json busy,
}) async {
  final saved = await showAppSheet<bool>(
    context,
    builder: (_) => _CrewPicker(projectId: projectId, event: event, members: members, busy: busy),
  );
  return saved ?? false;
}

class _CrewPicker extends ConsumerStatefulWidget {
  const _CrewPicker({required this.projectId, required this.event, required this.members, required this.busy});

  final String projectId;
  final Json event;
  final List<Json> members;
  final Json busy;

  @override
  ConsumerState<_CrewPicker> createState() => _CrewPickerState();
}

class _CrewPickerState extends ConsumerState<_CrewPicker> {
  late final Set<String> _picked = widget.event.list('crew').map((c) => c.str('memberId')).toSet();

  @override
  Widget build(BuildContext context) {
    final active = widget.members.where((m) => m.strOrNull('inviteStatus') == null || m.str('inviteStatus') == 'accepted').toList();
    return FormSheet(
      title: 'Crew for ${widget.event.str('name')}',
      subtitle: '${Fmt.day(widget.event.dayKey('date'), style: DayStyle.weekdayShort)} · ${widget.event.integer('crewNeeded')} needed',
      submitLabel: 'Save crew (${_picked.length})',
      onSubmit: () => ref
          .read(apiProvider)
          .patch('/studio/projects/${widget.projectId}/events/${widget.event.str('id')}/crew', {'memberIds': _picked.toList()}),
      children: [
        if (active.isEmpty) const Text('Add people in Team first.'),
        for (final m in active)
          CheckboxListTile(
            contentPadding: EdgeInsets.zero,
            value: _picked.contains(m.str('id')),
            onChanged: (on) => setState(() => on == true ? _picked.add(m.str('id')) : _picked.remove(m.str('id'))),
            secondary: Avatar(name: m.str('name'), size: 36),
            title: Text(m.str('name')),
            subtitle: Text(
              widget.busy[m.str('id')] is List
                  ? 'Also on: ${(widget.busy[m.str('id')] as List).join(', ')}'
                  : L.of(L.memberRoleLabels, m.str('role')),
              style: widget.busy[m.str('id')] is List ? const TextStyle(color: AppColors.warning) : null,
            ),
          ),
      ],
    );
  }
}
