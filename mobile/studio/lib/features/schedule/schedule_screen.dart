import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/auth/me.dart';
import '../../core/auth/session.dart' show meProvider;
import '../../core/labels.dart';
import '../notifications/notifications.dart';
import 'month_calendar.dart';
import 'schedule_sheets.dart';

typedef ScheduleRange = ({String from, String to});

/// GET /api/mobile/schedule: events in [from, to), unassigned upcoming
/// events, members and the studio's availability.
final scheduleProvider = FutureProvider.autoDispose.family<Json, ScheduleRange>(
  (ref, range) => ref.watch(apiProvider).get('/mobile/schedule', query: {'from': range.from, 'to': range.to}),
);

enum _View { month, week, day, list, crew }

const _viewLabels = {
  _View.month: 'Month',
  _View.week: 'Week',
  _View.day: 'Day',
  _View.list: 'List',
  _View.crew: 'By crew',
};

/// Visible period [from, to) of a view, with its neighbours and label
/// (mirrors rangeFor on the web schedule page).
({String from, String to, String prev, String next, String label}) _periodFor(_View view, String anchor) {
  switch (view) {
    case _View.week:
      final from = DayKeys.mondayOf(anchor);
      return (
        from: from,
        to: Fmt.addDays(from, 7),
        prev: Fmt.addDays(from, -7),
        next: Fmt.addDays(from, 7),
        label: '${Fmt.day(from, style: DayStyle.short)} – ${Fmt.day(Fmt.addDays(from, 6))}',
      );
    case _View.day:
      return (
        from: anchor,
        to: Fmt.addDays(anchor, 1),
        prev: Fmt.addDays(anchor, -1),
        next: Fmt.addDays(anchor, 1),
        label: Fmt.day(anchor, style: DayStyle.weekdayShort),
      );
    case _View.month:
    case _View.list:
    case _View.crew:
      final from = DayKeys.monthStart(anchor);
      return (
        from: from,
        to: DayKeys.shiftMonth(from, 1),
        prev: DayKeys.shiftMonth(from, -1),
        next: DayKeys.shiftMonth(from, 1),
        label: Fmt.day(from, style: DayStyle.month),
      );
  }
}

bool needsCrew(Json event) => event.integer('openSlots') > 0 || event.list('crew').isEmpty;

String timeRange(Json event) {
  final start = shortTime(event.strOrNull('startTime'));
  final end = shortTime(event.strOrNull('endTime'));
  if (start != null && end != null) return '$start – $end';
  return start ?? end ?? 'Time TBC';
}

/// Crew scheduling: every event across every project and who's on it.
class ScheduleScreen extends ConsumerStatefulWidget {
  const ScheduleScreen({super.key});

  @override
  ConsumerState<ScheduleScreen> createState() => _ScheduleScreenState();
}

class _ScheduleScreenState extends ConsumerState<ScheduleScreen> {
  _View _view = _View.month;
  String _anchor = Fmt.todayKey();

  /// Day picked in the month grid.
  String _selected = Fmt.todayKey();

  ScheduleRange _fetchRange(_View view, ({String from, String to, String prev, String next, String label}) period) {
    if (view != _View.month) return (from: period.from, to: period.to);
    // Whole Monday-first weeks, like the web grid (at most 42 days).
    return (
      from: DayKeys.mondayOf(period.from),
      to: Fmt.addDays(DayKeys.mondayOf(Fmt.addDays(period.to, -1)), 7),
    );
  }

  void _goTo(String anchor) => setState(() {
        _anchor = anchor;
        final today = Fmt.todayKey();
        _selected = today.startsWith(anchor.substring(0, 7)) && _view == _View.month ? today : anchor;
      });

  void _openDay(String day) => setState(() {
        _view = _View.day;
        _anchor = day;
      });

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(meProvider);
    final canManage = me.can(Perm.studioManage);
    final today = Fmt.todayKey();
    final period = _periodFor(_view, _anchor);
    final range = _fetchRange(_view, period);
    final data = ref.watch(scheduleProvider(range));
    final inPeriod = today.compareTo(period.from) >= 0 && today.compareTo(period.to) < 0;

    void openEvent(Json event) {
      if (canManage) {
        context.push('/projects/${event.str('projectId')}?tab=schedule');
      } else {
        showEventDetails(context, event: event, members: data.value?.list('members') ?? const []);
      }
    }

