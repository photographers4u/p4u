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

import '../../core/auth/session.dart';
import '../../core/labels.dart';
import '../../core/nav/sections.dart';
import '../enquiries/enquiries_screen.dart';
import '../enquiries/enquiry_sheet.dart';
import '../projects/project_sheet.dart';
import 'hero_banner.dart';

final dashboardProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, range) => ref.watch(apiProvider).get('/mobile/dashboard', query: {'range': range}),
);

const _ranges = [
  ChipOption('this_month', 'This month'),
  ChipOption('last_month', 'Last month'),
  ChipOption('quarter', 'Quarter'),
  ChipOption('year', 'Year'),
];

class DashboardScreen extends ConsumerStatefulWidget {
  const DashboardScreen({super.key});

  @override
  ConsumerState<DashboardScreen> createState() => _DashboardScreenState();
}

class _DashboardScreenState extends ConsumerState<DashboardScreen> {
  String _range = 'this_month';
  String? _day;

  String get _greeting {
    final hour = DateTime.now().hour;
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }

  /// "3 things need you · 2 shoots this week", or a friendly line on quiet days.
  static String _todayLine(Json? data) {
    final waiting = data?.integer('actionCount') ?? 0;
    final shoots = data?.obj('week').list('events').length ?? 0;
    final parts = [
      if (waiting > 0) '${Fmt.plural(waiting, 'thing')} ${waiting == 1 ? 'needs' : 'need'} you',
      if (shoots > 0) '${Fmt.plural(shoots, 'shoot')} this week',
    ];
    return parts.isEmpty ? 'Every great story starts with one frame.' : parts.join(' · ');
  }

