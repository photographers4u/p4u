import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';

import '../../core/labels.dart';
import 'enquiry_sheet.dart';

/// Every action on one enquiry, from its card's "…" menu.
Future<void> showEnquiryActions(
  BuildContext context,
  WidgetRef ref,
  Json enquiry, {
  required List<Json> members,
  required VoidCallback onChanged,
}) {
  final id = enquiry.str('id');
  final api = ref.read(apiProvider);
  final open = !{'booked', 'lost'}.contains(enquiry.str('status'));
  return showActionsSheet(
    context,
    title: enquiry.str('name'),
    actions: [
      SheetAction(Icons.edit_rounded, 'Edit', () async {
        if (await showEnquirySheet(context, enquiry: enquiry, members: members)) onChanged();
      }),
      SheetAction(Icons.flag_rounded, 'Change status', () async {
        final status = await _pickStatus(context, enquiry.str('status'));
        if (status == null || !context.mounted) return;
        if (await runAction(context, () => api.patch('/studio/enquiries/$id/status', {'status': status}),
            success: 'Marked ${L.of(L.enquiryStatusLabels, status).toLowerCase()}')) {
          onChanged();
        }
      }),
      if (open) ...[
        SheetAction(Icons.event_available_rounded, 'Schedule a follow-up', () async {
          if (await showFollowUpSheet(context, ref, enquiryId: id)) onChanged();
        }),
        SheetAction(Icons.request_quote_rounded, 'Send a quotation', () {
          context.push('/quotations/new?enquiry=$id');
        }),
        SheetAction(Icons.verified_rounded, 'Mark booked', () async {
          if (await showBookSheet(context, ref, enquiry)) onChanged();
        }),
      ],
      if (enquiry.strOrNull('projectId') != null)
        SheetAction(Icons.folder_open_rounded, 'Open project', () => context.push('/projects/${enquiry.str('projectId')}'))
      else
        SheetAction(Icons.create_new_folder_rounded, 'Convert to project', () async {
          try {
            final result = await api.post('/studio/enquiries/$id/convert');
            onChanged();
            final projectId = result.strOrNull('projectId');
            if (context.mounted && projectId != null) context.push('/projects/$projectId');
          } catch (error) {
            if (context.mounted) toast(context, ApiException.from(error).message, error: true);
          }
        }),
      SheetAction(Icons.delete_outline_rounded, 'Delete', destructive: true, () async {
        final sure = await confirmSheet(context,
            title: 'Delete this enquiry?', message: 'Its follow-ups go too. This can\'t be undone.', confirmLabel: 'Delete', destructive: true);
        if (sure && context.mounted && await runAction(context, () => api.delete('/studio/enquiries/$id'), success: 'Enquiry deleted')) {
          onChanged();
        }
      }),
    ],
  );
}

Future<String?> _pickStatus(BuildContext context, String current) async {
  String? picked;
  await showActionsSheet(context, title: 'Status', actions: [
    for (final e in L.enquiryStatusLabels.entries)
      SheetAction(e.key == current ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded, e.value, () => picked = e.key),
  ]);
  return picked == current ? null : picked;
}

/// Schedule a follow-up (date, time, how, note).
Future<bool> showFollowUpSheet(BuildContext context, WidgetRef ref, {required String enquiryId}) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _FollowUpForm(enquiryId: enquiryId));
  return saved ?? false;
}

class _FollowUpForm extends ConsumerStatefulWidget {
  const _FollowUpForm({required this.enquiryId});

  final String enquiryId;

  @override
  ConsumerState<_FollowUpForm> createState() => _FollowUpFormState();
}

class _FollowUpFormState extends ConsumerState<_FollowUpForm> {
  String _date = Fmt.addDays(Fmt.todayKey(), 1);
  String? _time;
  String _mode = 'call';
  final _note = TextEditingController();

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Schedule a follow-up',
        submitLabel: 'Schedule',
        onSubmit: () => ref.read(apiProvider).post('/studio/enquiries/${widget.enquiryId}/follow-ups', followUpBody(_date, _time, _mode, _note)),
        children: [
          Wrap(spacing: 8, children: [
            for (final (label, days) in const [('Tomorrow', 1), ('In 3 days', 3), ('Next week', 7)])
              ActionChip(label: Text(label), onPressed: () => setState(() => _date = Fmt.addDays(Fmt.todayKey(), days))),
          ]),
          const FieldGap(),
          Row(children: [
            Expanded(child: DayField(label: 'Date', value: _date, clearable: false, firstDate: DateTime.now(), onChanged: (v) => setState(() => _date = v ?? _date))),
            const SizedBox(width: 12),
            Expanded(child: TimeField(label: 'Time', value: _time, onChanged: (v) => setState(() => _time = v))),
          ]),
          const FieldGap(),
          LabelDropdown(label: 'How', labels: L.followUpModeLabels, value: _mode, onChanged: (v) => setState(() => _mode = v ?? _mode)),
          const FieldGap(),
          AppTextField(controller: _note, label: 'Note (optional)', maxLines: 2),
        ],
      );
}

Map<String, dynamic> followUpBody(String date, String? time, String mode, TextEditingController note) =>
    {'date': date, 'time': time, 'mode': mode, 'note': textOrNull(note)};