    return AppPage(
      title: 'Crew schedule',
      subtitle: "Every event across every project, and who's working it.",
      onRefresh: () async => ref.invalidate(scheduleProvider),
      actions: [
        IconButton(
          tooltip: 'More',
          icon: const Icon(Icons.more_vert_rounded),
          onPressed: () => showActionsSheet(context, actions: [
            if (me.can(Perm.settingsManage))
              SheetAction(Icons.event_busy_rounded, 'Availability', () => showAvailabilitySheet(context, range: range)),
            if (canManage)
              SheetAction(Icons.edit_calendar_rounded, 'Add to calendar', () => showCalendarFeedSheet(context)),
            SheetAction(Icons.download_rounded, 'Export CSV', () {
              final json = data.value;
              if (json == null) {
                toast(context, 'Still loading the schedule', error: true);
                return;
              }
              _exportCsv(context, json, range);
            }),
          ]),
        ),
        const NotificationBell(),
      ],
      header: PinnedBar(
        child: ChipsBar<_View>(
          options: [for (final v in _View.values) ChipOption(v, _viewLabels[v]!)],
          selected: _view,
          onSelected: (v) => setState(() {
            _view = v;
            if (v == _View.month) _selected = _anchor;
          }),
        ),
      ),
      slivers: [
        PageSliver(
          top: Space.sm,
          child: PeriodBar(
            label: period.label,
            onPrev: () => _goTo(period.prev),
            onNext: () => _goTo(period.next),
            onToday: inPeriod ? null : () => _goTo(today),
          ),
        ),
        ...asyncSlivers(data, onRetry: () => ref.invalidate(scheduleProvider(range)), (json) {
          final events = json.list('events');
          final members = json.list('members');
          final names = {for (final m in members) m.str('id'): m.str('name')};
          final inRange = events
              .where((e) => e.str('dateKey').compareTo(period.from) >= 0 && e.str('dateKey').compareTo(period.to) < 0)
              .toList();
          final byDay = <String, List<Json>>{};
          for (final e in events) {
            byDay.putIfAbsent(e.str('dateKey'), () => []).add(e);
          }
          Widget card(Json e, {bool showDate = false}) => _EventCard(
                event: e,
                names: names,
                today: today,
                canManage: canManage,
                showDate: showDate,
                onTap: () => openEvent(e),
              );
          return [
            ...switch (_view) {
              _View.month => _monthSlivers(byDay, card, today),
              _View.week => _weekSlivers(period.from, byDay, today, openEvent),
              _View.day => _listSlivers(inRange, card, empty: 'No events on this day.'),
              _View.list => _listSlivers(inRange, (e) => card(e, showDate: true), empty: 'Events you add to projects show up here.'),
              _View.crew => _crewSlivers(members, inRange),
            },
            ..._unassignedSlivers(json.list('unassigned'), openEvent),
          ];
        }),
      ],
    );
  }

  List<Widget> _monthSlivers(Map<String, List<Json>> byDay, Widget Function(Json) card, String today) {
    final dayEvents = byDay[_selected] ?? const <Json>[];
    return [
      PageSliver(
        top: Space.md,
        child: MonthCalendar(
          month: _anchor,
          selected: _selected,
          markers: {
            for (final entry in byDay.entries)
              entry.key: [for (final e in entry.value) needsCrew(e) ? AppColors.danger : AppColors.success],
          },
          onDaySelected: (day) => setState(() {
            _selected = day;
            if (!day.startsWith(_anchor.substring(0, 7))) _anchor = DayKeys.monthStart(day);
          }),
          onMonthChanged: (first) {
            if (first != DayKeys.monthStart(_anchor)) _goTo(first);
          },
        ),
      ),
      PageSliver(
        top: Space.md,
        child: Wrap(spacing: Space.lg, runSpacing: 4, children: const [
          DotLabel(color: AppColors.success, label: 'Crew booked'),
          DotLabel(color: AppColors.danger, label: 'Needs crew'),
        ]),
      ),
      PageSliver(
        top: Space.lg,
        child: SectionHeader(
          Fmt.day(_selected, style: DayStyle.long),
          trailing: _selected == today ? 'Today' : Fmt.plural(dayEvents.length, 'event'),
        ),
      ),
      if (dayEvents.isEmpty)
        PageSliver(
          child: SectionCard(
            child: Row(children: [
              const Icon(Icons.event_available_rounded, color: AppColors.faint),
              const SizedBox(width: Space.md),
              Expanded(child: Text('Nothing scheduled.', style: Theme.of(context).textTheme.bodyMedium)),
              TextButton(onPressed: () => _openDay(_selected), child: const Text('Day view')),
            ]),
          ),
        )
      else
        PageList(top: 0, itemCount: dayEvents.length, itemBuilder: (_, i) => card(dayEvents[i])),
    ];
  }

  List<Widget> _weekSlivers(String from, Map<String, List<Json>> byDay, String today, void Function(Json) openEvent) {
    final days = DayKeys.range(from, Fmt.addDays(from, 7));
    final theme = Theme.of(context);
    return [
      PageList(
        top: Space.md,
        itemCount: days.length,
        itemBuilder: (context, i) {
          final day = days[i];
          final dayEvents = byDay[day] ?? const <Json>[];
          final isToday = day == today;
          return SectionCard(
            padding: EdgeInsets.zero,
            borderColor: isToday ? AppColors.primary.withValues(alpha: 0.4) : null,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              InkWell(
                onTap: () => _openDay(day),
                child: Padding(
                  padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.md, Space.md),
                  child: Row(children: [
                    Text(
                      Fmt.day(day, style: DayStyle.weekday).toUpperCase(),
                      style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant),
                    ),
                    const SizedBox(width: Space.sm),
                    Text(
                      Fmt.day(day, style: DayStyle.short),
                      style: theme.textTheme.titleSmall?.copyWith(color: isToday ? AppColors.primary : null),
                    ),
                    if (isToday) ...[const SizedBox(width: Space.sm), const StatusPill('Today', tone: Tone.primary)],
                    const Spacer(),
                    Text(dayEvents.isEmpty ? 'Free' : Fmt.plural(dayEvents.length, 'event'), style: theme.textTheme.bodySmall),
                    const Icon(Icons.chevron_right_rounded, size: 18, color: AppColors.faint),
                  ]),
                ),
              ),
              for (final e in dayEvents) ...[
                const Divider(height: 1),
                _CompactEventTile(event: e, today: today, onTap: () => openEvent(e)),
              ],
            ]),
          );
        },
      ),
    ];
  }

  List<Widget> _listSlivers(List<Json> events, Widget Function(Json) card, {required String empty}) {
    if (events.isEmpty) {
      return [
        PageSliver(
          top: Space.md,
          child: SectionCard(
            child: EmptyState(icon: Icons.calendar_month_rounded, title: 'Nothing scheduled', message: empty),
          ),
        ),
      ];
    }
    return [PageList(top: Space.md, itemCount: events.length, itemBuilder: (_, i) => card(events[i]))];
  }

  List<Widget> _crewSlivers(List<Json> members, List<Json> events) {
    if (members.isEmpty) {
      return [
        PageSliver(
          top: Space.md,
          child: const SectionCard(
            child: EmptyState(
              icon: Icons.groups_rounded,
              title: 'No team yet',
              message: "Add people on the Team page to see who's free.",
            ),
          ),
        ),
      ];
    }
    final theme = Theme.of(context);
    return [
      PageList(
        top: Space.md,
        itemCount: members.length,
        itemBuilder: (context, i) {
          final member = members[i];
          final booked = events.where((e) => e.list('crew').any((c) => c.str('memberId') == member.str('id'))).toList();
          return SectionCard(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Avatar(name: member.str('name'), size: 38),
                const SizedBox(width: Space.md),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(member.str('name'), style: theme.textTheme.titleSmall),
                    Text(L.of(L.memberRoleLabels, member.str('role')), style: theme.textTheme.bodySmall),
                  ]),
                ),
                StatusPill(Fmt.plural(booked.length, 'shoot'), tone: booked.isEmpty ? Tone.success : Tone.primary),
              ]),
              const SizedBox(height: Space.md),
              if (booked.isEmpty)
                Text('Free all month', style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.success, fontWeight: FontWeight.w500))
              else
                Wrap(spacing: 6, runSpacing: 6, children: [
                  for (final e in booked)
                    StatusPill('${Fmt.day(e.str('dateKey'), style: DayStyle.short)} · ${e.str('projectName')}', tone: Tone.primary),
                ]),
            ]),
          );
        },
      ),
    ];
  }

  List<Widget> _unassignedSlivers(List<Json> unassigned, void Function(Json) openEvent) {
    final theme = Theme.of(context);
    return [
      PageSliver(
        top: Space.xl,
        child: const SectionHeader('Unassigned events', trailing: 'Upcoming, missing crew'),
      ),
      PageSliver(
        child: SectionCard(
          padding: EdgeInsets.zero,
          child: unassigned.isEmpty
              ? Padding(
                  padding: const EdgeInsets.all(Space.lg),
                  child: Row(children: [
                    const Icon(Icons.verified_rounded, color: AppColors.success, size: 20),
                    const SizedBox(width: Space.md),
                    Expanded(child: Text('Every upcoming event is fully staffed.', style: theme.textTheme.bodyMedium)),
                  ]),
                )
              : Column(children: [
                  Padding(
                    padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.lg, Space.xs),
                    child: Row(children: [
                      StatusPill('${unassigned.length}', tone: Tone.danger),
                      const SizedBox(width: Space.sm),
                      Expanded(child: Text('${Fmt.plural(unassigned.length, 'event')} still missing crew', style: theme.textTheme.bodySmall)),
                    ]),
                  ),
                  for (var i = 0; i < unassigned.length; i++) ...[
                    if (i > 0) const Divider(height: 1, indent: Space.lg),
                    ListTile(
                      onTap: () => openEvent(unassigned[i]),
                      title: Text(unassigned[i].str('projectName'), maxLines: 1, overflow: TextOverflow.ellipsis),
                      subtitle: Text(
                        '${unassigned[i].str('name')} · ${Fmt.day(unassigned[i].str('dateKey'), style: DayStyle.weekdayShort)} · ${timeRange(unassigned[i])}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                      ),
                      trailing: unassigned[i].list('crew').isEmpty
                          ? const StatusPill('Pending', tone: Tone.danger)
                          : StatusPill('${unassigned[i].list('crew').length}/${unassigned[i].integer('crewNeeded')} assigned', tone: Tone.warning),
                    ),
                  ],
                ]),
        ),
      ),
    ];
  }
}

