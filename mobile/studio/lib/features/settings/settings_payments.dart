import 'dart:convert';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';
import 'settings_common.dart';

final _upiPattern = RegExp(r'^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$');
final _gstPattern = RegExp(r'^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$');

/// "INV" + 13 -> "INV-0013" (src/lib/studio.ts formatInvoiceNumber).
String formatInvoiceNumber(String prefix, int number) {
  final padded = number.toString().padLeft(4, '0');
  return prefix.isEmpty ? padded : '$prefix-$padded';
}

/// src/lib/studio.ts describeSplitDue.
String describeSplitDue(Json split) {
  final due = split.str('due');
  final days = split.integer('days');
  if (due == 'custom') return 'custom date, set per project';
  if (days == 0) return 'on the first event day';
  return '$days day${days == 1 ? '' : 's'} $due first event day';
}

String _percentText(num value) => value == value.roundToDouble() ? value.toInt().toString() : value.toString();

/// Settings -> Payment & invoice (PaymentInvoiceSettings).
class PaymentsTab extends ConsumerWidget {
  const PaymentsTab({
    super.key,
    required this.splits,
    required this.modes,
    required this.invoice,
    required this.quoteSettings,
    required this.studioName,
  });

  final List<Json> splits;
  final List<String> modes;
  final Json invoice;
  final Json quoteSettings;
  final String studioName;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        _GetPaid(invoice: invoice, studioName: studioName),
        const SizedBox(height: Space.md),
        _SplitEditor(splits: splits, modes: modes),
        const SizedBox(height: Space.md),
        _ModesEditor(modes: modes, splits: splits),
        const SizedBox(height: Space.md),
        _InvoiceEditor(invoice: invoice, splits: splits),
        const SizedBox(height: Space.md),
        _QuoteDefaults(settings: quoteSettings),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Get paid (PaymentDetailsForm)
// ---------------------------------------------------------------------------

class _GetPaid extends StatelessWidget {
  const _GetPaid({required this.invoice, required this.studioName});

  final Json invoice;
  final String studioName;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final upiId = invoice.strOrNull('upiId');
    final qr = invoice.strOrNull('upiQrUrl');
    final bank = invoice.strOrNull('bankDetails');
    final ready = upiId != null || qr != null || bank != null;
    return SettingsBlock(
      title: ready ? 'Get paid' : 'Get paid · set this up first',
      description: ready
          ? 'Your UPI ID, QR and bank details, shown on every invoice.'
          : 'Add your UPI ID, QR or bank details so clients can pay your invoices.',
      borderColor: ready ? null : const Color(0xFFFCD34D),
      children: [
        if (ready) ...[
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                _Item(label: 'UPI ID', value: upiId ?? '—'),
                _Item(label: 'Name on UPI', value: invoice.strOrNull('upiName') ?? studioName),
                _Item(label: 'Bank details', value: bank ?? '—'),
              ]),
            ),
            if (qr != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(Radii.sm),
                child: CachedNetworkImage(imageUrl: qr, width: 84, height: 84, fit: BoxFit.cover),
              ),
          ]),
          const SizedBox(height: Space.sm),
        ],
        Text('Shown on every invoice and its PDF. Money goes straight to you; P4U never touches it.', style: theme.textTheme.bodySmall),
        const SizedBox(height: Space.md),
        Align(
          alignment: Alignment.centerLeft,
          child: (ready ? OutlinedButton.icon : FilledButton.icon)(
            onPressed: () => showAppSheet<bool>(
              context,
              builder: (_) => _PaymentDetailsSheet(invoice: invoice, studioName: studioName),
            ),
            icon: Icon(ready ? Icons.edit_outlined : Icons.add_rounded),
            label: Text(ready ? 'Edit payment details' : 'Add payment details'),
          ),
        ),
      ],
    );
  }
}

