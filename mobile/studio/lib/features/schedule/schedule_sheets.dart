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
import 'schedule_screen.dart';

/// Read-only event card for people who can't open projects (crew, editors):
/// where, when, who to call, who else is on it.
Future<void> showEventDetails(BuildContext context, {required Json event, required List<Json> members}) {
  return showAppSheet<void>(context, builder: (sheetContext) {
    final theme = Theme.of(sheetContext);
    final e = event;
    final roles = {for (final m in members) m.str('id'): m};
    final venue = e.strOrNull('venue');
    final maps = e.strOrNull('mapsUrl') ??
        (venue == null ? null : 'https://www.google.com/maps/search/?api=1&query=${Uri.encodeComponent(venue)}');
    final contact = e.strOrNull('contactNumber');
    final services = e.strings('services');
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text(e.str('name'), style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text(
            [e.str('projectName'), if (e.strOrNull('clientName') != null) e.str('clientName')].join(' · '),
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: Space.lg),
          InfoRow(icon: Icons.event_rounded, text: Fmt.day(e.str('dateKey'), style: DayStyle.long)),
          InfoRow(icon: Icons.schedule_rounded, text: timeRange(e)),
          if (venue != null) InfoRow(icon: Icons.place_rounded, text: venue),
          if (contact != null) InfoRow(icon: Icons.call_rounded, text: 'On-ground contact: ${Fmt.phone(contact)}'),
          if (e.numOrNull('guestCount') != null) InfoRow(icon: Icons.groups_rounded, text: Fmt.plural(e.integer('guestCount'), 'guest')),
          if (maps != null || contact != null) ...[
            const SizedBox(height: Space.md),
            Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
              if (maps != null)
                FilledButton.tonalIcon(
                  onPressed: () => Contact.url(sheetContext, maps),
                  icon: const Icon(Icons.map_rounded, size: 18),
                  label: const Text('Open in Maps'),
                ),
              if (contact != null) ...[
                OutlinedButton.icon(
                  onPressed: () => Contact.call(sheetContext, contact),
                  icon: const Icon(Icons.call_rounded, size: 18),
                  label: const Text('Call'),
                ),
                OutlinedButton.icon(
                  onPressed: () => Contact.whatsapp(sheetContext, contact),
                  icon: const Icon(Icons.chat_rounded, size: 18, color: AppColors.whatsapp),
                  label: const Text('WhatsApp'),
                ),
              ],
            ]),
          ],
          const SizedBox(height: Space.xl),
          SectionHeader('Crew', trailing: '${e.list('crew').length}/${e.integer('crewNeeded')}'),
          if (e.list('crew').isEmpty)
            Text('Nobody assigned yet.', style: theme.textTheme.bodyMedium)
          else
            for (final c in e.list('crew'))
              Padding(
                padding: const EdgeInsets.symmetric(vertical: Space.xs),
                child: Row(children: [
                  Avatar(name: roles[c.str('memberId')]?.str('name') ?? 'Team member', size: 32),
                  const SizedBox(width: Space.md),
                  Expanded(child: Text(roles[c.str('memberId')]?.str('name') ?? 'Team member')),
                  Text(L.of(L.memberRoleLabels, c.str('role')), style: theme.textTheme.bodySmall),
                ]),
              ),
          if (e.integer('openSlots') > 0) ...[
            const SizedBox(height: Space.sm),
            Align(
              alignment: Alignment.centerLeft,
              child: StatusPill('${e.integer('openSlots')} open', tone: Tone.danger, icon: Icons.person_add_alt_rounded),
            ),
          ],
          if (services.isNotEmpty) ...[
            const SizedBox(height: Space.lg),
            const SectionHeader('Services'),
            Text(services.map((s) => L.of(L.eventServiceLabels, s)).join(' · '), style: theme.textTheme.bodyMedium),
          ],
          if (e.strOrNull('notes') != null) ...[
            const SizedBox(height: Space.lg),
            const SectionHeader('Notes for the crew'),
            Text(e.str('notes'), style: theme.textTheme.bodyMedium),
          ],
        ],
      ),
    );
  });
}

