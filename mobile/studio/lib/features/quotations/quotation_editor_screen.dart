import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';
import 'quote_common.dart';

typedef _SeedKey = ({String? id, String? enquiryId});

/// Everything the builder starts from: quote settings/templates/packages,
/// the quotation being edited, and the enquiry a new quote is for.
final _seedProvider = FutureProvider.autoDispose.family<Json, _SeedKey>((ref, key) async {
  final api = ref.watch(apiProvider);
  final results = await Future.wait<Json>([
    api.get('/mobile/quote-settings'),
    if (key.id != null) api.get('/mobile/quotations/${key.id}') else Future.value(<String, dynamic>{}),
    if (key.enquiryId != null)
      api.get('/mobile/enquiries/${key.enquiryId}').catchError((_) => <String, dynamic>{})
    else
      Future.value(<String, dynamic>{}),
  ]);
  return {
    'settings': results[0],
    'quotation': results[1]['quotation'],
    'enquiry': results[2]['enquiry'],
  };
});

/// Create (POST /studio/quotations) or edit (PATCH /studio/quotations/:id)
/// a quotation: the web's QuotationBuilder as one long page with a Save bar.
class QuotationEditorScreen extends ConsumerWidget {
  const QuotationEditorScreen({super.key, this.id, this.enquiryId});

  /// Quotation to edit; null for a new one.
  final String? id;

  /// New quote for this enquiry: prefills the client and shoot.
  final String? enquiryId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final key = (id: id, enquiryId: id == null ? enquiryId : null);
    final seed = ref.watch(_seedProvider(key));
    if (seed.hasValue) {
      return _Builder(seed: seed.requireValue, id: id);
    }
    return AppPage(
      title: id == null ? 'New quotation' : 'Edit quotation',
      slivers: asyncSlivers(seed, onRetry: () => ref.invalidate(_seedProvider(key)), (_) => const []),
    );
  }
}

class _Line {
  _Line({String description = '', int quantity = 1, int unitPrice = 0})
      : key = UniqueKey(),
        description = TextEditingController(text: description),
        quantity = TextEditingController(text: '$quantity'),
        price = TextEditingController(text: unitPrice == 0 ? '' : '$unitPrice');

  final Key key;
  final TextEditingController description;
  final TextEditingController quantity;
  final TextEditingController price;

  int get qty {
    final v = int.tryParse(quantity.text.trim()) ?? 1;
    return v < 1 ? 1 : (v > 1000 ? 1000 : v);
  }

  int get unitPrice => rupees(price.text);

  bool get isBlank => description.text.trim().isEmpty && unitPrice == 0;

  void dispose() {
    description.dispose();
    quantity.dispose();
    price.dispose();
  }
}

class _Builder extends ConsumerStatefulWidget {
  const _Builder({required this.seed, required this.id});

  final Json seed;
  final String? id;

  @override
  ConsumerState<_Builder> createState() => _BuilderState();
}

class _BuilderState extends ConsumerState<_Builder> {
  final _formKey = GlobalKey<FormState>();
  late final Json _settings = widget.seed.obj('settings').obj('settings');
  late final List<Json> _templates = widget.seed.obj('settings').list('templates');
  late final List<Json> _packages = widget.seed.obj('settings').list('packages');
  late final Json? _quotation = widget.seed.objOrNull('quotation');
  late final Json? _enquiry = widget.seed.objOrNull('enquiry');

  late final TextEditingController _title;
  late final TextEditingController _clientName;
  late final TextEditingController _phone;
  late final TextEditingController _email;
  late final TextEditingController _venue;
  late final TextEditingController _discount;
  late final TextEditingController _tax;
  late final TextEditingController _policy;
  late final TextEditingController _terms;
  late String _shootType;
  String? _eventDate;
  late String _validUntil;
  final List<_Line> _lines = [];
  bool _busy = false;

  bool get _editing => _quotation != null;