class _PaymentDetailsSheet extends ConsumerStatefulWidget {
  const _PaymentDetailsSheet({required this.invoice, required this.studioName});

  final Json invoice;
  final String studioName;

  @override
  ConsumerState<_PaymentDetailsSheet> createState() => _PaymentDetailsSheetState();
}

class _PaymentDetailsSheetState extends ConsumerState<_PaymentDetailsSheet> {
  late final _upi = TextEditingController(text: widget.invoice.str('upiId'));
  late final _name = TextEditingController(text: widget.invoice.str('upiName'));
  late final _bank = TextEditingController(text: widget.invoice.str('bankDetails'));
  late String? _qr = widget.invoice.strOrNull('upiQrUrl');
  bool _uploading = false;

  @override
  void dispose() {
    _upi.dispose();
    _name.dispose();
    _bank.dispose();
    super.dispose();
  }

  Future<void> _upload() async {
    setState(() => _uploading = true);
    try {
      final url = await pickAndUploadImage(ref, uploadKind: 'studioPaymentQr');
      if (url != null && mounted) setState(() => _qr = url);
    } catch (error) {
      if (mounted) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return FormSheet(
      title: 'Get paid',
      subtitle: 'Shown on every invoice and its PDF. Money goes straight to you; P4U never touches it.',
      submitLabel: 'Save payment details',
      onSubmit: () async {
        if (_uploading) throw ApiException('Wait for the QR to finish uploading.');
        final upi = _upi.text.trim();
        if (upi.isNotEmpty && !_upiPattern.hasMatch(upi)) {
          throw ApiException('Check the UPI ID, e.g. name@okhdfcbank');
        }
        if (upi.isEmpty && _qr == null && _bank.text.trim().isEmpty) {
          throw ApiException('Add a UPI ID, a QR code or bank details.');
        }
        await ref.read(apiProvider).put('/studio/payment-details', {
          'upiId': upi,
          'upiName': _name.text.trim(),
          'upiQrUrl': _qr ?? '',
          'bankDetails': _bank.text.trim(),
        });
        ref.invalidate(settingsProvider);
      },
      children: [
        AppTextField(
          controller: _upi,
          label: 'UPI ID',
          hint: 'yourstudio@okhdfcbank',
          capitalization: TextCapitalization.none,
          keyboard: TextInputType.emailAddress,
          validator: (v) => (v ?? '').trim().isNotEmpty && !_upiPattern.hasMatch(v!.trim()) ? "That doesn't look like a UPI ID (name@bank)." : null,
        ),
        Padding(
          padding: const EdgeInsets.only(top: 4, left: 4),
          child: Text('Clients scan a QR with the exact amount filled in.', style: theme.textTheme.bodySmall),
        ),
        const FieldGap(),
        AppTextField(controller: _name, label: 'Name on UPI', hint: widget.studioName, capitalization: TextCapitalization.words, formatters: [LengthLimitingTextInputFormatter(80)]),
        const FieldGap(),
        Container(
          padding: const EdgeInsets.all(Space.md),
          decoration: BoxDecoration(borderRadius: Radii.field, border: Border.all(color: theme.colorScheme.outline)),
          child: Row(children: [
            if (_qr != null)
              ClipRRect(
                borderRadius: BorderRadius.circular(Radii.sm),
                child: CachedNetworkImage(imageUrl: _qr!, width: 72, height: 72, fit: BoxFit.cover),
              )
            else
              Container(
                width: 72,
                height: 72,
                decoration: BoxDecoration(color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.5), borderRadius: BorderRadius.circular(Radii.sm)),
                child: Icon(Icons.qr_code_2_rounded, color: theme.colorScheme.onSurfaceVariant),
              ),
            const SizedBox(width: Space.md),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(
                  _qr != null
                      ? 'Your own QR is shown on invoices.'
                      : _upi.text.trim().isNotEmpty
                          ? 'A QR is made from your UPI ID.'
                          : 'Add a UPI ID or upload your QR',
                  style: theme.textTheme.bodySmall,
                ),
                Wrap(spacing: Space.xs, children: [
                  TextButton.icon(
                    onPressed: _uploading ? null : _upload,
                    icon: _uploading
                        ? const SizedBox.square(dimension: 14, child: CircularProgressIndicator(strokeWidth: 2))
                        : const Icon(Icons.upload_rounded, size: 18),
                    label: Text(_qr != null ? 'Change QR' : 'Upload my QR'),
                  ),
                  if (_qr != null)
                    TextButton.icon(
                      style: TextButton.styleFrom(foregroundColor: AppColors.danger),
                      onPressed: () => setState(() => _qr = null),
                      icon: const Icon(Icons.delete_outline_rounded, size: 18),
                      label: const Text('Remove'),
                    ),
                ]),
              ]),
            ),
          ]),
        ),
        const FieldGap(),
        AppTextField(
          controller: _bank,
          label: 'Bank details (optional)',
          maxLines: 3,
          hint: 'Bank name · Account number · IFSC\nAccount holder name',
          formatters: [LengthLimitingTextInputFormatter(500)],
        ),
      ],
    );
  }
}

