import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/sheets.dart';

import '../../core/labels.dart';

/// New or edit project (the web's ProjectSheet). Returns the project id.
Future<String?> showProjectSheet(BuildContext context, {Json? project}) async {
  ProjectSheetResult.last = null;
  final saved = await showAppSheet<bool>(context, builder: (_) => _ProjectForm(project: project));
  return saved == true ? ProjectSheetResult.last : null;
}

class _ProjectForm extends ConsumerStatefulWidget {
  const _ProjectForm({this.project});

  final Json? project;

  @override
  ConsumerState<_ProjectForm> createState() => _ProjectFormState();
}

class _ProjectFormState extends ConsumerState<_ProjectForm> {
  late final Json p = widget.project ?? {};
  late final _name = TextEditingController(text: p.str('name'));
  late final _client = TextEditingController(text: p.str('clientName'));
  late final _phone = TextEditingController(text: p.str('clientPhone'));
  late final _email = TextEditingController(text: p.str('clientEmail'));
  late final _value = TextEditingController(text: p.numOrNull('totalValue')?.toString() ?? '');
  late final _notes = TextEditingController(text: p.str('notes'));
  late String _type = p.str('type', 'wedding');
  late String _status = p.str('status', 'active');
  String? _createdId;

  @override
  void dispose() {
    for (final c in [_name, _client, _phone, _email, _value, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
          title: widget.project == null ? 'New project' : 'Edit project',
          submitLabel: widget.project == null ? 'Create project' : 'Save',
          onSubmit: () async {
            final body = {
              'name': _name.text.trim(),
              'type': _type,
              'clientName': _client.text.trim(),
              'clientPhone': textOrNull(_phone),
              'clientEmail': textOrNull(_email),
              'status': _status,
              'totalValue': intOrNull(_value),
              'notes': textOrNull(_notes),
            };
            final api = ref.read(apiProvider);
            final id = widget.project?.strOrNull('id');
            if (id == null) {
              final created = await api.post('/studio/projects', body);
              _createdId = created.strOrNull('id') ?? created.obj('project').strOrNull('id');
            } else {
              await api.patch('/studio/projects/$id', body);
              _createdId = id;
            }
            ProjectSheetResult.last = _createdId;
          },
          children: [
            AppTextField(controller: _name, label: 'Project name', required: true, hint: 'Priya & Arjun wedding'),
            const FieldGap(),
            LabelDropdown(label: 'Shoot type', labels: L.shootTypeLabels, value: _type, onChanged: (v) => setState(() => _type = v ?? _type)),
            const FieldGap(),
            AppTextField(controller: _client, label: 'Client name', required: true, capitalization: TextCapitalization.words),
            const FieldGap(),
            Row(children: [
              Expanded(child: AppTextField(controller: _phone, label: 'Client phone', keyboard: TextInputType.phone)),
              const SizedBox(width: 12),
              Expanded(child: AppTextField(controller: _email, label: 'Client email', keyboard: TextInputType.emailAddress, capitalization: TextCapitalization.none)),
            ]),
            const FieldGap(),
            Row(children: [
              Expanded(child: AppTextField.money(_value, 'Package value')),
              const SizedBox(width: 12),
              Expanded(child: LabelDropdown(label: 'Status', labels: L.projectStatusLabels, value: _status, onChanged: (v) => setState(() => _status = v ?? _status))),
            ]),
            const FieldGap(),
            AppTextField(controller: _notes, label: 'Notes', maxLines: 3),
          ],
        );
}

/// FormSheet pops with `true`; the created id is read from here.
abstract final class ProjectSheetResult {
  static String? last;
}
