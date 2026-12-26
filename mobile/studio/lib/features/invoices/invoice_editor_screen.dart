import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';
import '../quotations/quote_common.dart';
import 'payment_details_sheet.dart';

/// Projects to bill (GET /mobile/projects?limit=200).
final invoiceProjectsProvider = FutureProvider.autoDispose<List<Json>>((ref) async {
  final json = await ref.watch(apiProvider).get('/mobile/projects', query: {'limit': 200});
  return json.list('projects');
});

/// The project being billed: plan, received, GST, invoice defaults and
/// payment details (GET /mobile/projects/:id).
final invoiceProjectProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, id) => ref.watch(apiProvider).get('/mobile/projects/$id'),
);

class _Split {
  const _Split({required this.id, required this.label, required this.remaining, required this.dueDate});

  final String id;
  final String label;
  final int remaining;
  final String? dueDate;
}

/// Instalments with what's still to collect, like allocateSplits on the web.
List<_Split> _splitsOf(Json projectData) {
  var left = projectData.obj('finance').obj('totals').integer('received');
  return [
    for (final s in projectData.obj('project').list('paymentSplits'))
      () {
        final amount = s.integer('amount');
        final covered = amount < left ? amount : (left < 0 ? 0 : left);
        left -= covered;
        return _Split(id: s.str('id'), label: s.str('label'), remaining: amount - covered, dueDate: s.dayKey('dueDate'));
      }(),
  ];
}

String _kindForSplit(int index, int count) {
  if (index == 0) return 'advance';
  if (index == count - 1) return 'final';
  return 'instalment';
}

String? _defaultDue(String dueIn) {
  if (dueIn == 'custom') return null;
  if (dueIn == 'on_receipt') return Fmt.todayKey();
  final days = int.tryParse(dueIn);
  return days == null ? null : Fmt.addDays(Fmt.todayKey(), days);
}

class _Item {
  _Item({String description = '', String amount = ''})
      : key = UniqueKey(),
        description = TextEditingController(text: description),
        amount = TextEditingController(text: amount);

  final Key key;
  final TextEditingController description;
  final TextEditingController amount;

  void dispose() {
    description.dispose();
    amount.dispose();
  }
}

/// New invoice (POST /studio/invoices) or edit one without payments
/// (PUT /studio/invoices/:id). Full screen with a bottom Save bar.
class InvoiceEditorScreen extends ConsumerStatefulWidget {
  const InvoiceEditorScreen({super.key, this.projectId, this.invoice, this.splitId});

  /// Bill this project (picker hidden). Null lets the user pick.
  final String? projectId;

  /// Invoice to edit (from /mobile/invoices or a project's invoices).
  final Json? invoice;

  /// Start on this payment-plan instalment.
  final String? splitId;

  @override
  ConsumerState<InvoiceEditorScreen> createState() => _InvoiceEditorScreenState();
}

class _InvoiceEditorScreenState extends ConsumerState<InvoiceEditorScreen> {
  late String? _projectId = widget.invoice?.strOrNull('projectId') ?? widget.projectId;
  String? _prefilledFor;
  String _source = 'custom';
  final _title = TextEditingController();
  final _tax = TextEditingController(text: '0');
  final _notes = TextEditingController();
  String? _dueDate;
  final List<_Item> _items = [];
  bool _busy = false;

  bool get _editing => widget.invoice != null;

  @override
  void initState() {
    super.initState();
    final inv = widget.invoice;
    if (inv != null) {
      _prefilledFor = _projectId;
      _title.text = inv.str('title');
      _tax.text = _pct(inv.number('taxPercent'));
      _notes.text = inv.str('notes');
      _dueDate = inv.dayKey('dueDate');
      _items.addAll([
        for (final item in inv.list('items')) _Item(description: item.str('description'), amount: '${item.integer('amount')}'),
      ]);
      if (_items.isEmpty) _items.add(_Item());
    }
    _tax.addListener(_refresh);
  }