// ---------------------------------------------------------------------------
// Payment split
// ---------------------------------------------------------------------------

class _SplitEditor extends ConsumerStatefulWidget {
  const _SplitEditor({required this.splits, required this.modes});

  final List<Json> splits;
  final List<String> modes;

  @override
  ConsumerState<_SplitEditor> createState() => _SplitEditorState();
}

class _SplitEditorState extends ConsumerState<_SplitEditor> {
  late List<Json> _splits = copyList(widget.splits);
  bool _saving = false;

  double get _total => (_splits.fold<double>(0, (sum, s) => sum + s.number('percent')) * 100).roundToDouble() / 100;
  bool get _dirty => jsonEncode(_splits) != jsonEncode(widget.splits);
  bool get _ok => _splits.isEmpty || _total == 100;

  Future<void> _edit(Json? split) async {
    final draft = split ??
        <String, dynamic>{
          'id': newLocalId(),
          'label': 'Instalment ${_splits.length + 1}',
          'percent': ((100 - _total).clamp(0, 100) * 100).roundToDouble() / 100,
          'due': 'after',
          'days': 0,
        };
    await showAppSheet<bool>(
      context,
      builder: (_) => _SplitSheet(
        split: draft,
        isNew: split == null,
        onDone: (updated) => setState(() {
          final index = _splits.indexWhere((s) => s.str('id') == updated.str('id'));
          _splits = index < 0 ? [..._splits, updated] : ([..._splits]..[index] = updated);
        }),
      ),
    );
  }

  Future<void> _save() async {
    if (_splits.any((s) => s.str('label').trim().isEmpty)) {
      toast(context, 'Give every split a name.', error: true);
      return;
    }
    setState(() => _saving = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/payment-settings', {'splits': _splits, 'modes': widget.modes}),
      success: 'Payment split saved',
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) ref.invalidate(settingsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SettingsBlock(
      title: 'Payment split',
      description: "Default instalments used to create a project's payment schedule.",
      children: [
        for (final s in _splits)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.sm),
            child: SectionCard(
              padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
              onTap: () => _edit(s),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(s.str('label').isEmpty ? 'Untitled split' : s.str('label'), style: theme.textTheme.titleSmall),
                    Text(
                      s.str('due') == 'custom' ? 'Set manually per project' : describeSplitDue(s),
                      style: theme.textTheme.bodySmall,
                    ),
                  ]),
                ),
                Text('${_percentText(s.number('percent'))}%', style: theme.textTheme.titleMedium),
                IconButton(
                  tooltip: 'Delete',
                  icon: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                  onPressed: () => setState(() => _splits = _splits.where((x) => x.str('id') != s.str('id')).toList()),
                ),
              ]),
            ),
          ),
        Row(children: [
          OutlinedButton.icon(
            onPressed: _splits.length >= 12 ? null : () => _edit(null),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add split'),
          ),
          const Spacer(),
          Text(
            'Total: ${_percentText(_total)}%${_ok ? '' : ' (must be 100%)'}',
            style: theme.textTheme.titleSmall?.copyWith(color: _ok ? AppColors.success : AppColors.danger),
          ),
        ]),
        const SizedBox(height: Space.md),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton(
            onPressed: !_dirty || !_ok || _saving ? null : _save,
            child: _saving
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white))
                : Text(_dirty ? 'Save payment split' : 'Saved'),
          ),
        ),
      ],
    );
  }
}