/// Days off and "show booked dates on my profile" (settings.manage).
Future<void> showAvailabilitySheet(BuildContext context, {required ScheduleRange range}) =>
    showAppSheet<void>(context, builder: (_) => _AvailabilitySheet(range: range));

class _AvailabilitySheet extends ConsumerStatefulWidget {
  const _AvailabilitySheet({required this.range});

  final ScheduleRange range;

  @override
  ConsumerState<_AvailabilitySheet> createState() => _AvailabilitySheetState();
}

class _AvailabilitySheetState extends ConsumerState<_AvailabilitySheet> {
  String? _date;
  final _note = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  Future<void> _run(Future<void> Function() action, {String? success}) async {
    setState(() => _busy = true);
    final ok = await runAction(context, action, success: success);
    if (ok) {
      ref.invalidate(scheduleProvider(widget.range));
      // Wait for the fresh availability so the sheet shows it.
      try {
        await ref.read(scheduleProvider(widget.range).future);
      } catch (_) {}
    }
    if (mounted) setState(() => _busy = false);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final availability = ref.watch(scheduleProvider(widget.range)).value?.obj('availability') ?? const <String, dynamic>{};
    final public = availability.flag('public');
    final blocks = availability.list('blocks');
    final shootDays = availability.list('shootDays').length;
    final api = ref.read(apiProvider);
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Availability', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text(
            'Clients can check your dates on your Photographers4U profile and in search. '
            'They see only "booked" or "available", never project details.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: Space.lg),
          SectionCard(
            padding: const EdgeInsets.symmetric(horizontal: Space.md),
            child: SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Show booked dates on my profile'),
              subtitle: Text('${Fmt.plural(shootDays, 'upcoming shoot day')} from your projects count as booked.'),
              value: public,
              onChanged: _busy
                  ? null
                  : (v) => _run(
                        () => api.put('/studio/availability', {'public': v}),
                        success: public ? 'Dates hidden from your profile' : 'Clients can now check your dates',
                      ),
            ),
          ),
          const SizedBox(height: Space.xl),
          const SectionHeader('Mark a day off'),
          DayField(label: 'Date', value: _date, firstDate: DateTime.now(), onChanged: (v) => setState(() => _date = v)),
          const FieldGap(),
          AppTextField(controller: _note, label: 'Note, only you see it', hint: 'Family function'),
          const SizedBox(height: Space.md),
          FilledButton(
            onPressed: _busy || _date == null
                ? null
                : () async {
                    final date = _date!;
                    final note = _note.text.trim();
                    await _run(
                      () => api.post('/studio/availability/blocks', {
                        'date': date,
                        'note': note.isEmpty ? null : (note.length > 80 ? note.substring(0, 80) : note),
                      }),
                      success: '${Fmt.day(date)} marked as off',
                    );
                    if (mounted) {
                      setState(() => _date = null);
                      _note.clear();
                    }
                  },
            child: const Text('Add day off'),
          ),
          const SizedBox(height: Space.xl),
          SectionHeader('Days off', trailing: blocks.isEmpty ? null : '${blocks.length}'),
          if (blocks.isEmpty)
            Text('No days off marked.', style: theme.textTheme.bodySmall)
          else
            SectionCard(
              padding: EdgeInsets.zero,
              child: Column(children: [
                for (var i = 0; i < blocks.length; i++) ...[
                  if (i > 0) const Divider(height: 1, indent: Space.lg),
                  ListTile(
                    leading: const Icon(Icons.event_busy_rounded),
                    title: Text(Fmt.day(blocks[i].str('date'), style: DayStyle.long)),
                    subtitle: blocks[i].strOrNull('note') == null ? null : Text(blocks[i].str('note')),
                    trailing: IconButton(
                      tooltip: 'Remove day off',
                      icon: const Icon(Icons.delete_outline_rounded),
                      onPressed: _busy
                          ? null
                          : () => _run(
                                () => api.delete('/studio/availability/blocks/${blocks[i].str('date')}'),
                                success: 'Day off removed',
                              ),
                    ),
                  ),
                ],
              ]),
            ),
        ],
      ),
    );
  }
}

