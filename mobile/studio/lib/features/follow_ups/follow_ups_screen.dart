import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/session.dart';
import '../../core/labels.dart';
import '../enquiries/enquiry_actions.dart';
import '../notifications/notifications.dart';
import '../schedule/month_calendar.dart';

typedef FollowUpRange = ({String from, String to});

/// GET /api/mobile/follow-ups: follow-ups due in [from, to), every overdue
/// one from before, open leads to schedule for, and the due count.
final followUpsProvider = FutureProvider.autoDispose.family<Json, FollowUpRange>(
  (ref, range) => ref.watch(apiProvider).get('/mobile/follow-ups', query: {'from': range.from, 'to': range.to}),
);

enum _View { calendar, stages, list }

const _states = ['overdue', 'today', 'upcoming', 'done', 'missed'];

Color stateColor(String state) => switch (state) {
      'overdue' => AppColors.danger,
      'today' => AppColors.warning,
      'upcoming' => AppColors.primary,
      'done' => AppColors.success,
      _ => AppColors.faint,
    };

Tone stateTone(String state) => switch (state) {
      'overdue' => Tone.danger,
      'today' => Tone.warning,
      'upcoming' => Tone.primary,
      'done' => Tone.success,
      _ => Tone.neutral,
    };

/// Follow-ups: calendar, stage board and month list, with the result /
/// call / WhatsApp actions on each one.
class FollowUpsScreen extends ConsumerStatefulWidget {
  const FollowUpsScreen({super.key});

  @override
  ConsumerState<FollowUpsScreen> createState() => _FollowUpsScreenState();
}

class _FollowUpsScreenState extends ConsumerState<FollowUpsScreen> {
  _View _view = _View.calendar;

  /// First day of the month shown.
  String _month = DayKeys.monthStart(Fmt.todayKey());
  String? _day;

  FollowUpRange get _range {
    final today = Fmt.todayKey();
    return switch (_view) {
      _View.stages => (from: Fmt.addDays(today, -30), to: Fmt.addDays(today, 31)),
      _View.list => (from: _month, to: DayKeys.shiftMonth(_month, 1)),
      _View.calendar => (from: DayKeys.sundayOf(_month), to: Fmt.addDays(DayKeys.sundayOf(_month), 42)),
    };
  }

  void _reload() {
    ref.invalidate(followUpsProvider);
    ref.read(sessionProvider.notifier).refresh();
  }

  void _setMonth(String month) => setState(() {
        _month = DayKeys.monthStart(month);
        _day = null;
      });

