import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';

import 'settings_common.dart';

/// src/lib/studio-contract.ts CONTRACT_PLACEHOLDERS.
const _studioPlaceholder = '{studio}';
const _clientPlaceholder = '{client}';

/// src/lib/studio-contract.ts defaultContractTemplate().
List<({String title, String body})> _standardContract() => const [
      (
        title: 'Agreement',
        body:
            'This agreement is between $_studioPlaceholder (“the studio”) and $_clientPlaceholder (“the client”) for the photography and videography services described in this project: the events in the schedule, the deliverables listed, and the fees in the payment plan.',
      ),
      (
        title: 'Booking and payments',
        body:
            'The dates are reserved once the advance is received. Remaining payments are due as per the payment plan. Final deliverables are released once the full amount has been paid.',
      ),
      (
        title: 'Coverage',
        body:
            'The studio will cover the events listed in the schedule with the agreed crew. Changes to dates, timings or venues should be shared as early as possible; extra hours or events may be charged separately.',
      ),
      (
        title: 'Deliverables',
        body:
            "The studio will deliver the items listed in the deliverables section within a reasonable time after the last event. Editing style and photo selection are at the studio's creative discretion.",
      ),
      (
        title: 'Usage rights',
        body:
            'The client may use the delivered photos and videos for personal purposes. The studio keeps copyright and may use selected work for its portfolio and promotion unless the client asks otherwise in writing.',
      ),
      (
        title: 'Cancellation and rescheduling',
        body:
            "If the client cancels, the advance is non-refundable. Rescheduling is subject to the studio's availability. If the studio cannot cover an event due to circumstances beyond its control, it will arrange a replacement or refund the amount paid for that event.",
      ),
      (
        title: 'Client responsibilities',
        body:
            'The client will share accurate event details, arrange venue permissions where needed, and make sure the crew has reasonable access, meals and breaks on long event days.',
      ),
    ];

typedef _Clause = ({String key, String title, String body});

/// Settings -> Contract (ContractTemplateEditor).
class ContractTab extends ConsumerStatefulWidget {
  const ContractTab({super.key, required this.template});

  /// The studio's clauses; empty means the standard contract.
  final List<Json> template;

  @override
  ConsumerState<ContractTab> createState() => _ContractTabState();
}

class _ContractTabState extends ConsumerState<ContractTab> {
  late List<_Clause> _sections = widget.template.isNotEmpty
      ? [for (final s in widget.template) (key: newLocalId(), title: s.str('title'), body: s.str('body'))]
      : _fromStandard();
  bool _saving = false;

  bool get _isCustom => widget.template.isNotEmpty;

  static List<_Clause> _fromStandard() => [for (final s in _standardContract()) (key: newLocalId(), title: s.title, body: s.body)];

  Future<void> _save(List<Json>? value, String success) async {
    setState(() => _saving = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/contract-template', {'sections': value}),
      success: success,
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) ref.invalidate(settingsProvider);
  }

  void _move(int index, int by) => setState(() {
        final next = [..._sections];
        final row = next.removeAt(index);
        next.insert(index + by, row);
        _sections = next;
      });

