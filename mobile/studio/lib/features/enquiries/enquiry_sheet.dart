import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';

import '../../core/labels.dart';

/// Add or edit an enquiry (the web's EnquirySheet).
Future<bool> showEnquirySheet(
  BuildContext context, {
  Json? enquiry,
  List<Json> members = const [],
}) async {
  final saved = await showAppSheet<bool>(
    context,
    builder: (_) => _EnquiryForm(enquiry: enquiry, members: members),
  );
  return saved ?? false;
}

class _EnquiryForm extends ConsumerStatefulWidget {
  const _EnquiryForm({this.enquiry, required this.members});

  final Json? enquiry;
  final List<Json> members;

  @override
  ConsumerState<_EnquiryForm> createState() => _EnquiryFormState();
}

class _EnquiryFormState extends ConsumerState<_EnquiryForm> {
  late final Json e = widget.enquiry ?? {};
  late final _name = TextEditingController(text: e.str('name'));
  late final _contact = TextEditingController(text: e.str('contact'));
  late final _email = TextEditingController(text: e.str('email'));
  late final _venue = TextEditingController(text: e.str('venue'));
  late final _budget = TextEditingController(text: e.numOrNull('budget')?.toString() ?? '');
  late final _guests = TextEditingController(text: e.numOrNull('guests')?.toString() ?? '');
  late final _notes = TextEditingController(text: e.str('notes'));
  late String? _shootType = e.strOrNull('shootType');
  late String? _eventDate = e.dayKey('eventDate');
  late String _received = e.dayKey('receivedAt') ?? Fmt.todayKey();
  late String _source = e.str('source', 'instagram');
  late String _status = e.str('status', 'new');
  late String? _assignedTo = e.strOrNull('assignedTo');

  @override
  void dispose() {
    for (final c in [_name, _contact, _email, _venue, _budget, _guests, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _submit() async {
    final body = {
      'name': _name.text.trim(),
      'contact': _contact.text.trim(),
      'email': textOrNull(_email),
      'receivedOn': _received,
      'shootType': _shootType,
      'eventDate': _eventDate,
      'venue': textOrNull(_venue),
      'budget': intOrNull(_budget),
      'guests': intOrNull(_guests),
      'source': _source,
      'status': _status,
      'assignedTo': _assignedTo,
      'notes': textOrNull(_notes),
    };
    final api = ref.read(apiProvider);
    final id = widget.enquiry?.strOrNull('id');
    if (id == null) {
      await api.post('/studio/enquiries', body);
    } else {
      await api.patch('/studio/enquiries/$id', body);
    }
  }

  @override
  Widget build(BuildContext context) {
    final members = {for (final m in widget.members) m.str('id'): m.str('name')};
    return FormSheet(
      title: widget.enquiry == null ? 'Add enquiry' : 'Edit enquiry',
      submitLabel: widget.enquiry == null ? 'Add enquiry' : 'Save',
      onSubmit: _submit,
      children: [
        AppTextField(controller: _name, label: 'Client name', required: true, capitalization: TextCapitalization.words),
        const FieldGap(),
        AppTextField(controller: _contact, label: 'Phone or Instagram', required: true, keyboard: TextInputType.text),
        const FieldGap(),
        AppTextField(controller: _email, label: 'Email (optional)', keyboard: TextInputType.emailAddress, capitalization: TextCapitalization.none),
        const FieldGap(),
        LabelDropdown(label: 'Shoot type', labels: L.shootTypeLabels, value: _shootType, allowEmpty: true, onChanged: (v) => setState(() => _shootType = v)),
        const FieldGap(),
        Row(children: [
          Expanded(child: DayField(label: 'Event date', value: _eventDate, onChanged: (v) => setState(() => _eventDate = v))),
          const SizedBox(width: 12),
          Expanded(child: DayField(label: 'Received', value: _received, clearable: false, onChanged: (v) => setState(() => _received = v ?? _received))),
        ]),
        const FieldGap(),
        AppTextField(controller: _venue, label: 'Venue / city'),
        const FieldGap(),
        Row(children: [
          Expanded(child: AppTextField.money(_budget, 'Budget')),
          const SizedBox(width: 12),
          Expanded(child: AppTextField(controller: _guests, label: 'Guests', keyboard: TextInputType.number)),
        ]),
        const FieldGap(),
        Row(children: [
          Expanded(child: LabelDropdown(label: 'Source', labels: L.enquirySourceLabels, value: _source, onChanged: (v) => setState(() => _source = v ?? _source))),
          const SizedBox(width: 12),
          Expanded(child: LabelDropdown(label: 'Status', labels: L.enquiryStatusLabels, value: _status, onChanged: (v) => setState(() => _status = v ?? _status))),
        ]),
        if (members.isNotEmpty) ...[
          const FieldGap(),
          LabelDropdown(label: 'Assigned to', labels: members, value: _assignedTo, allowEmpty: true, emptyLabel: 'Nobody', onChanged: (v) => setState(() => _assignedTo = v)),
        ],
        const FieldGap(),
        AppTextField(controller: _notes, label: 'Notes', maxLines: 3),
      ],
    );
  }
}
