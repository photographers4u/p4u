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

import '../../core/labels.dart';
import 'task_sheet.dart';

typedef TaskQuery = ({
  String? q,
  String? status,
  String? type,
  String? assignedTo,
  String? projectId,
});

const TaskQuery _noFilters = (q: null, status: null, type: null, assignedTo: null, projectId: null);

/// GET /mobile/tasks (filters are applied by the server).
final tasksProvider = FutureProvider.autoDispose.family<Json, TaskQuery>((ref, query) {
  return ref.watch(apiProvider).get('/mobile/tasks', query: {
    'q': query.q,
    'status': query.status,
    'type': query.type,
    'assignedTo': query.assignedTo,
    'projectId': query.projectId,
  });
});

Tone taskStatusTone(String status) => switch (status) {
      'in_progress' => Tone.warning,
      'review' => Tone.primary,
      'done' => Tone.success,
      _ => Tone.neutral,
    };

Color? _priorityColor(String priority) => switch (priority) {
      'medium' => AppColors.warning,
      'high' => AppColors.danger,
      _ => null,
    };

enum _View { active, overdue, done, all }

const _viewLabels = {
  _View.active: 'Active',
  _View.overdue: 'Overdue',
  _View.done: 'Delivered',
  _View.all: 'All',
};

bool _isOverdue(Json task, String today) {
  final due = task.dayKey('dueDate');
  return task.str('status') != 'done' && due != null && due.compareTo(today) < 0;
}

/// Post production: every editing job across projects (the web's
/// /studio/post-production).
class ProductionScreen extends ConsumerStatefulWidget {
  const ProductionScreen({super.key});

  @override
  ConsumerState<ProductionScreen> createState() => _ProductionScreenState();
}

class _ProductionScreenState extends ConsumerState<ProductionScreen> {
  _View _view = _View.active;
  String? _q;
  String? _status;
  String? _type;
  String? _assignedTo;
  String? _projectId;

  TaskQuery get _query =>
      (q: _q, status: _status, type: _type, assignedTo: _assignedTo, projectId: _projectId);

  void _reload() => ref.invalidate(tasksProvider);

  Future<void> _addTask(Json json) async {
    if (await showTaskSheet(
      context,
      projects: json.list('projects'),
      members: json.list('members'),
    )) {
      _reload();
    }
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(tasksProvider(_query));
    // Status tiles count every task, whatever the filters (like the web).
    final everything = ref.watch(tasksProvider(_noFilters));
    return AppPage(
      title: 'Post production',
      subtitle: 'Every deliverable and editing job across your projects.',
      onRefresh: () async => _reload(),
      floatingActionButton: data.hasValue
          ? FloatingActionButton.extended(
              onPressed: () => _addTask(data.requireValue),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add task'),
            )
          : null,
      slivers: [
        PageSliver(top: Space.sm, child: _statusTiles(everything.value?.list('tasks'))),
        ...asyncSlivers(data, onRetry: _reload, (json) => _listSlivers(json, everything.value)),
      ],
    );
  }

  Widget _statusTiles(List<Json>? all) {
    int count(String status) => all?.where((t) => t.str('status') == status).length ?? 0;
    return TileGrid(
      columns: 2,
      children: [
        for (final status in L.taskStatusLabels.keys)
          StatTile(
            label: L.taskStatusLabels[status]!,
            value: all == null ? '–' : Fmt.count(count(status)),
            tone: taskStatusTone(status),
            selected: _status == status,
            onTap: () => setState(() {
              if (_status == status) {
                _status = null;
              } else {
                _status = status;
                _view = status == 'done' ? _View.done : _View.active;
              }
            }),
          ),
      ],
    );
  }