class _SplitSheet extends StatefulWidget {
  const _SplitSheet({required this.split, required this.isNew, required this.onDone});

  final Json split;
  final bool isNew;
  final ValueChanged<Json> onDone;

  @override
  State<_SplitSheet> createState() => _SplitSheetState();
}

class _SplitSheetState extends State<_SplitSheet> {
  late final _label = TextEditingController(text: widget.split.str('label'));
  late final _percent = TextEditingController(text: _percentText(widget.split.number('percent')));
  late final _days = TextEditingController(text: '${widget.split.integer('days')}');
  late String _due = widget.split.str('due', 'after');

  @override
  void dispose() {
    _label.dispose();
    _percent.dispose();
    _days.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: widget.isNew ? 'Add split' : 'Edit split',
        subtitle: 'Changes are saved when you tap “Save payment split”.',
        submitLabel: 'Done',
        onSubmit: () async {
          final percent = double.tryParse(_percent.text.trim()) ?? 0;
          widget.onDone({
            'id': widget.split.str('id'),
            'label': _label.text.trim(),
            'percent': percent.clamp(0, 100),
            'due': _due,
            'days': _due == 'custom' ? 0 : (int.tryParse(_days.text.trim()) ?? 0).clamp(0, 730),
          });
        },
        children: [
          AppTextField(controller: _label, label: 'Split name', required: true, hint: 'e.g. Advance', formatters: [LengthLimitingTextInputFormatter(120)]),
          const FieldGap(),
          AppTextField(
            controller: _percent,
            label: '% of total',
            keyboard: const TextInputType.numberWithOptions(decimal: true),
            formatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]')), LengthLimitingTextInputFormatter(5)],
            validator: (v) {
              final n = double.tryParse((v ?? '').trim());
              if (n == null) return 'Enter a percent';
              if (n < 0 || n > 100) return 'Between 0 and 100';
              return null;
            },
          ),
          const FieldGap(),
          LabelDropdown(
            label: 'Payment due',
            labels: const {'before': 'Before', 'after': 'After', 'custom': 'Custom date'},
            value: _due,
            onChanged: (v) => setState(() => _due = v ?? _due),
          ),
          if (_due != 'custom') ...[
            const FieldGap(),
            AppTextField(
              controller: _days,
              label: 'Days',
              keyboard: TextInputType.number,
              formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(3)],
              hint: '0',
            ),
            Padding(
              padding: const EdgeInsets.only(top: 4, left: 4),
              child: Text('$_due first event day', style: Theme.of(context).textTheme.bodySmall),
            ),
          ] else
            Padding(
              padding: const EdgeInsets.only(top: 4, left: 4),
              child: Text('Set manually per project', style: Theme.of(context).textTheme.bodySmall),
            ),
        ],
      );
}

// ---------------------------------------------------------------------------
// Payment modes
// ---------------------------------------------------------------------------

class _ModesEditor extends ConsumerStatefulWidget {
  const _ModesEditor({required this.modes, required this.splits});

  final List<String> modes;
  final List<Json> splits;

  @override
  ConsumerState<_ModesEditor> createState() => _ModesEditorState();
}