  void _add(Json? data) => showActionsSheet(context, actions: [
        SheetAction(Icons.inbox_rounded, 'Add enquiry', () async {
          if (await showEnquirySheet(context, members: data?.list('members') ?? const [])) ref.invalidate(dashboardProvider);
        }),
        SheetAction(Icons.create_new_folder_rounded, 'New project', () async {
          final id = await showProjectSheet(context);
          if (id != null && mounted) context.push('/projects/$id');
        }),
      ]);

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(meProvider);
    final data = ref.watch(dashboardProvider(_range));
    return AppPage(
      title: _greeting,
      hero: HeroBanner(greeting: _greeting, me: me, today: _todayLine(data.value), onAdd: () => _add(data.value)),
      onRefresh: () async {
        ref.invalidate(dashboardProvider);
        await ref.read(sessionProvider.notifier).refresh();
      },
      slivers: [
        const PageSliver(top: Space.xl, child: SectionHeader('How your studio is doing')),
        SliverToBoxAdapter(
          child: OneLine(
            child: ChipsBar<String>(options: _ranges, selected: _range, onSelected: (v) => setState(() => _range = v)),
          ),
        ),
        ...asyncSlivers(data, onRetry: () => ref.invalidate(dashboardProvider), (json) {
          final totals = json.obj('totals');
          final money = json.obj('money');
          final pipeline = json.obj('pipeline');
          final actions = json.list('actions');
          final week = json.obj('week');
          final weekEvents = week.list('events');
          final weekStart = week.str('start', Fmt.todayKey());
          final today = json.str('today', Fmt.todayKey());
          final selectedDay = _day ?? today;
          final dayEvents = weekEvents.where((e) => e.str('dateKey') == selectedDay).toList();
          final next = json.list('nextShoots');
          final theme = Theme.of(context);
          return [
            PageSliver(
              top: Space.lg,
              child: TileGrid(children: [
                StatTile(label: 'Enquiries', value: Fmt.count(totals.integer('enquiries')), icon: Icons.inbox_rounded, tone: Tone.primary, onTap: () => context.go('/enquiries')),
                StatTile(label: 'Booked value', value: Fmt.inr(totals.numOrNull('bookedValue'), compact: true), caption: Fmt.plural(totals.integer('bookings'), 'booking'), icon: Icons.verified_rounded, tone: Tone.success),
                StatTile(label: 'Received', value: Fmt.inr(money.numOrNull('received'), compact: true), caption: 'Spent ${Fmt.inr(money.numOrNull('spent'), compact: true)}', icon: Icons.payments_rounded, tone: Tone.violet, onTap: () => context.push('/finances')),
                StatTile(label: 'Shoots in 30 days', value: Fmt.count(totals.integer('upcomingShoots')), caption: Fmt.plural(totals.integer('activeProjects'), 'active project'), icon: Icons.photo_camera_rounded, tone: Tone.warning, onTap: () => context.go('/schedule')),
              ]),
            ),
            PageSliver(
              top: Space.lg,
              child: SectionCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                  Row(children: [
                    Expanded(child: Text('Pipeline', style: theme.textTheme.titleSmall)),
                    StatusPill('${json.integer('conversion')}% booked', tone: Tone.success),
                  ]),
                  const SizedBox(height: Space.md),
                  _PipelineBar(pipeline: pipeline),
                  const SizedBox(height: Space.md),
                  Wrap(spacing: 14, runSpacing: 6, children: [
                    for (final e in L.enquiryStatusLabels.entries)
                      Row(mainAxisSize: MainAxisSize.min, children: [
                        Container(width: 8, height: 8, decoration: BoxDecoration(color: enquiryTone(e.key).fg, shape: BoxShape.circle)),
                        const SizedBox(width: 6),
                        Text('${e.value} ${pipeline.integer(e.key)}', style: theme.textTheme.bodySmall),
                      ]),
                  ]),
                ]),
              ),
            ),
            if (actions.isNotEmpty) ...[
              PageSliver(top: Space.xl, child: SectionHeader('Needs your action', trailing: '${json.integer('actionCount')}')),
              PageSliver(
                child: SectionCard(
                  padding: EdgeInsets.zero,
                  child: Column(children: [
                    for (final (i, a) in actions.indexed) ...[
                      if (i > 0) const Divider(indent: 72),
                      ListTile(
                        leading: _actionIcon(a.str('kind')),
                        title: Text(a.str('title'), maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text(a.str('detail'), maxLines: 1, overflow: TextOverflow.ellipsis),
                        trailing: const Icon(Icons.chevron_right_rounded),
                        onTap: () {
                          final route = appRouteForLink(a.strOrNull('href'));
                          if (route != null) context.push(route);
                        },
                      ),
                    ],
                  ]),
                ),
              ),
            ],
            PageSliver(top: Space.xl, child: const SectionHeader('This week')),
            PageSliver(
              child: SectionCard(
                padding: const EdgeInsets.all(Space.md),
                child: Column(children: [
                  Row(children: [
                    for (var i = 0; i < 7; i++)
                      Expanded(
                        child: _DayCell(
                          dayKey: Fmt.addDays(weekStart, i),
                          isToday: Fmt.addDays(weekStart, i) == today,
                          selected: Fmt.addDays(weekStart, i) == selectedDay,
                          count: weekEvents.where((e) => e.str('dateKey') == Fmt.addDays(weekStart, i)).length,
                          onTap: () => setState(() => _day = Fmt.addDays(weekStart, i)),
                        ),
                      ),
                  ]),
                  const SizedBox(height: Space.sm),
                  if (dayEvents.isEmpty)
                    Padding(padding: const EdgeInsets.all(Space.md), child: Text('No shoots on ${Fmt.day(selectedDay, style: DayStyle.weekdayShort)}', style: theme.textTheme.bodySmall))
                  else
                    for (final e in dayEvents) _EventTile(event: e),
                ]),
              ),
            ),
            if (next.isNotEmpty) ...[
              PageSliver(top: Space.xl, child: const SectionHeader('Coming up')),
              PageSliver(
                child: SectionCard(
                  padding: const EdgeInsets.symmetric(vertical: Space.sm),
                  child: Column(children: [for (final e in next) _EventTile(event: e, showDate: true)]),
                ),
              ),
            ],
            if (json.flag('showInsights'))
              PageSliver(
                top: Space.xl,
                child: SectionCard(
                  onTap: () => context.push('/profile/insights'),
                  child: Row(children: [
                    const Icon(Icons.insights_rounded, color: AppColors.primary),
                    const SizedBox(width: Space.md),
                    Expanded(child: Text('Profile insights: views, contacts and ranking tips', style: theme.textTheme.bodyMedium)),
                    const Icon(Icons.chevron_right_rounded),
                  ]),
                ),
              ),
          ];
        }),
      ],
    );
  }

  Widget _actionIcon(String kind) {
    final (icon, tone) = switch (kind) {
      'request' => (Icons.forum_rounded, Tone.primary),
      'task' => (Icons.movie_filter_rounded, Tone.violet),
      'reply' => (Icons.reply_rounded, Tone.warning),
      'crew' => (Icons.person_add_alt_rounded, Tone.danger),
      'follow_up' => (Icons.event_available_rounded, Tone.warning),
      'contract' => (Icons.draw_rounded, Tone.success),
      _ => (Icons.flag_rounded, Tone.neutral),
    };
    return Container(
      width: 40,
      height: 40,
      decoration: BoxDecoration(color: tone.softOf(context), borderRadius: BorderRadius.circular(13)),
      child: Icon(icon, size: 20, color: tone.fg),
    );
  }
}