  List<Widget> _listSlivers(Json json, Json? everythingJson) {
    final theme = Theme.of(context);
    final today = Fmt.todayKey();
    final all = json.list('tasks');
    final projects = json.list('projects');
    final members = json.list('members');
    final canOpenProjects = json.flag('canOpenProjects');
    final projectName = {for (final p in projects) p.str('id'): p.str('name')};
    final memberName = {for (final m in members) m.str('id'): m.str('name')};
    final everythingCount = everythingJson?.list('tasks').length ?? all.length;

    final counts = {
      _View.active: all.where((t) => t.str('status') != 'done').length,
      _View.overdue: all.where((t) => _isOverdue(t, today)).length,
      _View.done: all.where((t) => t.str('status') == 'done').length,
      _View.all: all.length,
    };
    final tasks = all.where((t) => switch (_view) {
          _View.active => t.str('status') != 'done',
          _View.overdue => _isOverdue(t, today),
          _View.done => t.str('status') == 'done',
          _View.all => true,
        }).toList();
    if (_view != _View.done) {
      // Soonest due first; undated work after dated work.
      tasks.sort((a, b) {
        final ad = a.dayKey('dueDate') ?? '9999';
        final bd = b.dayKey('dueDate') ?? '9999';
        return ad.compareTo(bd);
      });
    }

    final filtered = _q != null || _status != null || _type != null || _assignedTo != null || _projectId != null;

    return [
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.only(top: Space.lg),
          child: ChipsBar<_View>(
            options: [
              for (final v in _View.values) ChipOption(v, _viewLabels[v]!, count: counts[v]),
            ],
            selected: _view,
            onSelected: (v) => setState(() => _view = v),
          ),
        ),
      ),
      PageSliver(
        top: Space.md,
        child: SearchField(
          hint: 'Search tasks…',
          initial: _q ?? '',
          onChanged: (v) => setState(() => _q = v.isEmpty ? null : v),
        ),
      ),
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(Space.page, Space.sm, Space.page, 0),
          child: Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
            _FilterChip(
              label: 'All projects',
              value: _projectId == null ? null : projectName[_projectId] ?? 'Project',
              onTap: () => _pick('Project', 'All projects', {for (final p in projects) p.str('id'): p.str('name')}, _projectId,
                  (v) => setState(() => _projectId = v)),
            ),
            _FilterChip(
              label: 'Anyone',
              value: _assignedTo == null ? null : (_assignedTo == 'unassigned' ? 'Unassigned' : memberName[_assignedTo] ?? 'Member'),
              onTap: () => _pick(
                'Assigned to',
                'Anyone',
                {'unassigned': 'Unassigned', for (final m in members) m.str('id'): m.str('name')},
                _assignedTo,
                (v) => setState(() => _assignedTo = v),
              ),
            ),
            _FilterChip(
              label: 'All deliverables',
              value: _type == null ? null : L.of(L.taskTypeLabels, _type),
              onTap: () => _pick('Deliverable', 'All deliverables', L.taskTypeLabels, _type, (v) => setState(() => _type = v)),
            ),
            _FilterChip(
              label: 'Any status',
              value: _status == null ? null : L.of(L.taskStatusLabels, _status),
              onTap: () => _pick('Status', 'Any status', L.taskStatusLabels, _status, (v) => setState(() => _status = v)),
            ),
            if (filtered)
              TextButton(
                onPressed: () => setState(() {
                  _status = _type = _assignedTo = _projectId = null;
                }),
                child: const Text('Clear'),
              ),
          ]),
        ),
      ),
      if (tasks.isEmpty)
        SliverFillRemaining(
          hasScrollBody: false,
          child: EmptyState(
            icon: Icons.movie_filter_rounded,
            title: everythingCount > 0 ? 'Nothing here' : 'No tasks yet',
            message: everythingCount > 0
                ? 'No tasks match this view.'
                : 'Track culling, edits, films and albums so nothing slips past its delivery date.',
            action: everythingCount > 0
                ? null
                : FilledButton.icon(
                    onPressed: () => _addTask(json),
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Add task'),
                  ),
          ),
        )
      else
        PageList(
          top: Space.md,
          itemCount: tasks.length,
          itemBuilder: (context, i) {
            final task = tasks[i];
            final overdue = _isOverdue(task, today);
            final projectId = task.strOrNull('projectId');
            final assigned = task.strOrNull('assignedTo');
            final priority = task.str('priority', 'none');
            return SectionCard(
              onTap: () => _taskActions(task, projects, members, canOpenProjects),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Expanded(
                      child: Text(task.str('title'), style: theme.textTheme.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                    ),
                    const SizedBox(width: Space.sm),
                    _StatusButton(task: task, onChanged: _reload),
                  ]),
                  const SizedBox(height: 2),
                  GestureDetector(
                    onTap: projectId != null && canOpenProjects ? () => context.push('/projects/$projectId') : null,
                    child: Text(
                      projectId == null ? 'General' : projectName[projectId] ?? '—',
                      style: theme.textTheme.bodySmall?.copyWith(
                        color: projectId != null && canOpenProjects ? theme.colorScheme.primary : null,
                      ),
                    ),
                  ),
                  const SizedBox(height: Space.sm),
                  Wrap(spacing: Space.md, runSpacing: 4, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    _Meta(icon: Icons.layers_outlined, text: L.of(L.taskTypeLabels, task.str('type'))),
                    _Meta(icon: Icons.person_outline_rounded, text: assigned == null ? 'Unassigned' : memberName[assigned] ?? '—'),
                    _Meta(
                      icon: Icons.event_rounded,
                      text: task.dayKey('dueDate') == null
                          ? 'No due date'
                          : '${Fmt.day(task.dayKey('dueDate'))}${overdue ? ' · Overdue' : ''}',
                      color: overdue ? AppColors.danger : null,
                    ),
                    if (priority != 'none')
                      _Meta(icon: Icons.flag_outlined, text: L.of(L.taskPriorityLabels, priority), color: _priorityColor(priority)),
                  ]),
                ],
              ),
            );
          },
        ),
    ];
  }

  Future<void> _pick(
    String title,
    String allLabel,
    Map<String, String> options,
    String? current,
    ValueChanged<String?> onPicked,
  ) {
    return showActionsSheet(context, title: title, actions: [
      SheetAction(current == null ? Icons.check_rounded : Icons.remove_rounded, allLabel, () => onPicked(null)),
      for (final e in options.entries)
        SheetAction(current == e.key ? Icons.check_rounded : Icons.circle_outlined, e.value, () => onPicked(e.key)),
    ]);
  }

  Future<void> _taskActions(Json task, List<Json> projects, List<Json> members, bool canOpenProjects) {
    final projectId = task.strOrNull('projectId');
    return showActionsSheet(context, title: task.str('title'), actions: [
      SheetAction(Icons.edit_outlined, 'Edit task', () async {
        if (await showTaskSheet(context, task: task, projects: projects, members: members)) _reload();
      }),
      if (projectId != null && canOpenProjects)
        SheetAction(Icons.folder_open_rounded, 'Open project', () => context.push('/projects/$projectId')),
      SheetAction(Icons.delete_outline_rounded, 'Delete task', () => _delete(task), destructive: true),
    ]);
  }

  Future<void> _delete(Json task) async {
    final sure = await confirmSheet(
      context,
      title: 'Delete this task?',
      message: task.str('title'),
      confirmLabel: 'Delete',
      destructive: true,
    );
    if (!sure || !mounted) return;
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).delete('/studio/tasks/${task.str('id')}'),
      success: 'Task deleted',
    );
    if (ok) _reload();
  }
}