class _ModesEditorState extends ConsumerState<_ModesEditor> {
  bool _editing = false;
  late List<String> _modes = [...widget.modes];
  bool _saving = false;

  Future<void> _save() async {
    setState(() => _saving = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/payment-settings', {'splits': widget.splits, 'modes': _modes}),
      success: 'Payment modes saved',
    );
    if (!mounted) return;
    setState(() {
      _saving = false;
      if (ok) _editing = false;
    });
    if (ok) ref.invalidate(settingsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SettingsBlock(
      title: 'Payment modes',
      description: 'Options shown in the “Paid via” dropdown when recording a payment.',
      children: _editing
          ? [
              Wrap(
                spacing: Space.sm,
                runSpacing: Space.sm,
                children: [
                  for (final e in L.paymentModeLabels.entries)
                    FilterChip(
                      label: Text(e.value),
                      selected: _modes.contains(e.key),
                      onSelected: (on) => setState(() => _modes = on ? [..._modes, e.key] : _modes.where((m) => m != e.key).toList()),
                    ),
                ],
              ),
              const SizedBox(height: Space.sm),
              Text('Only the modes you pick show up when recording a payment. Payments already recorded keep their mode.', style: theme.textTheme.bodySmall),
              const SizedBox(height: Space.md),
              Row(mainAxisAlignment: MainAxisAlignment.end, children: [
                OutlinedButton(onPressed: () => setState(() => _editing = false), child: const Text('Cancel')),
                const SizedBox(width: Space.sm),
                FilledButton(onPressed: _modes.isEmpty || _saving ? null : _save, child: const Text('Save modes')),
              ]),
            ]
          : [
              ChipWrap([for (final m in widget.modes) L.of(L.paymentModeLabels, m)]),
              const SizedBox(height: Space.md),
              Align(
                alignment: Alignment.centerLeft,
                child: OutlinedButton.icon(
                  onPressed: () => setState(() {
                    _modes = [...widget.modes];
                    _editing = true;
                  }),
                  icon: const Icon(Icons.edit_outlined, size: 18),
                  label: const Text('Edit payment modes'),
                ),
              ),
            ],
    );
  }
}

// ---------------------------------------------------------------------------
// Invoice settings
// ---------------------------------------------------------------------------

class _InvoiceEditor extends StatelessWidget {
  const _InvoiceEditor({required this.invoice, required this.splits});

  final Json invoice;
  final List<Json> splits;

  @override
  Widget build(BuildContext context) {
    return SettingsBlock(
      title: 'Invoice settings',
      description: 'Numbering, GST, due dates and notes on invoices and receipts.',
      trailing: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
        onPressed: () => showAppSheet<bool>(context, builder: (_) => _InvoiceSheet(invoice: invoice)),
        icon: const Icon(Icons.edit_outlined, size: 16),
        label: const Text('Edit'),
      ),
      children: [
        _Item(label: 'Next invoice number', value: formatInvoiceNumber(invoice.str('prefix'), invoice.integer('nextNumber', 1))),
        const _Item(label: 'Receipt numbering', value: 'REC-DDMMYYYY-### · automatic, resets daily'),
        _Item(label: 'Terms', value: invoice.strOrNull('terms') ?? '—'),
        _Item(label: 'Due in', value: L.of(L.invoiceDueLabels, invoice.str('dueIn'))),
        _Item(label: 'GST number', value: invoice.strOrNull('gstNumber') ?? 'Not registered'),
        _Item(label: 'Notes', value: invoice.strOrNull('notes') ?? '—'),
        _Item(
          label: 'Payment terms · synced with payment split',
          value: splits.isEmpty
              ? '—'
              : splits.map((s) => '${s.str('label')} — ${_percentText(s.number('percent'))}% (${describeSplitDue(s)})').join('\n'),
        ),
        _Item(label: 'Amount in words', value: invoice.flag('showAmountInWords') ? 'Shown on invoice' : 'Hidden'),
      ],
    );
  }
}