class _PipelineBar extends StatelessWidget {
  const _PipelineBar({required this.pipeline});

  final Json pipeline;

  @override
  Widget build(BuildContext context) {
    final total = L.enquiryStatusLabels.keys.fold<int>(0, (s, k) => s + pipeline.integer(k));
    if (total == 0) {
      return Container(height: 10, decoration: BoxDecoration(color: Theme.of(context).colorScheme.outline.withValues(alpha: 0.4), borderRadius: BorderRadius.circular(99)));
    }
    return ClipRRect(
      borderRadius: BorderRadius.circular(99),
      child: SizedBox(
        height: 10,
        child: Row(children: [
          for (final k in L.enquiryStatusLabels.keys)
            if (pipeline.integer(k) > 0) Expanded(flex: pipeline.integer(k), child: Container(color: enquiryTone(k).fg)),
        ]),
      ),
    );
  }
}

class _DayCell extends StatelessWidget {
  const _DayCell({required this.dayKey, required this.isToday, required this.selected, required this.count, required this.onTap});

  final String dayKey;
  final bool isToday;
  final bool selected;
  final int count;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return InkWell(
      borderRadius: BorderRadius.circular(12),
      onTap: onTap,
      child: AnimatedContainer(
        duration: const Duration(milliseconds: 180),
        margin: const EdgeInsets.symmetric(horizontal: 2),
        padding: const EdgeInsets.symmetric(vertical: 8),
        decoration: BoxDecoration(
          color: selected ? scheme.primary : Colors.transparent,
          borderRadius: BorderRadius.circular(12),
          border: isToday && !selected ? Border.all(color: scheme.primary) : null,
        ),
        child: Column(children: [
          Text(Fmt.day(dayKey, style: DayStyle.weekday).substring(0, 1),
              style: TextStyle(fontSize: 11, color: selected ? Colors.white70 : scheme.onSurfaceVariant)),
          const SizedBox(height: 2),
          Text(dayKey.substring(8), style: TextStyle(fontWeight: FontWeight.w600, color: selected ? Colors.white : scheme.onSurface)),
          const SizedBox(height: 4),
          Container(
            width: 5,
            height: 5,
            decoration: BoxDecoration(
              color: count == 0 ? Colors.transparent : (selected ? Colors.white : scheme.primary),
              shape: BoxShape.circle,
            ),
          ),
        ]),
      ),
    );
  }
}

class _EventTile extends StatelessWidget {
  const _EventTile({required this.event, this.showDate = false});

  final Json event;
  final bool showDate;

  @override
  Widget build(BuildContext context) {
    final open = event.integer('openSlots');
    return ListTile(
      dense: true,
      leading: showDate
          ? SizedBox(
              width: 44,
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Text(event.str('dateKey').length >= 10 ? event.str('dateKey').substring(8) : '', style: const TextStyle(fontWeight: FontWeight.w700, fontSize: 16)),
                Text(Fmt.day(event.strOrNull('dateKey'), style: DayStyle.short).split(' ').last, style: Theme.of(context).textTheme.bodySmall),
              ]),
            )
          : const Icon(Icons.photo_camera_rounded),
      title: Text('${event.str('projectName')} · ${event.str('name')}', maxLines: 1, overflow: TextOverflow.ellipsis),
      subtitle: Text(
        [if (event.strOrNull('startTime') != null) event.str('startTime'), if (event.strOrNull('venue') != null) event.str('venue')].join(' · '),
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
      ),
      trailing: open > 0 ? StatusPill('$open open', tone: Tone.warning) : null,
      onTap: () => context.push('/projects/${event.str('projectId')}?tab=schedule'),
    );
  }
}