  static String _pct(num v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();

  void _refresh() {
    if (mounted) setState(() {});
  }

  @override
  void dispose() {
    _title.dispose();
    _tax.dispose();
    _notes.dispose();
    for (final i in _items) {
      i.dispose();
    }
    super.dispose();
  }

  void _replaceItems(List<_Item> next) {
    final old = List<_Item>.of(_items);
    _items
      ..clear()
      ..addAll(next);
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final i in old) {
        i.dispose();
      }
    });
  }

  /// Prefill for "Bill for" (an instalment or a custom amount).
  void _applySource(String next, Json data) {
    final project = data.obj('project');
    final name = project.str('name');
    final splits = _splitsOf(data);
    final dueIn = data.obj('studio').str('invoiceDueIn', '7');
    final split = splits.where((s) => s.id == next).firstOrNull;
    setState(() {
      _source = split == null ? 'custom' : next;
      if (split != null) {
        _title.text = split.label;
        _replaceItems([_Item(description: '$name · ${split.label}', amount: '${split.remaining}')]);
        // Instalments come from the project total, which already has GST.
        _tax.text = '0';
        _dueDate = split.dueDate ?? _defaultDue(dueIn);
      } else {
        _title.text = name;
        _replaceItems([_Item(description: name)]);
        final tax = project.number('taxPercent');
        _tax.text = tax > 0 ? _pct(tax) : '0';
        _dueDate = _defaultDue(dueIn);
      }
    });
  }

  void _prefillOnce(Json data) {
    if (_prefilledFor == _projectId) return;
    _prefilledFor = _projectId;
    final splits = _splitsOf(data);
    final wanted = widget.splitId != null && splits.any((s) => s.id == widget.splitId)
        ? widget.splitId!
        : splits.where((s) => s.remaining > 0).firstOrNull?.id ?? 'custom';
    WidgetsBinding.instance.addPostFrameCallback((_) {
      if (mounted) _applySource(wanted, data);
    });
  }

  double get _taxRate => (double.tryParse(_tax.text.trim()) ?? 0).clamp(0, 100).toDouble();

  int get _subtotal => _items.fold(0, (sum, i) => sum + (int.tryParse(i.amount.text.trim()) ?? 0));

  int get _total => _subtotal + (_subtotal * _taxRate / 100).round();

  Future<void> _submit(Json? data, {required bool send}) async {
    FocusScope.of(context).unfocus();
    final projectId = _projectId;
    if (projectId == null) {
      toast(context, 'Pick a project to bill', error: true);
      return;
    }
    final items = [
      for (final i in _items)
        if (i.description.text.trim().isNotEmpty && (int.tryParse(i.amount.text.trim()) ?? 0) > 0)
          {'description': i.description.text.trim(), 'amount': int.parse(i.amount.text.trim())},
    ];
    if (items.isEmpty) {
      toast(context, 'Add at least one item with an amount.', error: true);
      return;
    }
    final splits = data == null ? const <_Split>[] : _splitsOf(data);
    final splitIndex = splits.indexWhere((s) => s.id == _source);
    final projectName = data?.obj('project').str('name') ?? '';
    final title = _title.text.trim().isEmpty ? projectName : _title.text.trim();
    final inv = widget.invoice;
    final body = {
      'projectId': projectId,
      'kind': inv != null ? inv.str('kind', 'custom') : (splitIndex >= 0 ? _kindForSplit(splitIndex, splits.length) : 'custom'),
      'splitId': inv != null ? inv.strOrNull('splitId') : (splitIndex >= 0 ? _source : null),
      'title': title.length > 120 ? title.substring(0, 120) : title,
      'items': items,
      'taxPercent': _taxRate,
      'dueDate': _dueDate,
      'notes': textOrNull(_notes),
      'send': send,
    };
    setState(() => _busy = true);
    try {
      final api = ref.read(apiProvider);
      if (inv != null) {
        await api.put('/studio/invoices/${inv.str('id')}', body);
      } else {
        await api.post('/studio/invoices', body);
      }
      if (!mounted) return;
      HapticFeedback.lightImpact();
      toast(context, inv != null ? (send ? 'Invoice saved and sent' : 'Invoice saved') : (send ? 'Invoice created and sent' : 'Draft saved'));
      Navigator.of(context).pop(true);
    } catch (error) {
      if (!mounted) return;
      setState(() => _busy = false);
      toast(context, ApiException.from(error).message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final projectId = _projectId;
    final detail = projectId == null ? null : ref.watch(invoiceProjectProvider(projectId));
    final data = detail?.value;
    if (data != null && !_editing) _prefillOnce(data);
    final ready = data?.obj('studio').obj('paymentDetails').flag('ready') ?? true;
    final isDraft = !_editing || widget.invoice!.str('status') == 'draft';
    final blocked = !_editing && !ready;

    final Widget primary;
    Widget? secondary;
    if (!_editing) {
      secondary = OutlinedButton(
        onPressed: _busy || blocked ? null : () => _submit(data, send: false),
        child: const Text('Save draft'),
      );
    } else if (isDraft) {
      secondary = OutlinedButton(onPressed: _busy ? null : () => _submit(data, send: false), child: const Text('Save'));
    }
    primary = SaveBar(
      caption: 'Total',
      value: Fmt.inr(_total),
      label: _editing ? (isDraft ? 'Save & send' : 'Save changes') : 'Create & send',
      busy: _busy,
      secondary: secondary,
      onPressed: blocked || _total <= 0 || (projectId != null && data == null)
          ? null
          : () => _submit(data, send: !_editing || isDraft),
    );

    return AppPage(
      title: _editing ? 'Edit ${widget.invoice!.str('displayNumber')}' : 'New invoice',
      subtitle: data == null ? null : 'For ${data.obj('project').str('name')}. Your client gets a link with a UPI QR and a PDF.',
      bottomBar: primary,
      slivers: [
        if (!_editing && widget.projectId == null) PageSliver(top: Space.sm, child: _projectPicker()),
        if (detail != null)
          ...asyncSlivers(detail, onRetry: () => ref.invalidate(invoiceProjectProvider(projectId!)), (json) => _formSlivers(json, ready)),
        if (projectId == null)
          const SliverToBoxAdapter(
            child: EmptyState(icon: Icons.receipt_long_rounded, title: 'Pick a project', message: 'Invoices bill a project: its client, plan and payments.'),
          ),
      ],
    );
  }

  Widget _projectPicker() {
    final projects = ref.watch(invoiceProjectsProvider);
    return SectionCard(
      child: projects.when(
        loading: () => const LinearProgressIndicator(minHeight: 2),
        error: (e, _) => ErrorState(message: ApiException.from(e).message, onRetry: () => ref.invalidate(invoiceProjectsProvider)),
        data: (rows) => LabelDropdown(
          label: 'Project',
          labels: {
            for (final p in rows.where((p) => p.str('status') != 'archived'))
              p.str('id'): '${p.str('name')} · ${p.str('clientName')}',
          },
          value: _projectId,
          onChanged: (v) => setState(() => _projectId = v),
        ),
      ),
    );
  }

  List<Widget> _formSlivers(Json data, bool ready) {
    final theme = Theme.of(context);
    final project = data.obj('project');
    final splits = _splitsOf(data);
    final projectTax = project.number('taxPercent');
    final splitIndex = splits.indexWhere((s) => s.id == _source);
    return [
      if (!ready && !_editing)
        PageSliver(
          top: Space.md,
          child: SectionCard(
            color: AppColors.warningSoft,
            borderColor: const Color(0xFFFDE68A),
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Text('How should clients pay you?', style: theme.textTheme.titleSmall),
              const SizedBox(height: Space.xs),
              Text(
                "Add this once. It's printed on every invoice with a QR your client can scan.",
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: Space.md),
              FilledButton(
                onPressed: () async {
                  final paymentDetails = data.obj('studio').obj('paymentDetails');
                  if (await showPaymentDetailsSheet(context, defaults: paymentDetails, submitLabel: 'Save & continue')) {
                    ref.invalidate(invoiceProjectProvider(project.str('id')));
                  }
                },
                child: const Text('Add payment details'),
              ),
            ]),
          ),
        ),
      PageSliver(
        top: Space.md,
        child: SectionCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            if (!_editing) ...[
              DropdownButtonFormField<String>(
                key: ValueKey('source-$_source-${splits.length}'),
                initialValue: _source,
                isExpanded: true,
                borderRadius: BorderRadius.circular(14),
                decoration: const InputDecoration(labelText: 'Bill for'),
                items: [
                  for (final s in splits)
                    DropdownMenuItem(
                      value: s.id,
                      enabled: s.remaining > 0,
                      child: Text(
                        '${s.label} · ${s.remaining > 0 ? Fmt.inr(s.remaining) : 'paid'}',
                        style: s.remaining > 0 ? null : TextStyle(color: theme.disabledColor),
                      ),
                    ),
                  const DropdownMenuItem(value: 'custom', child: Text('Custom amount')),
                ],
                onChanged: (v) {
                  if (v != null) _applySource(v, data);
                },
              ),
              const FieldGap(),
            ] else ...[
              Row(children: [
                Text('Type', style: theme.textTheme.bodySmall),
                const SizedBox(width: Space.sm),
                StatusPill(L.of(L.invoiceKindLabels, widget.invoice!.str('kind'))),
              ]),
              const FieldGap(),
            ],
            TextFormField(
              controller: _title,
              maxLength: 120,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Title', counterText: ''),
            ),
          ]),
        ),
      ),
      PageSliver(
        top: Space.lg,
        child: SectionCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Text('Items', style: theme.textTheme.titleSmall),
            const SizedBox(height: Space.md),
            for (var i = 0; i < _items.length; i++)
              Padding(
                key: _items[i].key,
                padding: const EdgeInsets.only(bottom: Space.sm),
                child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Expanded(
                    child: TextFormField(
                      controller: _items[i].description,
                      maxLength: 200,
                      maxLines: null,
                      textCapitalization: TextCapitalization.sentences,
                      decoration: const InputDecoration(labelText: 'Description', counterText: ''),
                    ),
                  ),
                  const SizedBox(width: Space.sm),
                  SizedBox(
                    width: 116,
                    child: TextFormField(
                      controller: _items[i].amount,
                      keyboardType: TextInputType.number,
                      inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
                      decoration: const InputDecoration(labelText: 'Amount', prefixText: '₹ '),
                      onChanged: (_) => _refresh(),
                    ),
                  ),
                  if (_items.length > 1)
                    IconButton(
                      tooltip: 'Remove item',
                      icon: const Icon(Icons.close_rounded),
                      onPressed: () {
                        final item = _items[i];
                        setState(() => _items.removeAt(i));
                        WidgetsBinding.instance.addPostFrameCallback((_) => item.dispose());
                      },
                    ),
                ]),
              ),
            if (_items.length < 30)
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton.icon(
                  onPressed: () => setState(() => _items.add(_Item())),
                  icon: const Icon(Icons.add_rounded),
                  label: const Text('Add item'),
                ),
              ),
          ]),
        ),
      ),
      PageSliver(
        top: Space.lg,
        child: SectionCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
            Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: AppTextField(
                  controller: _tax,
                  label: 'GST on top (%)',
                  keyboard: const TextInputType.numberWithOptions(decimal: true),
                  formatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]')), LengthLimitingTextInputFormatter(5)],
                ),
              ),
              const SizedBox(width: Space.md),
              Expanded(child: DayField(label: 'Due date', value: _dueDate, onChanged: (v) => setState(() => _dueDate = v))),
            ]),
            if (splitIndex >= 0 && projectTax > 0) ...[
              const SizedBox(height: Space.xs),
              Text('This instalment already includes ${_pct(projectTax)}% GST.', style: theme.textTheme.bodySmall),
            ],
            const FieldGap(),
            AppTextField(controller: _notes, label: 'Note to client (optional)', maxLines: 2, hint: 'Thank you for choosing us!'),
            const Divider(height: Space.xxl),
            AmountRow('Subtotal', _subtotal),
            if (_taxRate > 0) AmountRow('GST (${_pct(_taxRate)}%)', _total - _subtotal),
            AmountRow('Total', _total, strong: true),
          ]),
        ),
      ),
    ];
  }
}
