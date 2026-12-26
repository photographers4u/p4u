import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';

import '../../core/labels.dart';

/// Record a payment received, crew payout or expense (POST /studio/finance).
Future<bool> showTransactionSheet(
  BuildContext context, {
  String kind = 'payment',
  String? projectId,
  Map<String, String> projects = const {},
  Map<String, String> members = const {},
  int? amount,
  String? description,
}) async {
  final saved = await showAppSheet<bool>(
    context,
    builder: (_) => _TransactionForm(
      kind: kind,
      projectId: projectId,
      projects: projects,
      members: members,
      amount: amount,
      description: description,
    ),
  );
  return saved ?? false;
}

class _TransactionForm extends ConsumerStatefulWidget {
  const _TransactionForm({
    required this.kind,
    required this.projectId,
    required this.projects,
    required this.members,
    this.amount,
    this.description,
  });

  final String kind;
  final String? projectId;
  final Map<String, String> projects;
  final Map<String, String> members;
  final int? amount;
  final String? description;

  @override
  ConsumerState<_TransactionForm> createState() => _TransactionFormState();
}

class _TransactionFormState extends ConsumerState<_TransactionForm> {
  late String _kind = widget.kind;
  late String? _projectId = widget.projectId;
  String? _memberId;
  String? _category;
  String _mode = 'upi';
  String _date = Fmt.todayKey();
  late final _amount = TextEditingController(text: widget.amount?.toString() ?? '');
  late final _description = TextEditingController(text: widget.description ?? '');

  @override
  void dispose() {
    _amount.dispose();
    _description.dispose();
    super.dispose();
  }

  String get _title => switch (_kind) {
        'payment' => 'Record payment',
        'payout' => 'Pay crew',
        _ => 'Add expense',
      };

  @override
  Widget build(BuildContext context) => FormSheet(
        title: _title,
        submitLabel: 'Save',
        onSubmit: () {
          final amount = intOrNull(_amount);
          if (amount == null || amount <= 0) throw ApiException('Enter an amount');
          return ref.read(apiProvider).post('/studio/finance', {
            'kind': _kind,
            'projectId': _projectId,
            'memberId': _kind == 'payout' ? _memberId : null,
            'category': _kind == 'expense' ? _category : null,
            'mode': _mode,
            'amount': amount,
            'date': _date,
            'description': textOrNull(_description),
          });
        },
        children: [
          if (widget.projectId == null) ...[
            LabelDropdown(label: 'Type', labels: L.transactionKindLabels, value: _kind, onChanged: (v) => setState(() => _kind = v ?? _kind)),
            const FieldGap(),
          ],
          AppTextField.money(_amount, 'Amount', required: true),
          const FieldGap(),
          Row(children: [
            Expanded(child: DayField(label: 'Date', value: _date, clearable: false, onChanged: (v) => setState(() => _date = v ?? _date))),
            const SizedBox(width: 12),
            Expanded(child: LabelDropdown(label: 'Mode', labels: L.paymentModeLabels, value: _mode, onChanged: (v) => setState(() => _mode = v ?? _mode))),
          ]),
          if (widget.projectId == null && widget.projects.isNotEmpty) ...[
            const FieldGap(),
            LabelDropdown(label: 'Project', labels: widget.projects, value: _projectId, allowEmpty: true, emptyLabel: 'No project', onChanged: (v) => setState(() => _projectId = v)),
          ],
          if (_kind == 'payout' && widget.members.isNotEmpty) ...[
            const FieldGap(),
            LabelDropdown(label: 'Crew member', labels: widget.members, value: _memberId, allowEmpty: true, onChanged: (v) => setState(() => _memberId = v)),
          ],
          if (_kind == 'expense') ...[
            const FieldGap(),
            LabelDropdown(label: 'Category', labels: L.expenseCategoryLabels, value: _category, allowEmpty: true, onChanged: (v) => setState(() => _category = v)),
          ],
          const FieldGap(),
          AppTextField(controller: _description, label: 'Note (optional)'),
        ],
      );
}