  @override
  void initState() {
    super.initState();
    final q = _quotation;
    final e = _enquiry;
    if (q != null) {
      _title = TextEditingController(text: q.str('title'));
      _clientName = TextEditingController(text: q.str('clientName'));
      _phone = TextEditingController(text: q.str('clientPhone'));
      _email = TextEditingController(text: q.str('clientEmail'));
      _venue = TextEditingController(text: q.str('venue'));
      _shootType = q.str('shootType', 'wedding');
      _eventDate = q.dayKey('eventDate');
      _validUntil = q.dayKey('validUntil') ?? Fmt.addDays(Fmt.todayKey(), _settings.integer('validDays', 15));
      _discount = TextEditingController(text: q.integer('discount') == 0 ? '' : '${q.integer('discount')}');
      _tax = TextEditingController(text: _num(q.number('taxPercent')));
      _policy = TextEditingController(text: q.str('paymentPolicy'));
      _terms = TextEditingController(text: q.str('terms'));
      _lines.addAll([
        for (final item in q.list('items'))
          _Line(description: item.str('description'), quantity: item.integer('quantity', 1), unitPrice: item.integer('unitPrice')),
      ]);
    } else {
      final contact = e?.str('contact') ?? '';
      _title = TextEditingController(text: e == null ? '' : '${e.str('name')} – photography');
      _clientName = TextEditingController(text: e?.str('name') ?? '');
      _phone = TextEditingController(text: contact.length <= 30 ? contact : '');
      _email = TextEditingController(text: e?.str('email') ?? '');
      _venue = TextEditingController(text: e?.str('venue') ?? '');
      _shootType = e?.strOrNull('shootType') ?? 'wedding';
      _eventDate = e?.dayKey('eventDate');
      _validUntil = Fmt.addDays(Fmt.todayKey(), _settings.integer('validDays', 15));
      _discount = TextEditingController();
      _tax = TextEditingController(text: _num(_settings.number('taxPercent')));
      _policy = TextEditingController(text: _settings.str('paymentPolicy'));
      _terms = TextEditingController(text: _settings.str('terms'));
    }
    if (!L.shootTypeLabels.containsKey(_shootType)) _shootType = 'wedding';
    if (_lines.isEmpty) _lines.add(_Line());
    _discount.addListener(_refresh);
  }

  static String _num(num v) => v == 0 ? '' : (v == v.roundToDouble() ? v.toInt().toString() : v.toString());

  @override
  void dispose() {
    for (final c in [_title, _clientName, _phone, _email, _venue, _discount, _tax, _policy, _terms]) {
      c.dispose();
    }
    for (final l in _lines) {
      l.dispose();
    }
    super.dispose();
  }

  double get _taxPercent {
    final v = double.tryParse(_tax.text.trim()) ?? 0;
    return v.clamp(0, 28).toDouble();
  }

  ({int subtotal, int discount, int tax, int total}) get _totals => quotationTotals(
        _lines.map((l) => (quantity: l.qty, unitPrice: l.unitPrice)),
        discount: rupees(_discount.text),
        taxPercent: _taxPercent,
      );

  void _refresh() {
    if (mounted) setState(() {});
  }

  void _addLine([String description = '', int unitPrice = 0]) {
    setState(() {
      // Fill the empty starter row instead of stacking a new one under it.
      final blank = description.isEmpty ? null : _lines.where((l) => l.isBlank).firstOrNull;
      if (blank != null) {
        blank.description.text = description;
        blank.price.text = unitPrice == 0 ? '' : '$unitPrice';
      } else if (_lines.length < 60) {
        _lines.add(_Line(description: description, unitPrice: unitPrice));
      }
    });
    HapticFeedback.selectionClick();
  }

  void _removeLine(int index) {
    final line = _lines[index];
    setState(() => _lines.removeAt(index));
    WidgetsBinding.instance.addPostFrameCallback((_) => line.dispose());
  }

  void _applyTemplate(Json template) {
    final old = List<_Line>.of(_lines);
    setState(() {
      _lines
        ..clear()
        ..addAll([
          for (final item in template.list('items'))
            _Line(description: item.str('description'), quantity: item.integer('quantity', 1), unitPrice: item.integer('unitPrice')),
        ]);
      if (_lines.isEmpty) _lines.add(_Line());
      final discount = template.integer('discount');
      _discount.text = discount == 0 ? '' : '$discount';
    });
    WidgetsBinding.instance.addPostFrameCallback((_) {
      for (final l in old) {
        l.dispose();
      }
    });
    toast(context, 'Started from ${template.str('name', 'template')}');
  }

  void _applyPackage(Json package) {
    final description = package.strOrNull('description');
    final name = package.str('name');
    final line = description == null ? name : '$name – $description';
    _addLine(line.length > 200 ? line.substring(0, 200) : line, package.integer('price'));
    toast(context, '${package.str('name')} added');
  }