/// The status pill; tap to change (the web's TaskStatusSelect).
class _StatusButton extends ConsumerStatefulWidget {
  const _StatusButton({required this.task, required this.onChanged});

  final Json task;
  final VoidCallback onChanged;

  @override
  ConsumerState<_StatusButton> createState() => _StatusButtonState();
}

class _StatusButtonState extends ConsumerState<_StatusButton> {
  bool _busy = false;

  Future<void> _change() async {
    final current = widget.task.str('status');
    String? picked;
    await showActionsSheet(context, title: 'Status', actions: [
      for (final e in L.taskStatusLabels.entries)
        SheetAction(current == e.key ? Icons.check_rounded : Icons.circle_outlined, e.value, () => picked = e.key),
    ]);
    if (picked == null || picked == current || !mounted) return;
    setState(() => _busy = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).patch('/studio/tasks/${widget.task.str('id')}/status', {'status': picked}),
    );
    if (mounted) setState(() => _busy = false);
    if (ok) widget.onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final status = widget.task.str('status');
    return InkWell(
      borderRadius: BorderRadius.circular(Radii.pill),
      onTap: _busy ? null : _change,
      child: Opacity(
        opacity: _busy ? 0.5 : 1,
        child: StatusPill(
          L.of(L.taskStatusLabels, status),
          tone: taskStatusTone(status),
          icon: Icons.expand_more_rounded,
        ),
      ),
    );
  }
}

class _Meta extends StatelessWidget {
  const _Meta({required this.icon, required this.text, this.color});

  final IconData icon;
  final String text;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final c = color ?? theme.colorScheme.onSurfaceVariant;
    return Row(mainAxisSize: MainAxisSize.min, children: [
      Icon(icon, size: 14, color: c),
      const SizedBox(width: 4),
      Text(text, style: theme.textTheme.bodySmall?.copyWith(color: c)),
    ]);
  }
}

class _FilterChip extends StatelessWidget {
  const _FilterChip({required this.label, required this.value, required this.onTap});

  final String label;
  final String? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.only(right: Space.sm),
        child: FilterChip(
          label: Text(value ?? label),
          selected: value != null,
          onSelected: (_) => onTap(),
          avatar: value == null ? const Icon(Icons.expand_more_rounded, size: 16) : null,
          showCheckmark: false,
        ),
      );
}
