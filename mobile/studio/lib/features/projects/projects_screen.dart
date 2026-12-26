import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/me.dart';
import '../../core/auth/session.dart';
import '../../core/labels.dart';
import '../notifications/notifications.dart';
import 'project_sheet.dart';

typedef ProjectQuery = ({String? q, String? status, int limit});

final projectsProvider = FutureProvider.autoDispose.family<Json, ProjectQuery>((ref, query) {
  return ref.watch(apiProvider).get('/mobile/projects', query: {'q': query.q, 'status': query.status, 'limit': query.limit});
});

Tone projectTone(String status) => switch (status) {
      'active' => Tone.primary,
      'editing' => Tone.violet,
      'delivered' => Tone.success,
      'completed' => Tone.success,
      'archived' => Tone.neutral,
      'cancelled' => Tone.danger,
      _ => Tone.neutral,
    };

class ProjectsScreen extends ConsumerStatefulWidget {
  const ProjectsScreen({super.key});

  @override
  ConsumerState<ProjectsScreen> createState() => _ProjectsScreenState();
}

class _ProjectsScreenState extends ConsumerState<ProjectsScreen> {
  String? _q;
  String? _status;
  int _limit = 30;

  @override
  Widget build(BuildContext context) {
    final me = ref.watch(meProvider);
    final data = ref.watch(projectsProvider((q: _q, status: _status, limit: _limit)));
    final canManage = me.can(Perm.studioManage);
    return AppPage(
      title: 'Projects',
      actions: const [NotificationBell()],
      onRefresh: () async => ref.invalidate(projectsProvider),
      floatingActionButton: canManage
          ? FloatingActionButton.extended(
              onPressed: () async {
                final id = await showProjectSheet(context);
                ref.invalidate(projectsProvider);
                if (id != null && context.mounted) context.push('/projects/$id');
              },
              icon: const Icon(Icons.add_rounded),
              label: const Text('New project'),
            )
          : null,
      slivers: [
        PageSliver(top: Space.sm, child: SearchField(hint: 'Search project or client', onChanged: (v) => setState(() => _q = v.isEmpty ? null : v))),
        ...asyncSlivers(data, onRetry: () => ref.invalidate(projectsProvider), (json) {
          final counts = json.obj('counts');
          final projects = json.list('projects');
          final total = counts.values.whereType<num>().fold<num>(0, (a, b) => a + b).toInt();
          final today = Fmt.todayKey();
          return [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.only(top: Space.md),
                child: ChipsBar<String?>(
                  options: [
                    ChipOption(null, 'All', count: total),
                    for (final e in L.projectStatusLabels.entries)
                      if (counts.integer(e.key) > 0 || e.key == _status) ChipOption(e.key, e.value, count: counts.integer(e.key)),
                  ],
                  selected: _status,
                  onSelected: (v) => setState(() => _status = v),
                ),
              ),
            ),
            if (projects.isEmpty)
              const SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(icon: Icons.folder_open_rounded, title: 'No projects yet', message: 'Book an enquiry or start a project to plan events, crew and payments.'),
              )
            else
              PageList(
                top: Space.md,
                itemCount: projects.length,
                itemBuilder: (context, i) {
                  final p = projects[i];
                  final events = p.list('events');
                  final next = events.map((e) => e.dayKey('date')).whereType<String>().where((d) => d.compareTo(today) >= 0).toList()..sort();
                  final theme = Theme.of(context);
                  return SectionCard(
                    onTap: () => context.push('/projects/${p.str('id')}'),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      Row(children: [
                        Avatar(name: p.str('name'), size: 44),
                        const SizedBox(width: Space.md),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(p.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                            Text(
                              '${p.str('clientName')} · ${L.of(L.shootTypeLabels, p.str('type'))}',
                              style: theme.textTheme.bodySmall,
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                            ),
                          ]),
                        ),
                        const SizedBox(width: Space.sm),
                        StatusPill(L.of(L.projectStatusLabels, p.str('status')), tone: projectTone(p.str('status'))),
                      ]),
                      const Divider(height: Space.xl + 4),
                      Row(children: [
                        Icon(Icons.event_rounded, size: 15, color: theme.colorScheme.onSurfaceVariant),
                        const SizedBox(width: 4),
                        Text(
                          next.isEmpty ? (events.isEmpty ? 'No events yet' : 'All events done') : 'Next ${Fmt.day(next.first, style: DayStyle.weekdayShort)}',
                          style: theme.textTheme.bodySmall,
                        ),
                        const Spacer(),
                        if (canManage && p.numOrNull('totalValue') != null)
                          Text(Fmt.inr(p.numOrNull('totalValue'), compact: true), style: theme.textTheme.titleSmall),
                      ]),
                    ]),
                  );
                },
              ),
            LoadMoreSliver(visible: projects.length >= _limit, onPressed: () => setState(() => _limit += 30)),
          ];
        }),
      ],
    );
  }
}