class _InvoiceSheet extends ConsumerStatefulWidget {
  const _InvoiceSheet({required this.invoice});

  final Json invoice;

  @override
  ConsumerState<_InvoiceSheet> createState() => _InvoiceSheetState();
}

class _InvoiceSheetState extends ConsumerState<_InvoiceSheet> {
  late final _prefix = TextEditingController(text: widget.invoice.str('prefix'));
  late final _next = TextEditingController(text: '${widget.invoice.integer('nextNumber', 1)}');
  late final _terms = TextEditingController(text: widget.invoice.str('terms'));
  late final _gst = TextEditingController(text: widget.invoice.str('gstNumber'));
  late final _notes = TextEditingController(text: widget.invoice.str('notes'));
  late String _due = widget.invoice.str('dueIn', 'on_receipt');
  late bool _words = widget.invoice.flag('showAmountInWords');

  @override
  void initState() {
    super.initState();
    _prefix.addListener(() => setState(() {}));
    _next.addListener(() => setState(() {}));
  }

  @override
  void dispose() {
    for (final c in [_prefix, _next, _terms, _gst, _notes]) {
      c.dispose();
    }
    super.dispose();
  }

  int get _nextNumber => (int.tryParse(_next.text.trim()) ?? 1).clamp(1, 9999999);

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Invoice settings',
        submitLabel: 'Save invoice settings',
        onSubmit: () async {
          final gst = _gst.text.trim().toUpperCase();
          if (gst.isNotEmpty && !_gstPattern.hasMatch(gst)) throw ApiException('Enter a valid 15-character GSTIN');
          String? orNull(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();
          final inv = widget.invoice;
          await ref.read(apiProvider).put('/studio/invoice-settings', {
            'prefix': _prefix.text.trim(),
            'nextNumber': _nextNumber,
            'terms': orNull(_terms),
            'dueIn': _due,
            'gstNumber': gst,
            'bankDetails': inv.strOrNull('bankDetails'),
            'notes': orNull(_notes),
            'showAmountInWords': _words,
            'upiId': inv.strOrNull('upiId'),
            'upiName': inv.strOrNull('upiName'),
            'upiQrUrl': inv.strOrNull('upiQrUrl'),
          });
          ref.invalidate(settingsProvider);
        },
        children: [
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: AppTextField(
                controller: _prefix,
                label: 'Invoice prefix',
                hint: 'INV',
                capitalization: TextCapitalization.characters,
                formatters: [FilteringTextInputFormatter.allow(RegExp(r'[A-Za-z0-9/_-]')), LengthLimitingTextInputFormatter(20)],
              ),
            ),
            const SizedBox(width: Space.md),
            Expanded(
              child: AppTextField(
                controller: _next,
                label: 'Next invoice number',
                keyboard: TextInputType.number,
                formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(7)],
              ),
            ),
          ]),
          Padding(
            padding: const EdgeInsets.only(top: 4, left: 4),
            child: Text('Next invoice: ${formatInvoiceNumber(_prefix.text.trim(), _nextNumber)}', style: Theme.of(context).textTheme.bodySmall),
          ),
          const FieldGap(),
          AppTextField(controller: _terms, label: 'Terms', formatters: [LengthLimitingTextInputFormatter(300)]),
          const FieldGap(),
          LabelDropdown(label: 'Due in', labels: L.invoiceDueLabels, value: _due, onChanged: (v) => setState(() => _due = v ?? _due)),
          const FieldGap(),
          AppTextField(
            controller: _gst,
            label: 'GST number (GSTIN)',
            hint: '27ABCDE1234F1Z5',
            capitalization: TextCapitalization.characters,
            formatters: [FilteringTextInputFormatter.allow(RegExp(r'[0-9A-Za-z]')), LengthLimitingTextInputFormatter(15)],
          ),
          Padding(
            padding: const EdgeInsets.only(top: 4, left: 4),
            child: Text('Leave empty if not registered.', style: Theme.of(context).textTheme.bodySmall),
          ),
          const FieldGap(),
          AppTextField(
            controller: _notes,
            label: 'Notes',
            maxLines: 2,
            hint: 'Website, phone, anything to print at the bottom',
            formatters: [LengthLimitingTextInputFormatter(500)],
          ),
          SwitchRow(title: 'Show the amount in words on invoices', value: _words, onChanged: (v) => setState(() => _words = v)),
          Text('Payment terms on invoices come from your payment split above.', style: Theme.of(context).textTheme.bodySmall),
        ],
      );
}

