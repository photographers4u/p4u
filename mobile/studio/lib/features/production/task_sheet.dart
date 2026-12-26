import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';

import '../../core/labels.dart';

/// Add or edit a post-production task (the web's TaskSheet).
/// POST /studio/tasks or PATCH /studio/tasks/:id with taskInputSchema.
/// Resolves true when saved.
Future<bool> showTaskSheet(
  BuildContext context, {
  Json? task,
  required List<Json> projects,
  required List<Json> members,
  String? defaultProjectId,
}) async {
  final saved = await showAppSheet<bool>(
    context,
    builder: (_) => _TaskForm(
      task: task,
      projects: projects,
      members: members,
      defaultProjectId: defaultProjectId,
    ),
  );
  if (saved == true && context.mounted) {
    toast(context, task == null ? 'Task added' : 'Task updated');
  }
  return saved == true;
}

/// Mirrors isTaskClientVisible in src/lib/studio.ts.
bool taskClientVisible(Json task) {
  final value = task['clientVisible'];
  if (value is bool) return value;
  return task.str('type') != 'other';
}

class _TaskForm extends ConsumerStatefulWidget {
  const _TaskForm({
    this.task,
    required this.projects,
    required this.members,
    this.defaultProjectId,
  });

  final Json? task;
  final List<Json> projects;
  final List<Json> members;
  final String? defaultProjectId;

  @override
  ConsumerState<_TaskForm> createState() => _TaskFormState();
}

class _TaskFormState extends ConsumerState<_TaskForm> {
  late final Json t = widget.task ?? {};
  late final _title = TextEditingController(text: t.str('title'));
  late final _notes = TextEditingController(text: t.str('notes'));
  late String? _projectId =
      widget.task != null ? t.strOrNull('projectId') : widget.defaultProjectId;
  late String _type = t.str('type', 'photos');
  late String? _assignedTo = t.strOrNull('assignedTo');
  late String _status = t.str('status', 'not_started');
  late String _priority = t.str('priority', 'none');
  late String? _due = t.dayKey('dueDate');
  late bool _clientVisible = widget.task == null ? true : taskClientVisible(t);

  @override
  void dispose() {
    _title.dispose();
    _notes.dispose();
    super.dispose();
  }

  Map<String, String> _options(List<Json> items) => {
        for (final item in items) item.str('id'): item.str('name'),
      };

  @override
  Widget build(BuildContext context) {
    final editing = widget.task != null;
    return FormSheet(
      title: editing ? 'Edit task' : 'Add task',
      subtitle:
          'A deliverable or editing job: photo culling, film edit, album design…',
      submitLabel: editing ? 'Save changes' : 'Add task',
      onSubmit: () async {
        final body = {
          'projectId': _projectId,
          'title': _title.text.trim(),
          'type': _type,
          'assignedTo': _assignedTo,
          'status': _status,
          'priority': _priority,
          'dueDate': _due ?? '',
          'notes': _notes.text.trim(),
          'clientVisible': _clientVisible,
        };
        final api = ref.read(apiProvider);
        if (editing) {
          await api.patch('/studio/tasks/${t.str('id')}', body);
        } else {
          await api.post('/studio/tasks', body);
        }
      },
      children: [
        AppTextField(
          controller: _title,
          label: 'What needs to be done',
          required: true,
          hint: 'Edit wedding highlight film',
        ),
        const FieldGap(),
        LabelDropdown(
          label: 'Project',
          labels: _options(widget.projects),
          value: _projectId,
          allowEmpty: true,
          emptyLabel: 'Not tied to a project',
          onChanged: (v) => setState(() => _projectId = v),
        ),
        const FieldGap(),
        Row(children: [
          Expanded(
            child: LabelDropdown(
              label: 'Deliverable',
              labels: L.taskTypeLabels,
              value: _type,
              onChanged: (v) => setState(() => _type = v ?? _type),
            ),
          ),
          const SizedBox(width: Space.md),
          Expanded(
            child: LabelDropdown(
              label: 'Assigned to',
              labels: _options(widget.members),
              value: _assignedTo,
              allowEmpty: true,
              emptyLabel: 'Unassigned',
              onChanged: (v) => setState(() => _assignedTo = v),
            ),
          ),
        ]),
        const FieldGap(),
        Row(children: [
          Expanded(
            child: LabelDropdown(
              label: 'Status',
              labels: L.taskStatusLabels,
              value: _status,
              onChanged: (v) => setState(() => _status = v ?? _status),
            ),
          ),
          const SizedBox(width: Space.md),
          Expanded(
            child: LabelDropdown(
              label: 'Priority',
              labels: L.taskPriorityLabels,
              value: _priority,
              onChanged: (v) => setState(() => _priority = v ?? _priority),
            ),
          ),
        ]),
        const FieldGap(),
        DayField(
          label: 'Due date',
          value: _due,
          onChanged: (v) => setState(() => _due = v),
        ),
        const FieldGap(),
        AppTextField(
          controller: _notes,
          label: 'Notes',
          maxLines: 3,
          hint: 'Song choice, client preferences, delivery format…',
        ),
        const FieldGap(),
        SwitchListTile.adaptive(
          contentPadding: EdgeInsets.zero,
          value: _clientVisible,
          onChanged: (v) => setState(() => _clientVisible = v),
          title: const Text('Show on the client portal'),
          subtitle: const Text(
            'Clients see the title, status and due date. Leave off for internal jobs.',
          ),
        ),
      ],
    );
  }
}