  @override
  Widget build(BuildContext context) {
    final today = Fmt.todayKey();
    final range = _range;
    final data = ref.watch(followUpsProvider(range));
    final due = data.value?.integer('due');
    final todayMonth = DayKeys.monthStart(today);
    return AppPage(
      title: 'Follow-ups',
      subtitle: due == null
          ? null
          : due > 0
              ? '${Fmt.plural(due, 'follow-up')} due today or overdue'
              : "You're on top of your follow-ups",
      actions: const [NotificationBell()],
      onRefresh: () async => _reload(),
      header: PinnedBar(
        child: ChipsBar<_View>(
          options: const [
            ChipOption(_View.calendar, 'Calendar'),
            ChipOption(_View.stages, 'Stages'),
            ChipOption(_View.list, 'List'),
          ],
          selected: _view,
          onSelected: (v) => setState(() => _view = v),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _scheduleNew(data.value?.list('clients') ?? const []),
        icon: const Icon(Icons.add_rounded),
        label: const Text('Schedule follow-up'),
      ),
      slivers: [
        if (_view != _View.stages)
          PageSliver(
            top: Space.sm,
            child: PeriodBar(
              label: Fmt.day(_month, style: DayStyle.month),
              onPrev: () => _setMonth(DayKeys.shiftMonth(_month, -1)),
              onNext: () => _setMonth(DayKeys.shiftMonth(_month, 1)),
              onToday: _month == todayMonth ? null : () => _setMonth(todayMonth),
            ),
          ),
        ...asyncSlivers(data, onRetry: () => ref.invalidate(followUpsProvider(range)), (json) {
          final items = json.list('items');
          final overdue = json.list('overdue');
          final serverToday = json.str('today', today);
          return switch (_view) {
            _View.calendar => _calendarSlivers(items, serverToday),
            _View.stages => _stageSlivers([...overdue, ...items]),
            _View.list => _listSlivers(items, overdue, serverToday),
          };
        }),
      ],
    );
  }

  Future<void> _scheduleNew(List<Json> clients) async {
    final enquiryId = await _pickClient(context, clients);
    if (enquiryId == null || !mounted) return;
    if (await showFollowUpSheet(context, ref, enquiryId: enquiryId)) {
      _reload();
      if (mounted) toast(context, 'Follow-up scheduled');
    }
  }

  Widget _row(Json item) => _FollowUpRow(item: item, onChanged: _reload);

  List<Widget> _calendarSlivers(List<Json> items, String today) {
    final monthKey = _month.substring(0, 7);
    final selected = _day ?? (today.startsWith(monthKey) ? today : _month);
    final byDay = <String, List<Json>>{};
    for (final item in items) {
      byDay.putIfAbsent(item.str('dateKey'), () => []).add(item);
    }
    final inMonth = items.where((i) => i.str('dateKey').startsWith(monthKey)).toList();
    final dayItems = byDay[selected] ?? const <Json>[];
    final theme = Theme.of(context);
    return [
      PageSliver(top: Space.md, child: _Stats(items: inMonth)),
      PageSliver(top: Space.md, child: const _Legend()),
      PageSliver(
        top: Space.md,
        child: MonthCalendar(
          month: _month,
          selected: selected,
          startOnMonday: false,
          markers: {
            for (final entry in byDay.entries) entry.key: [for (final i in entry.value) stateColor(i.str('state'))],
          },
          onDaySelected: (day) => setState(() {
            _day = day;
            if (!day.startsWith(monthKey)) _month = DayKeys.monthStart(day);
          }),
          onMonthChanged: (first) {
            if (first != _month) _setMonth(first);
          },
        ),
      ),
      PageSliver(
        top: Space.lg,
        child: SectionHeader(
          '${Fmt.day(selected, style: DayStyle.long)}${selected == today ? ' · Today' : ''}',
          trailing: Fmt.plural(dayItems.length, 'follow-up'),
        ),
      ),
      PageSliver(
        child: SectionCard(
          padding: const EdgeInsets.symmetric(horizontal: Space.lg),
          child: dayItems.isEmpty
              ? Padding(
                  padding: const EdgeInsets.symmetric(vertical: Space.xl),
                  child: Center(child: Text('Nothing planned for this day.', style: theme.textTheme.bodySmall)),
                )
              : _RowList(children: [for (final item in dayItems) _row(item)]),
        ),
      ),
    ];
  }

  List<Widget> _stageSlivers(List<Json> items) {
    if (items.isEmpty) {
      return [
        PageSliver(
          top: Space.md,
          child: const SectionCard(
            child: EmptyState(
              icon: Icons.event_available_rounded,
              title: 'No follow-ups yet',
              message: 'Send a quote or schedule a follow-up from any enquiry and it shows up here.',
            ),
          ),
        ),
      ];
    }
    const stages = [
      ('overdue', 'Overdue', 'Missed the date, still open'),
      ('today', 'Due today', 'Call or message today'),
      ('upcoming', 'Upcoming', 'Next 30 days'),
      ('done', 'Taken', 'Last 30 days'),
      ('missed', 'Not taken', 'Last 30 days'),
    ];
    final theme = Theme.of(context);
    return [
      PageSliver(top: Space.md, child: const _Legend()),
      PageList(
        top: Space.md,
        gap: Space.lg,
        itemCount: stages.length,
        itemBuilder: (context, i) {
          final (state, title, hint) = stages[i];
          var cards = items.where((item) => item.str('state') == state).toList();
          // Most urgent first for open stages, most recent first for history.
          if (state == 'done' || state == 'missed') cards = cards.reversed.toList();
          return SectionCard(
            padding: EdgeInsets.zero,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Padding(
                padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.lg, Space.sm),
                child: Row(children: [
                  Container(width: 9, height: 9, decoration: BoxDecoration(color: stateColor(state), shape: BoxShape.circle)),
                  const SizedBox(width: Space.sm),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Text(title, style: theme.textTheme.titleSmall),
                      Text(hint, style: theme.textTheme.bodySmall),
                    ]),
                  ),
                  StatusPill('${cards.length}', tone: stateTone(state)),
                ]),
              ),
              const Divider(height: 1),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: Space.lg),
                child: cards.isEmpty
                    ? Padding(
                        padding: const EdgeInsets.symmetric(vertical: Space.lg),
                        child: Center(child: Text('Nothing here', style: theme.textTheme.bodySmall)),
                      )
                    : _RowList(children: [for (final item in cards) _row(item)]),
              ),
            ]),
          );
        },
      ),
    ];
  }

  List<Widget> _listSlivers(List<Json> items, List<Json> overdue, String today) {
    final theme = Theme.of(context);
    final days = <String, List<Json>>{};
    for (final item in items) {
      days.putIfAbsent(item.str('dateKey'), () => []).add(item);
    }
    final entries = days.entries.toList();
    return [
      PageSliver(top: Space.md, child: _Stats(items: items)),
      if (overdue.isNotEmpty)
        PageSliver(
          top: Space.lg,
          child: SectionCard(
            color: AppColors.dangerSoft,
            borderColor: AppColors.danger.withValues(alpha: 0.25),
            padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.lg, 0),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Row(children: [
                const Icon(Icons.warning_amber_rounded, size: 18, color: AppColors.danger),
                const SizedBox(width: Space.sm),
                Text(
                  '${overdue.length} overdue from earlier months',
                  style: theme.textTheme.titleSmall?.copyWith(color: AppColors.danger),
                ),
              ]),
              _RowList(children: [for (final item in overdue) _row(item)]),
            ]),
          ),
        ),
      if (entries.isEmpty)
        PageSliver(
          top: Space.lg,
          child: SectionCard(
            child: EmptyState(
              icon: Icons.event_available_rounded,
              title: 'No follow-ups in ${Fmt.day(_month, style: DayStyle.month)}',
              message: 'Send a quote or schedule a follow-up from any enquiry and it shows up here.',
            ),
          ),
        )
      else
        PageList(
          top: Space.lg,
          itemCount: entries.length,
          itemBuilder: (context, i) {
            final MapEntry(key: day, value: dayItems) = entries[i];
            final isToday = day == today;
            return SectionCard(
              padding: EdgeInsets.zero,
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Container(
                  color: isToday ? AppColors.warningSoft : null,
                  padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.lg, Space.md),
                  child: Row(children: [
                    Expanded(
                      child: Text.rich(TextSpan(children: [
                        TextSpan(text: Fmt.day(day, style: DayStyle.long), style: theme.textTheme.titleSmall),
                        if (isToday)
                          const TextSpan(
                            text: '  Today',
                            style: TextStyle(color: AppColors.warning, fontWeight: FontWeight.w600, fontSize: 12),
                          ),
                      ])),
                    ),
                    Text(Fmt.plural(dayItems.length, 'follow-up'), style: theme.textTheme.bodySmall),
                  ]),
                ),
                const Divider(height: 1),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: Space.lg),
                  child: _RowList(children: [for (final item in dayItems) _row(item)]),
                ),
              ]),
            );
          },
        ),
    ];
  }
}