  Future<void> _edit(int? index) async {
    final clause = index == null ? (key: newLocalId(), title: '', body: '') : _sections[index];
    await showAppSheet<bool>(
      context,
      builder: (_) => _ClauseSheet(
        clause: clause,
        number: index == null ? _sections.length + 1 : index + 1,
        onDone: (updated) => setState(() {
          _sections = index == null ? [..._sections, updated] : ([..._sections]..[index] = updated);
        }),
      ),
    );
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SettingsBlock(
      title: _isCustom ? 'Your contract' : 'Standard contract',
      description:
          "Every project's contract starts with these clauses. Use $_studioPlaceholder and $_clientPlaceholder for the names. Contracts already signed keep the wording they were signed with.",
      trailing: _isCustom
          ? TextButton.icon(
              onPressed: _saving
                  ? null
                  : () async {
                      final sure = await confirmSheet(
                        context,
                        title: 'Use the standard contract?',
                        message: 'Your own clauses are replaced with the standard contract for new contracts.',
                        confirmLabel: 'Use standard',
                      );
                      if (!sure) return;
                      setState(() => _sections = _fromStandard());
                      await _save(null, 'Back to the standard contract');
                    },
              icon: const Icon(Icons.restart_alt_rounded, size: 18),
              label: const Text('Use standard'),
            )
          : null,
      children: [
        for (var i = 0; i < _sections.length; i++)
          Container(
            key: ValueKey(_sections[i].key),
            margin: const EdgeInsets.only(bottom: Space.sm),
            decoration: BoxDecoration(borderRadius: Radii.field, border: Border.all(color: theme.colorScheme.outline)),
            child: InkWell(
              borderRadius: Radii.field,
              onTap: () => _edit(i),
              child: Padding(
                padding: const EdgeInsets.fromLTRB(Space.md, Space.sm, Space.xs, Space.md),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Row(children: [
                    Text('${i + 1}.', style: theme.textTheme.titleSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                    const SizedBox(width: Space.sm),
                    Expanded(
                      child: Text(_sections[i].title.isEmpty ? 'Untitled clause' : _sections[i].title, style: theme.textTheme.titleSmall),
                    ),
                    IconButton(
                      tooltip: 'Move up',
                      visualDensity: VisualDensity.compact,
                      onPressed: i == 0 ? null : () => _move(i, -1),
                      icon: const Icon(Icons.arrow_upward_rounded, size: 20),
                    ),
                    IconButton(
                      tooltip: 'Move down',
                      visualDensity: VisualDensity.compact,
                      onPressed: i == _sections.length - 1 ? null : () => _move(i, 1),
                      icon: const Icon(Icons.arrow_downward_rounded, size: 20),
                    ),
                    IconButton(
                      tooltip: 'Remove clause',
                      visualDensity: VisualDensity.compact,
                      onPressed: _sections.length == 1 ? null : () => setState(() => _sections = [..._sections]..removeAt(i)),
                      icon: const Icon(Icons.delete_outline_rounded, size: 20, color: AppColors.danger),
                    ),
                  ]),
                  Padding(
                    padding: const EdgeInsets.only(right: Space.sm),
                    child: Text(
                      _sections[i].body.isEmpty ? 'Tap to write this clause' : _sections[i].body,
                      style: theme.textTheme.bodySmall,
                      maxLines: 4,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
                ]),
              ),
            ),
          ),
        const SizedBox(height: Space.sm),
        Row(children: [
          OutlinedButton.icon(
            onPressed: _sections.length >= 30 ? null : () => _edit(null),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add clause'),
          ),
          const Spacer(),
          FilledButton(
            onPressed: _saving
                ? null
                : () {
                    final cleaned = [for (final s in _sections) {'title': s.title.trim(), 'body': s.body.trim()}];
                    if (cleaned.any((row) => row['title']!.isEmpty || row['body']!.isEmpty)) {
                      toast(context, 'Every clause needs a title and text.', error: true);
                      return;
                    }
                    _save(cleaned, 'Contract saved');
                  },
            child: _saving
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white))
                : const Text('Save contract'),
          ),
        ]),
      ],
    );
  }
}

class _ClauseSheet extends StatefulWidget {
  const _ClauseSheet({required this.clause, required this.number, required this.onDone});

  final _Clause clause;
  final int number;
  final ValueChanged<_Clause> onDone;

  @override
  State<_ClauseSheet> createState() => _ClauseSheetState();
}

class _ClauseSheetState extends State<_ClauseSheet> {
  late final _title = TextEditingController(text: widget.clause.title);
  late final _body = TextEditingController(text: widget.clause.body);

  @override
  void dispose() {
    _title.dispose();
    _body.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Clause ${widget.number}',
        subtitle: 'Changes are saved when you tap “Save contract”.',
        submitLabel: 'Done',
        onSubmit: () async => widget.onDone((key: widget.clause.key, title: _title.text.trim(), body: _body.text.trim())),
        children: [
          AppTextField(controller: _title, label: 'Clause title', required: true, formatters: [LengthLimitingTextInputFormatter(120)]),
          const FieldGap(),
          AppTextField(controller: _body, label: 'Clause text', required: true, maxLines: 8, formatters: [LengthLimitingTextInputFormatter(4000)]),
        ],
      );
}