// ---------------------------------------------------------------------------
// Quotation defaults (QuoteSettingsForm)
// ---------------------------------------------------------------------------

class _QuoteDefaults extends StatelessWidget {
  const _QuoteDefaults({required this.settings});

  final Json settings;

  @override
  Widget build(BuildContext context) {
    final rates = settings.list('rateCard');
    final theme = Theme.of(context);
    return SettingsBlock(
      title: 'Quotation defaults',
      description: 'Validity, tax, payment policy and your rate card for quotations.',
      trailing: OutlinedButton.icon(
        style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
        onPressed: () => showAppSheet<bool>(context, builder: (_) => _QuoteSheet(settings: settings)),
        icon: const Icon(Icons.edit_outlined, size: 16),
        label: const Text('Edit'),
      ),
      children: [
        const SectionHeader('Rate card'),
        if (rates.isEmpty)
          Text('e.g. Candid photographer · per day, Cinematographer, Drone, Premium album (40 sheets)…', style: theme.textTheme.bodySmall)
        else
          for (final r in rates)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 3),
              child: Row(children: [
                Expanded(child: Text(r.str('name'), style: theme.textTheme.bodyMedium)),
                Text(Fmt.inr(r.numOrNull('unitPrice')), style: theme.textTheme.titleSmall),
              ]),
            ),
        const SizedBox(height: Space.md),
        _Item(label: 'Valid for', value: Fmt.plural(settings.integer('validDays', 15), 'day')),
        _Item(label: 'GST', value: '${_percentText(settings.number('taxPercent'))}%'),
        _Item(label: 'Payment policy', value: settings.strOrNull('paymentPolicy') ?? '—'),
        _Item(label: 'Terms & conditions', value: settings.strOrNull('terms') ?? '—'),
      ],
    );
  }
}

class _QuoteSheet extends ConsumerStatefulWidget {
  const _QuoteSheet({required this.settings});

  final Json settings;

  @override
  ConsumerState<_QuoteSheet> createState() => _QuoteSheetState();
}

class _QuoteSheetState extends ConsumerState<_QuoteSheet> {
  late final _valid = TextEditingController(text: '${widget.settings.integer('validDays', 15)}');
  late final _tax = TextEditingController(text: _percentText(widget.settings.number('taxPercent')));
  late final _policy = TextEditingController(text: widget.settings.str('paymentPolicy'));
  late final _terms = TextEditingController(text: widget.settings.str('terms'));
  late List<({String key, String name, int price})> _rates = [
    for (final r in widget.settings.list('rateCard')) (key: r.str('id', newLocalId()), name: r.str('name'), price: r.integer('unitPrice')),
  ];

  @override
  void dispose() {
    for (final c in [_valid, _tax, _policy, _terms]) {
      c.dispose();
    }
    super.dispose();
  }