/// Month summary: scheduled, taken, missed, still to do (countFollowUpStates).
class _Stats extends StatelessWidget {
  const _Stats({required this.items});

  final List<Json> items;

  @override
  Widget build(BuildContext context) {
    var done = 0, missed = 0, overdue = 0, pending = 0;
    for (final item in items) {
      switch (item.str('state')) {
        case 'done':
          done++;
        case 'missed':
          missed++;
        case 'overdue':
          overdue++;
        default:
          pending++;
      }
    }
    final missedTotal = missed + overdue;
    final rate = done + missedTotal == 0 ? null : (done / (done + missedTotal) * 100).round();
    return TileGrid(children: [
      StatTile(label: 'Scheduled this month', value: '${items.length}', icon: Icons.event_note_rounded),
      StatTile(
        label: 'Taken',
        value: '$done',
        icon: Icons.check_circle_rounded,
        tone: Tone.success,
        caption: rate == null ? null : '$rate% follow-through',
      ),
      StatTile(
        label: 'Missed',
        value: '$missedTotal',
        icon: Icons.phone_missed_rounded,
        tone: Tone.danger,
        caption: missedTotal == 0 ? null : '$missed not taken · $overdue overdue',
      ),
      StatTile(label: 'Still to do', value: '$pending', icon: Icons.pending_actions_rounded, tone: Tone.primary),
    ]);
  }
}