/// Event card with a red (needs crew) or green (staffed) edge.
class _EventCard extends StatelessWidget {
  const _EventCard({
    required this.event,
    required this.names,
    required this.today,
    required this.canManage,
    required this.onTap,
    this.showDate = false,
  });

  final Json event;
  final Map<String, String> names;
  final String today;
  final bool canManage;
  final bool showDate;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final e = event;
    final short = needsCrew(e);
    final past = e.str('dateKey').compareTo(today) < 0;
    return Opacity(
      opacity: past ? 0.7 : 1,
      child: SectionCard(
        padding: EdgeInsets.zero,
        onTap: onTap,
        child: IntrinsicHeight(
          child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Container(width: 4, color: short ? AppColors.danger : AppColors.success),
            Expanded(
              child: Padding(
                padding: const EdgeInsets.all(Space.md + 2),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Expanded(child: Text(e.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
                    Text(
                      '${e.list('crew').length}/${e.integer('crewNeeded') > e.list('crew').length ? e.integer('crewNeeded') : e.list('crew').length} crew',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: short ? AppColors.danger : AppColors.success,
                        fontWeight: FontWeight.w600,
                      ),
                    ),
                  ]),
                  Text(
                    [e.str('projectName'), if (e.strOrNull('clientName') != null) e.str('clientName')].join(' · '),
                    style: theme.textTheme.bodySmall,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                  const SizedBox(height: Space.xs),
                  InfoRow(
                    icon: Icons.schedule_rounded,
                    text: [if (showDate) Fmt.day(e.str('dateKey'), style: DayStyle.weekdayShort), timeRange(e)].join(' · '),
                  ),
                  if (e.strOrNull('venue') != null) InfoRow(icon: Icons.place_rounded, text: e.str('venue')),
                  const SizedBox(height: Space.sm),
                  CrewPills(event: e, names: names),
                  const SizedBox(height: Space.sm),
                  Align(
                    alignment: Alignment.centerRight,
                    child: OutlinedButton(
                      onPressed: onTap,
                      style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                      child: Text(!canManage ? 'Details' : (short ? 'Assign crew' : 'Open project')),
                    ),
                  ),
                ]),
              ),
            ),
          ]),
        ),
      ),
    );
  }
}