/// Private iCal link so shoots show up in Google / Apple Calendar.
Future<void> showCalendarFeedSheet(BuildContext context) =>
    showAppSheet<void>(context, builder: (_) => const _CalendarFeedSheet());

class _CalendarFeedSheet extends ConsumerStatefulWidget {
  const _CalendarFeedSheet();

  @override
  ConsumerState<_CalendarFeedSheet> createState() => _CalendarFeedSheetState();
}

class _CalendarFeedSheetState extends ConsumerState<_CalendarFeedSheet> {
  String? _url;
  String? _error;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    _load(reset: false);
  }

  Future<void> _load({required bool reset}) async {
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final api = ref.read(apiProvider);
      final result = reset ? await api.post('/studio/calendar-feed/reset') : await api.post('/studio/calendar-feed');
      final url = result.strOrNull('url');
      if (!mounted) return;
      if (url == null) {
        setState(() => _error = "Couldn't load the calendar link.");
      } else {
        setState(() => _url = url);
        if (reset) toast(context, 'New link created. The old one stopped working.');
      }
    } catch (error) {
      if (mounted) setState(() => _error = ApiException.from(error).message);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final url = _url;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Subscribe in your calendar', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text(
            'Every shoot, with venue and crew, in Google Calendar, Apple Calendar or Outlook. '
            'It updates on its own as you change the schedule.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: Space.lg),
          if (url == null && _error == null)
            const Padding(
              padding: EdgeInsets.symmetric(vertical: Space.xl),
              child: Center(child: CircularProgressIndicator()),
            )
          else if (url == null)
            Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text(_error!, style: const TextStyle(color: AppColors.danger)),
              const SizedBox(height: Space.md),
              FilledButton.tonal(onPressed: _loading ? null : () => _load(reset: false), child: const Text('Try again')),
            ])
          else ...[
            SectionCard(
              padding: const EdgeInsets.fromLTRB(Space.md, Space.sm, Space.xs, Space.sm),
              child: Row(children: [
                Expanded(child: SelectableText(url, maxLines: 2, style: theme.textTheme.bodySmall)),
                IconButton(
                  tooltip: 'Copy link',
                  icon: const Icon(Icons.copy_rounded),
                  onPressed: () => Contact.copy(context, url, 'Link copied'),
                ),
              ]),
            ),
            const SizedBox(height: Space.md),
            FilledButton.icon(
              onPressed: () => Contact.copy(context, url, 'Link copied'),
              icon: const Icon(Icons.copy_rounded, size: 18),
              label: const Text('Copy link'),
            ),
            const SizedBox(height: Space.sm),
            OutlinedButton.icon(
              onPressed: () => Contact.url(
                context,
                'https://calendar.google.com/calendar/r?cid=${Uri.encodeComponent(url.replaceFirst(RegExp(r'^https?://'), 'webcal://'))}',
              ),
              icon: const Icon(Icons.open_in_new_rounded, size: 18),
              label: const Text('Add to Google Calendar'),
            ),
            const SizedBox(height: Space.lg),
            Text('Google: Other calendars → From URL → paste the link.', style: theme.textTheme.bodySmall),
            const SizedBox(height: Space.xs),
            Text('iPhone/Mac: Calendar → New calendar subscription → paste the link.', style: theme.textTheme.bodySmall),
            const SizedBox(height: Space.lg),
            Container(
              padding: const EdgeInsets.fromLTRB(Space.md, Space.xs, Space.xs, Space.xs),
              decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: Radii.field),
              child: Row(children: [
                const Expanded(
                  child: Text('Anyone with this link can see your schedule.', style: TextStyle(color: AppColors.warning, fontSize: 12.5)),
                ),
                TextButton.icon(
                  onPressed: _loading
                      ? null
                      : () async {
                          final sure = await confirmSheet(
                            context,
                            title: 'Reset the calendar link?',
                            message: 'The old link stops working. Calendars using it need the new one.',
                            confirmLabel: 'Reset link',
                            destructive: true,
                          );
                          if (sure) await _load(reset: true);
                        },
                  icon: const Icon(Icons.restart_alt_rounded, size: 18),
                  label: const Text('Reset link'),
                ),
              ]),
            ),
          ],
        ],
      ),
    );
  }
}