class _Legend extends StatelessWidget {
  const _Legend();

  @override
  Widget build(BuildContext context) => Wrap(spacing: Space.lg, runSpacing: 4, children: [
        for (final state in _states) DotLabel(color: stateColor(state), label: L.of(L.followUpStateLabels, state)),
      ]);
}

/// Rows separated by hairlines, inside a card.
class _RowList extends StatelessWidget {
  const _RowList({required this.children});

  final List<Widget> children;

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        for (var i = 0; i < children.length; i++) ...[
          if (i > 0) const Divider(height: 1),
          children[i],
        ],
      ]);
}

/// One follow-up: who, how, when, what happened; result / call / WhatsApp.
class _FollowUpRow extends ConsumerWidget {
  const _FollowUpRow({required this.item, required this.onChanged});

  final Json item;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final followUp = item.obj('followUp');
    final enquiry = item.obj('enquiry');
    final state = item.str('state');
    final phone = PhoneNumber.normalize(enquiry.str('contact'));
    final open = followUp.str('status') == 'scheduled';
    final detail = [
      if (enquiry.strOrNull('shootType') != null) L.of(L.shootTypeLabels, enquiry.str('shootType')),
      if (enquiry.dayKey('eventDate') != null) 'event ${Fmt.day(enquiry.dayKey('eventDate'), style: DayStyle.short)}',
      L.of(L.enquiryStatusLabels, enquiry.str('status')),
      if (state == 'overdue') 'was due ${Fmt.day(item.str('dateKey'), style: DayStyle.short)}',
    ].join(' · ');

    Future<void> record() async {
      if (await showFollowUpResultSheet(context, ref, enquiryId: enquiry.str('id'), followUp: followUp)) {
        onChanged();
        if (context.mounted) toast(context, 'Follow-up updated');
      }
    }

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: Space.md),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(
            child: Text(enquiry.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
          StatusPill(L.of(L.followUpStateLabels, state), tone: stateTone(state)),
          SizedBox(
            width: 32,
            height: 32,
            child: IconButton(
              padding: EdgeInsets.zero,
              iconSize: 20,
              tooltip: 'More',
              icon: const Icon(Icons.more_vert_rounded),
              onPressed: () => showActionsSheet(context, title: enquiry.str('name'), actions: [
                if (open) SheetAction(Icons.fact_check_rounded, 'Record result', record),
                if (open && phone != null) ...[
                  SheetAction(Icons.call_rounded, 'Call', () => Contact.call(context, phone)),
                  SheetAction(Icons.chat_rounded, 'WhatsApp', () => Contact.whatsapp(context, phone)),
                ],
                SheetAction(Icons.delete_outline_rounded, 'Delete follow-up', destructive: true, () async {
                  final sure = await confirmSheet(
                    context,
                    title: 'Delete this follow-up?',
                    message: "It's removed from ${enquiry.str('name')}'s history.",
                    confirmLabel: 'Delete',
                    destructive: true,
                  );
                  if (sure &&
                      context.mounted &&
                      await runAction(
                        context,
                        () => ref.read(apiProvider).delete('/studio/enquiries/${enquiry.str('id')}/follow-ups/${followUp.str('id')}'),
                        success: 'Follow-up deleted',
                      )) {
                    onChanged();
                  }
                }),
              ]),
            ),
          ),
        ]),
        const SizedBox(height: 2),
        Text(
          [
            '${L.of(L.followUpModeLabels, followUp.str('mode'))}${followUp.strOrNull('time') == null ? '' : ' · ${shortTime(followUp.str('time')) ?? followUp.str('time')}'}',
            if (state != 'overdue') Fmt.day(item.str('dateKey'), style: DayStyle.weekdayShort),
            'follow-up #${item.integer('attempt')}',
          ].join(' · '),
          style: theme.textTheme.bodySmall,
        ),
        Text(detail, style: theme.textTheme.bodySmall?.copyWith(color: state == 'overdue' ? AppColors.danger : null)),
        if (followUp.strOrNull('note') != null) ...[
          const SizedBox(height: Space.xs),
          Text(followUp.str('note'), style: theme.textTheme.bodyMedium),
        ],
        if (followUp.strOrNull('outcome') != null) ...[
          const SizedBox(height: Space.xs),
          Text('→ ${followUp.str('outcome')}', style: theme.textTheme.bodyMedium),
        ],
        if (open) ...[
          const SizedBox(height: Space.sm),
          Row(children: [
            FilledButton.tonalIcon(
              onPressed: record,
              style: FilledButton.styleFrom(visualDensity: VisualDensity.compact),
              icon: const Icon(Icons.fact_check_rounded, size: 18),
              label: const Text('Record result'),
            ),
            const Spacer(),
            if (phone != null) ...[
              IconButton.filledTonal(
                tooltip: 'Call ${enquiry.str('name')}',
                onPressed: () => Contact.call(context, phone),
                icon: const Icon(Icons.call_rounded, size: 18),
              ),
              IconButton.filledTonal(
                tooltip: 'WhatsApp ${enquiry.str('name')}',
                style: IconButton.styleFrom(backgroundColor: AppColors.whatsapp.withValues(alpha: 0.12)),
                onPressed: () => Contact.whatsapp(context, phone),
                icon: const Icon(Icons.chat_rounded, size: 18, color: AppColors.whatsapp),
              ),
            ],
          ]),
        ],
      ]),
    );
  }
}