/// Crew names, open slots, or "No crew".
class CrewPills extends StatelessWidget {
  const CrewPills({super.key, required this.event, required this.names});

  final Json event;
  final Map<String, String> names;

  @override
  Widget build(BuildContext context) {
    final crew = event.list('crew');
    final open = event.integer('openSlots');
    return Wrap(spacing: 6, runSpacing: 6, children: [
      for (final c in crew) StatusPill(names[c.str('memberId')] ?? 'Team member'),
      if (open > 0) StatusPill('$open open', tone: Tone.danger, icon: Icons.person_add_alt_rounded),
      if (crew.isEmpty && open == 0) const StatusPill('No crew', tone: Tone.danger),
    ]);
  }
}

class _CompactEventTile extends StatelessWidget {
  const _CompactEventTile({required this.event, required this.today, required this.onTap});

  final Json event;
  final String today;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final short = needsCrew(event);
    final crew = event.list('crew').length;
    final needed = event.integer('crewNeeded') > crew ? event.integer('crewNeeded') : crew;
    return Opacity(
      opacity: event.str('dateKey').compareTo(today) < 0 ? 0.7 : 1,
      child: InkWell(
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(Space.lg, Space.sm + 2, Space.lg, Space.sm + 2),
          child: Row(children: [
            Container(
              width: 8,
              height: 8,
              decoration: BoxDecoration(color: short ? AppColors.danger : AppColors.success, shape: BoxShape.circle),
            ),
            const SizedBox(width: Space.md),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(event.str('name'), style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600), maxLines: 1, overflow: TextOverflow.ellipsis),
                Text('${timeRange(event)} · ${event.str('projectName')}', style: theme.textTheme.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              ]),
            ),
            Text(
              '$crew/$needed crew',
              style: theme.textTheme.bodySmall?.copyWith(color: short ? AppColors.danger : AppColors.success, fontWeight: FontWeight.w600),
            ),
          ]),
        ),
      ),
    );
  }
}