  void _startFrom() {
    showActionsSheet(context, title: 'Start from', actions: [
      for (final t in _templates)
        SheetAction(
          Icons.bookmark_outline_rounded,
          '${t.str('name', 'Template')} · ${Fmt.inr(quotationRecordTotals({...t, 'taxPercent': 0}).total)}',
          () => _applyTemplate(t),
        ),
      for (final p in _packages)
        SheetAction(
          Icons.inventory_2_outlined,
          '${p.str('name')}${p.numOrNull('price') == null ? '' : ' · ${Fmt.inr(p.numOrNull('price'))}'}',
          () => _applyPackage(p),
        ),
    ]);
  }

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    // Fields scrolled far off screen aren't built, so check the musts here too.
    final missing = _title.text.trim().isEmpty
        ? 'Add a quotation title'
        : _clientName.text.trim().isEmpty
            ? 'Add the client name'
            : null;
    if (missing != null) {
      toast(context, missing, error: true);
      return;
    }
    if (!(_formKey.currentState?.validate() ?? false)) {
      toast(context, 'Fill in the highlighted fields', error: true);
      return;
    }
    final items = [
      for (final l in _lines)
        if (l.description.text.trim().isNotEmpty)
          {'description': l.description.text.trim(), 'quantity': l.qty, 'unitPrice': l.unitPrice},
    ];
    if (items.isEmpty) {
      toast(context, 'Add at least one line item', error: true);
      return;
    }
    final body = {
      'title': _title.text.trim(),
      'clientName': _clientName.text.trim(),
      'clientPhone': textOrNull(_phone),
      'clientEmail': textOrNull(_email),
      'shootType': _shootType,
      'eventDate': _eventDate,
      'venue': textOrNull(_venue),
      'enquiryId': _quotation?.strOrNull('enquiryId') ?? _enquiry?.strOrNull('id'),
      'items': items,
      'discount': rupees(_discount.text),
      'taxPercent': _taxPercent,
      'validUntil': _validUntil,
      'paymentPolicy': textOrNull(_policy),
      'terms': textOrNull(_terms),
    };
    setState(() => _busy = true);
    final api = ref.read(apiProvider);
    try {
      if (_editing) {
        await api.patch('/studio/quotations/${_quotation!.str('id')}', body);
        if (!mounted) return;
        HapticFeedback.lightImpact();
        toast(context, 'Quotation saved');
        Navigator.of(context).pop(true);
      } else {
        final res = await api.post('/studio/quotations', body);
        if (!mounted) return;
        HapticFeedback.lightImpact();
        toast(context, 'Quotation created');
        final id = res.strOrNull('id');
        if (id != null) {
          context.pushReplacement('/quotations/$id');
        } else {
          Navigator.of(context).pop(true);
        }
      }
    } catch (error) {
      if (!mounted) return;
      setState(() => _busy = false);
      toast(context, ApiException.from(error).message, error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final totals = _totals;
    final rateCard = _settings.list('rateCard');
    final e = _enquiry;
    return Form(
      key: _formKey,
      child: AppPage(
        title: _editing ? 'Edit ${quoteNumber(_quotation!.integer('number'))}' : 'New quotation',
        subtitle: _editing
            ? null
            : e != null
                ? "For ${e.str('name')}'s enquiry"
                : "Saved as a draft. Share it when you're ready.",
        bottomBar: SaveBar(
          caption: 'Total',
          value: Fmt.inr(totals.total),
          label: _editing ? 'Save changes' : 'Create quotation',
          busy: _busy,
          onPressed: _save,
        ),
        slivers: [
          // Client & shoot
          PageSliver(
            top: Space.sm,
            child: SectionCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('Client & shoot', style: theme.textTheme.titleSmall),
                const SizedBox(height: Space.md),
                AppTextField(controller: _title, label: 'Quotation title', required: true, hint: 'Priya & Rohan wedding coverage'),
                const FieldGap(),
                AppTextField(controller: _clientName, label: 'Client name', required: true, capitalization: TextCapitalization.words),
                const FieldGap(),
                AppTextField(controller: _phone, label: 'Phone', keyboard: TextInputType.phone),
                const FieldGap(),
                AppTextField(
                  controller: _email,
                  label: 'Email',
                  keyboard: TextInputType.emailAddress,
                  capitalization: TextCapitalization.none,
                  validator: (v) {
                    final value = (v ?? '').trim();
                    if (value.isEmpty) return null;
                    return RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(value) ? null : 'Enter a valid email';
                  },
                ),
                const FieldGap(),
                LabelDropdown(
                  label: 'Shoot type',
                  labels: L.shootTypeLabels,
                  value: _shootType,
                  onChanged: (v) => setState(() => _shootType = v ?? _shootType),
                ),
                const FieldGap(),
                DayField(label: 'Event date', value: _eventDate, onChanged: (v) => setState(() => _eventDate = v)),
                const FieldGap(),
                AppTextField(controller: _venue, label: 'Venue'),
              ]),
            ),
          ),

          // Line items
          PageSliver(
            top: Space.lg,
            child: SectionCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Row(children: [
                  Expanded(child: Text("What's included", style: theme.textTheme.titleSmall)),
                  if (_templates.isNotEmpty || _packages.isNotEmpty)
                    TextButton.icon(
                      onPressed: _startFrom,
                      icon: const Icon(Icons.auto_awesome_motion_rounded, size: 18),
                      label: const Text('Start from'),
                    ),
                ]),
                if (rateCard.isNotEmpty) ...[
                  const SizedBox(height: Space.xs),
                  Text('Quick add', style: theme.textTheme.bodySmall),
                  const SizedBox(height: Space.xs),
                  Wrap(spacing: 6, runSpacing: 6, children: [
                    for (final rate in rateCard)
                      ActionChip(
                        label: Text(rate.str('name')),
                        onPressed: () => _addLine(rate.str('name'), rate.integer('unitPrice')),
                      ),
                  ]),
                ],
                const SizedBox(height: Space.md),
                for (var i = 0; i < _lines.length; i++) _lineEditor(i),
                Align(
                  alignment: Alignment.centerLeft,
                  child: TextButton.icon(
                    onPressed: _lines.length >= 60 ? null : () => _addLine(),
                    icon: const Icon(Icons.add_rounded),
                    label: const Text('Add line'),
                  ),
                ),
              ]),
            ),
          ),

          // Summary
          PageSliver(
            top: Space.lg,
            child: SectionCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('Summary', style: theme.textTheme.titleSmall),
                const SizedBox(height: Space.sm),
                AmountRow('Subtotal', totals.subtotal),
                const SizedBox(height: Space.sm),
                Row(children: [
                  Expanded(child: AppTextField.money(_discount, 'Discount')),
                  const SizedBox(width: Space.md),
                  Expanded(
                    child: TextFormField(
                      controller: _tax,
                      keyboardType: const TextInputType.numberWithOptions(decimal: true),
                      inputFormatters: [FilteringTextInputFormatter.allow(RegExp(r'[\d.]'))],
                      decoration: const InputDecoration(labelText: 'GST (%)', hintText: '0'),
                      onChanged: (_) => _refresh(),
                      validator: (v) => (double.tryParse((v ?? '').trim()) ?? 0) > 28 ? 'Max 28%' : null,
                    ),
                  ),
                ]),
                const SizedBox(height: Space.sm),
                if (totals.discount > 0) AmountRow('Discount', totals.discount, prefix: '− '),
                if (totals.tax > 0) AmountRow('GST', totals.tax),
                const Divider(height: Space.xl),
                AmountRow('Total', totals.total, strong: true),
                const SizedBox(height: Space.md),
                DayField(
                  label: 'Valid until',
                  value: _validUntil,
                  clearable: false,
                  onChanged: (v) => setState(() => _validUntil = v ?? _validUntil),
                ),
              ]),
            ),
          ),

          // Shown to the client
          PageSliver(
            top: Space.lg,
            child: SectionCard(
              child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                Text('Shown to the client', style: theme.textTheme.titleSmall),
                const SizedBox(height: Space.md),
                AppTextField(controller: _policy, label: 'Payment policy', maxLines: 3),
                const FieldGap(),
                AppTextField(controller: _terms, label: 'Terms & conditions', maxLines: 4),
              ]),
            ),
          ),
        ],
      ),
    );
  }

  Widget _lineEditor(int i) {
    final line = _lines[i];
    final theme = Theme.of(context);
    return Container(
      key: line.key,
      margin: const EdgeInsets.only(bottom: Space.sm),
      padding: const EdgeInsets.fromLTRB(Space.md, Space.md, Space.xs, Space.sm),
      decoration: BoxDecoration(
        borderRadius: Radii.field,
        border: Border.all(color: theme.colorScheme.outline.withValues(alpha: 0.7)),
      ),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: TextFormField(
              controller: line.description,
              maxLength: 200,
              maxLines: null,
              textCapitalization: TextCapitalization.sentences,
              decoration: const InputDecoration(labelText: 'Item', hintText: 'Candid photography – wedding day', counterText: ''),
              onChanged: (_) => _refresh(),
            ),
          ),
          IconButton(
            tooltip: 'Remove line',
            icon: const Icon(Icons.delete_outline_rounded),
            onPressed: _lines.length == 1 ? null : () => _removeLine(i),
          ),
        ]),
        const SizedBox(height: Space.sm),
        Row(children: [
          SizedBox(
            width: 76,
            child: TextFormField(
              controller: line.quantity,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'Qty'),
              onChanged: (_) => _refresh(),
            ),
          ),
          const SizedBox(width: Space.sm),
          Expanded(
            child: TextFormField(
              controller: line.price,
              keyboardType: TextInputType.number,
              inputFormatters: [FilteringTextInputFormatter.digitsOnly],
              decoration: const InputDecoration(labelText: 'Rate', prefixText: '₹ ', hintText: '0'),
              onChanged: (_) => _refresh(),
            ),
          ),
          const SizedBox(width: Space.md),
          ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 84),
            child: Padding(
              padding: const EdgeInsets.only(right: Space.md),
              child: Text(
                Fmt.inr(line.qty * line.unitPrice),
                textAlign: TextAlign.right,
                style: theme.textTheme.titleSmall,
              ),
            ),
          ),
        ]),
      ]),
    );
  }
}