/// Pick an open lead (no project yet) to schedule a follow-up for.
Future<String?> _pickClient(BuildContext context, List<Json> clients) =>
    showAppSheet<String>(context, builder: (_) => _ClientPicker(clients: clients));

class _ClientPicker extends StatefulWidget {
  const _ClientPicker({required this.clients});

  final List<Json> clients;

  @override
  State<_ClientPicker> createState() => _ClientPickerState();
}

class _ClientPickerState extends State<_ClientPicker> {
  String _query = '';

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final q = _query.toLowerCase();
    final digits = q.replaceAll(RegExp(r'\D'), '');
    final matches = widget.clients
        .where((c) =>
            q.isEmpty ||
            c.str('name').toLowerCase().contains(q) ||
            (digits.isNotEmpty && c.str('contact').replaceAll(RegExp(r'\D'), '').contains(digits)) ||
            c.str('contact').toLowerCase().contains(q))
        .toList();
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Schedule a follow-up', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text('Pick the client. Leads that are already booked or lost are not listed.', style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.lg),
          SearchField(hint: 'Search name or phone…', onChanged: (v) => setState(() => _query = v)),
          const SizedBox(height: Space.md),
          if (widget.clients.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: Space.xl),
              child: Text('No open leads. Add an enquiry first.', textAlign: TextAlign.center, style: theme.textTheme.bodyMedium),
            )
          else if (matches.isEmpty)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: Space.xl),
              child: Text('No client matches "$_query".', textAlign: TextAlign.center, style: theme.textTheme.bodyMedium),
            )
          else
            for (final c in matches.take(40))
              ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Avatar(name: c.str('name'), size: 36),
                title: Text(c.str('name'), maxLines: 1, overflow: TextOverflow.ellipsis),
                subtitle: Text(
                  [Fmt.phone(PhoneNumber.normalize(c.str('contact')) ?? c.str('contact')), if (c.strOrNull('detail') != null) c.str('detail')].join(' · '),
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                ),
                trailing: const Icon(Icons.chevron_right_rounded),
                onTap: () => Navigator.of(context).pop(c.str('id')),
              ),
          if (matches.length > 40)
            Padding(
              padding: const EdgeInsets.only(top: Space.sm),
              child: Text('Showing 40 of ${matches.length}. Search to narrow down.', style: theme.textTheme.bodySmall),
            ),
        ],
      ),
    );
  }
}