/// CSV of the loaded range (same columns as the web export), shared as a file.
Future<void> _exportCsv(BuildContext context, Json json, ScheduleRange range) async {
  final members = {for (final m in json.list('members')) m.str('id'): m};
  String cell(Object? value) {
    var text = value == null ? '' : value.toString();
    if (RegExp(r'^[=+\-@\t\r]').hasMatch(text)) text = "'$text";
    return '"${text.replaceAll('"', '""')}"';
  }

  final rows = <List<Object?>>[
    ['Date', 'Start', 'End', 'Project', 'Client', 'Event', 'Venue', 'Crew needed', 'Crew assigned', 'Crew', 'Status'],
    for (final e in json.list('events'))
      [
        e.str('dateKey'),
        e.strOrNull('startTime'),
        e.strOrNull('endTime'),
        e.str('projectName'),
        e.str('clientName'),
        e.str('name'),
        e.strOrNull('venue'),
        e.integer('crewNeeded'),
        e.list('crew').length,
        e.list('crew').map((c) {
          final m = members[c.str('memberId')];
          return m == null ? 'Removed member' : '${m.str('name')} (${L.of(L.memberRoleLabels, c.str('role'))})';
        }).join('; '),
        e.list('crew').isEmpty
            ? 'Unassigned'
            : e.integer('openSlots') > 0
                ? 'Partly staffed'
                : 'Staffed',
      ],
  ];
  final csv = '﻿${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n';
  final name = 'crew-schedule-${range.from}-to-${Fmt.addDays(range.to, -1)}.csv';
  try {
    await SharePlus.instance.share(ShareParams(
      files: [XFile.fromData(utf8.encode(csv), mimeType: 'text/csv', name: name)],
      fileNameOverrides: [name],
      subject: 'Crew schedule',
    ));
  } catch (_) {
    if (context.mounted) toast(context, "Couldn't export the schedule", error: true);
  }
}