/// Close a lead as booked: value, event date, advance received.
Future<bool> showBookSheet(BuildContext context, WidgetRef ref, Json enquiry) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _BookForm(enquiry: enquiry));
  return saved ?? false;
}

class _BookForm extends ConsumerStatefulWidget {
  const _BookForm({required this.enquiry});

  final Json enquiry;

  @override
  ConsumerState<_BookForm> createState() => _BookFormState();
}

class _BookFormState extends ConsumerState<_BookForm> {
  late final _value = TextEditingController(text: widget.enquiry.numOrNull('budget')?.toString() ?? '');
  final _advance = TextEditingController();
  late String? _eventDate = widget.enquiry.dayKey('eventDate');
  String _mode = 'upi';

  @override
  void dispose() {
    _value.dispose();
    _advance.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Mark ${widget.enquiry.str('name')} booked',
        subtitle: 'Creates the project and records the advance as a payment.',
        submitLabel: 'Mark booked',
        onSubmit: () => ref.read(apiProvider).post('/studio/enquiries/${widget.enquiry.str('id')}/book', {
          'totalValue': intOrNull(_value),
          'eventDate': _eventDate,
          'advance': intOrNull(_advance),
          'advanceMode': _mode,
        }),
        children: [
          AppTextField.money(_value, 'Package value'),
          const FieldGap(),
          DayField(label: 'Event date', value: _eventDate, onChanged: (v) => setState(() => _eventDate = v)),
          const FieldGap(),
          Row(children: [
            Expanded(child: AppTextField.money(_advance, 'Advance received')),
            const SizedBox(width: 12),
            Expanded(child: LabelDropdown(label: 'Paid by', labels: L.paymentModeLabels, value: _mode, onChanged: (v) => setState(() => _mode = v ?? _mode))),
          ]),
        ],
      );
}

/// Record how a follow-up went, optionally schedule the next one or close.
Future<bool> showFollowUpResultSheet(BuildContext context, WidgetRef ref, {required String enquiryId, required Json followUp}) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _ResultForm(enquiryId: enquiryId, followUp: followUp));
  return saved ?? false;
}

class _ResultForm extends ConsumerStatefulWidget {
  const _ResultForm({required this.enquiryId, required this.followUp});

  final String enquiryId;
  final Json followUp;

  @override
  ConsumerState<_ResultForm> createState() => _ResultFormState();
}

class _ResultFormState extends ConsumerState<_ResultForm> {
  String _status = 'done';
  String? _closeAs;
  bool _next = false;
  String _nextDate = Fmt.addDays(Fmt.todayKey(), 3);
  String? _nextTime;
  String _nextMode = 'call';
  final _outcome = TextEditingController();
  final _nextNote = TextEditingController();

  @override
  void dispose() {
    _outcome.dispose();
    _nextNote.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'How did it go?',
        submitLabel: 'Save',
        onSubmit: () => ref.read(apiProvider).patch('/studio/enquiries/${widget.enquiryId}/follow-ups/${widget.followUp.str('id')}', {
          'status': _status,
          'outcome': textOrNull(_outcome),
          'next': _next && _closeAs == null ? followUpBody(_nextDate, _nextTime, _nextMode, _nextNote) : null,
          'closeAs': _closeAs,
        }),
        children: [
          SegmentedButton<String>(
            segments: const [
              ButtonSegment(value: 'done', label: Text('Spoke to them'), icon: Icon(Icons.check_rounded)),
              ButtonSegment(value: 'missed', label: Text('No answer'), icon: Icon(Icons.phone_missed_rounded)),
            ],
            selected: {_status},
            showSelectedIcon: false,
            onSelectionChanged: (v) => setState(() => _status = v.first),
          ),
          const FieldGap(),
          AppTextField(controller: _outcome, label: 'What happened (optional)', maxLines: 2),
          const FieldGap(),
          Wrap(spacing: 8, children: [
            ChoiceChip(label: const Text('Booked'), selected: _closeAs == 'booked', onSelected: (s) => setState(() => _closeAs = s ? 'booked' : null)),
            ChoiceChip(label: const Text('Lost'), selected: _closeAs == 'lost', onSelected: (s) => setState(() => _closeAs = s ? 'lost' : null)),
          ]),
          if (_closeAs == null) ...[
            SwitchListTile(
              contentPadding: EdgeInsets.zero,
              title: const Text('Schedule the next follow-up'),
              value: _next,
              onChanged: (v) => setState(() => _next = v),
            ),
            if (_next) ...[
              Row(children: [
                Expanded(child: DayField(label: 'Date', value: _nextDate, clearable: false, onChanged: (v) => setState(() => _nextDate = v ?? _nextDate))),
                const SizedBox(width: 12),
                Expanded(child: TimeField(label: 'Time', value: _nextTime, onChanged: (v) => setState(() => _nextTime = v))),
              ]),
              const FieldGap(),
              LabelDropdown(label: 'How', labels: L.followUpModeLabels, value: _nextMode, onChanged: (v) => setState(() => _nextMode = v ?? _nextMode)),
            ],
          ],
        ],
      );
}