  void _setRate(String key, {String? name, int? price}) => setState(() {
        _rates = [
          for (final r in _rates) r.key == key ? (key: r.key, name: name ?? r.name, price: price ?? r.price) : r,
        ];
      });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return FormSheet(
      title: 'Rates & defaults',
      submitLabel: 'Save rates & defaults',
      onSubmit: () async {
        String? orNull(TextEditingController c) => c.text.trim().isEmpty ? null : c.text.trim();
        final valid = (int.tryParse(_valid.text.trim()) ?? 15).clamp(1, 365);
        final tax = (double.tryParse(_tax.text.trim()) ?? 0).clamp(0, 28);
        await ref.read(apiProvider).patch('/studio/quotations/settings', {
          'validDays': valid,
          'taxPercent': tax,
          'paymentPolicy': orNull(_policy),
          'terms': orNull(_terms),
          'rateCard': [
            for (final r in _rates)
              if (r.name.trim().isNotEmpty) {'name': r.name.trim(), 'unitPrice': r.price},
          ],
        });
        ref.invalidate(settingsProvider);
      },
      children: [
        Text('Your standard services and prices. One click adds them to a quotation.', style: theme.textTheme.bodySmall),
        const SizedBox(height: Space.md),
        for (final r in _rates)
          Padding(
            key: ValueKey(r.key),
            padding: const EdgeInsets.only(bottom: Space.sm),
            child: Row(children: [
              Expanded(
                flex: 3,
                child: DraftField(
                  initial: r.name,
                  label: 'Service',
                  hint: 'Candid photographer – per day',
                  maxLength: 120,
                  dense: true,
                  onChanged: (v) => _setRate(r.key, name: v),
                ),
              ),
              const SizedBox(width: Space.sm),
              Expanded(
                flex: 2,
                child: DraftField(
                  initial: r.price == 0 ? '' : '${r.price}',
                  label: 'Price',
                  prefix: '₹ ',
                  numeric: true,
                  maxLength: 10,
                  dense: true,
                  onChanged: (v) => _setRate(r.key, price: digitsOrNull(v) ?? 0),
                ),
              ),
              IconButton(
                tooltip: 'Remove service',
                icon: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                onPressed: () => setState(() => _rates = _rates.where((x) => x.key != r.key).toList()),
              ),
            ]),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: _rates.length >= 60 ? null : () => setState(() => _rates = [..._rates, (key: newLocalId(), name: '', price: 0)]),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add service'),
          ),
        ),
        const SizedBox(height: Space.lg),
        Row(children: [
          Expanded(
            child: AppTextField(
              controller: _valid,
              label: 'Valid for (days)',
              keyboard: TextInputType.number,
              formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(3)],
              validator: (v) {
                final n = int.tryParse((v ?? '').trim());
                return n == null || n < 1 || n > 365 ? '1 to 365' : null;
              },
            ),
          ),
          const SizedBox(width: Space.md),
          Expanded(
            child: AppTextField(
              controller: _tax,
              label: 'GST (%)',
              keyboard: const TextInputType.numberWithOptions(decimal: true),
              formatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]')), LengthLimitingTextInputFormatter(5)],
              validator: (v) {
                final n = double.tryParse((v ?? '').trim().isEmpty ? '0' : v!.trim());
                return n == null || n < 0 || n > 28 ? '0 to 28' : null;
              },
            ),
          ),
        ]),
        const FieldGap(),
        AppTextField(controller: _policy, label: 'Payment policy', maxLines: 3, formatters: [LengthLimitingTextInputFormatter(2000)]),
        const FieldGap(),
        AppTextField(
          controller: _terms,
          label: 'Terms & conditions',
          maxLines: 5,
          hint: 'Delivery timelines, travel outside city, raw files policy…',
          formatters: [LengthLimitingTextInputFormatter(4000)],
        ),
        const SizedBox(height: Space.sm),
        Text('Clients see only the final line items, totals, payment policy and terms. Never your internal notes.', style: theme.textTheme.bodySmall),
      ],
    );
  }
}

class _Item extends StatelessWidget {
  const _Item({required this.label, required this.value});

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.sm),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text(label, style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
        const SizedBox(height: 2),
        Text(value, style: theme.textTheme.bodyMedium),
      ]),
    );
  }
}
