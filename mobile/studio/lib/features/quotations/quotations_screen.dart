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
import '../notifications/notifications.dart';
import 'quote_common.dart';

/// GET /mobile/quotations: { quotations, totals: { awaitingCount, awaitingTotal, count } }
final quotationsProvider = FutureProvider.autoDispose.family<Json, int>(
  (ref, limit) => ref.watch(apiProvider).get('/mobile/quotations', query: {'limit': limit}),
);

/// GET /mobile/quote-settings: { settings, templates, packages }
final quoteSettingsProvider = FutureProvider.autoDispose<Json>(
  (ref) => ref.watch(apiProvider).get('/mobile/quote-settings'),
);

enum _Tab { quotations, rates }

class QuotationsScreen extends ConsumerStatefulWidget {
  const QuotationsScreen({super.key, this.initialTab});

  /// 'rates' opens Rates & defaults.
  final String? initialTab;

  @override
  ConsumerState<QuotationsScreen> createState() => _QuotationsScreenState();
}

class _QuotationsScreenState extends ConsumerState<QuotationsScreen> {
  late _Tab _tab = widget.initialTab == 'rates' ? _Tab.rates : _Tab.quotations;
  int _limit = 30;

  void _reload() {
    ref.invalidate(quotationsProvider);
    ref.invalidate(quoteSettingsProvider);
  }

  Future<void> _newQuotation() async {
    await context.push('/quotations/new');
    if (mounted) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(quotationsProvider(_limit));
    final totals = data.value?.obj('totals');
    return AppPage(
      title: 'Quotations',
      subtitle: totals == null
          ? null
          : '${totals.integer('awaitingCount')} awaiting a reply · ${Fmt.inr(totals.number('awaitingTotal'))} on the table',
      actions: const [NotificationBell()],
      header: PinnedBar(
        child: ChipsBar<_Tab>(
          options: [
            ChipOption(_Tab.quotations, 'Quotations', count: totals?.integer('count')),
            const ChipOption(_Tab.rates, 'Rates & defaults'),
          ],
          selected: _tab,
          onSelected: (t) => setState(() => _tab = t),
        ),
      ),
      floatingActionButton: _tab == _Tab.quotations
          ? FloatingActionButton.extended(
              onPressed: _newQuotation,
              icon: const Icon(Icons.add_rounded),
              label: const Text('New quotation'),
            )
          : null,
      onRefresh: () async => _reload(),
      slivers: _tab == _Tab.quotations ? _listSlivers(data) : _ratesSlivers(),
    );
  }

  List<Widget> _listSlivers(AsyncValue<Json> data) => asyncSlivers(data, onRetry: _reload, (json) {
        final quotations = json.list('quotations');
        if (quotations.isEmpty) {
          return [
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.request_quote_rounded,
                title: 'No quotations yet',
                message: 'Build one from your rate card in a minute. Your client gets a link to accept or ask for changes from their phone.',
                action: Column(mainAxisSize: MainAxisSize.min, children: [
                  FilledButton.icon(onPressed: _newQuotation, icon: const Icon(Icons.add_rounded), label: const Text('New quotation')),
                  const SizedBox(height: Space.sm),
                  OutlinedButton(onPressed: () => setState(() => _tab = _Tab.rates), child: const Text('Set up your rate card')),
                ]),
              ),
            ),
          ];
        }
        return [
          PageList(
            itemCount: quotations.length,
            itemBuilder: (context, i) => QuotationCard(
              quotation: quotations[i],
              onTap: () async {
                await context.push('/quotations/${quotations[i].str('id')}');
                if (mounted) _reload();
              },
            ),
          ),
          LoadMoreSliver(visible: quotations.length >= _limit, onPressed: () => setState(() => _limit += 30)),
        ];
      });

  List<Widget> _ratesSlivers() {
    final settings = ref.watch(quoteSettingsProvider);
    return asyncSlivers(settings, onRetry: () => ref.invalidate(quoteSettingsProvider), (json) {
      return [
        PageSliver(
          top: Space.sm,
          child: QuoteRatesForm(
            settings: json.obj('settings'),
            onSaved: () => ref.invalidate(quoteSettingsProvider),
          ),
        ),
      ];
    });
  }
}

/// One quotation in the list (the web's table row).
class QuotationCard extends StatelessWidget {
  const QuotationCard({super.key, required this.quotation, required this.onTap});

  final Json quotation;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final q = quotation;
    final theme = Theme.of(context);
    final status = q.str('status');
    final validUntil = q.dayKey('validUntil');
    final expired = status == 'sent' && validUntil != null && validUntil.compareTo(Fmt.todayKey()) < 0;
    final event = q.dayKey('eventDate');
    return SectionCard(
      onTap: onTap,
      padding: const EdgeInsets.all(Space.md + 2),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Text(
            quoteNumber(q.integer('number')),
            style: theme.textTheme.bodySmall?.copyWith(fontFeatures: const [FontFeature.tabularFigures()], letterSpacing: 0.4),
          ),
          const Spacer(),
          StatusPill(L.of(L.quotationStatusLabels, status), tone: quotationTone(status)),
        ]),
        const SizedBox(height: Space.xs),
        Text(q.str('title'), style: theme.textTheme.titleSmall, maxLines: 2, overflow: TextOverflow.ellipsis),
        Text(
          [q.str('clientName'), if (event != null) Fmt.day(event)].join(' · '),
          style: theme.textTheme.bodySmall,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        const SizedBox(height: Space.sm),
        Row(crossAxisAlignment: CrossAxisAlignment.end, children: [
          Expanded(
            child: Text(
              validUntil == null ? '' : (expired ? 'Expired ${Fmt.day(validUntil)}' : 'Valid until ${Fmt.day(validUntil)}'),
              style: theme.textTheme.bodySmall?.copyWith(color: expired ? AppColors.danger : null),
            ),
          ),
          Text(
            Fmt.inr(quotationRecordTotals(q).total),
            style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700),
          ),
        ]),
      ]),
    );
  }
}

class _RateRow {
  _RateRow({String name = '', int price = 0})
      : key = UniqueKey(),
        name = TextEditingController(text: name),
        price = TextEditingController(text: price == 0 ? '' : '$price');

  final Key key;
  final TextEditingController name;
  final TextEditingController price;

  void dispose() {
    name.dispose();
    price.dispose();
  }
}

/// Rate card + defaults for new quotations (PATCH /studio/quotations/settings).
class QuoteRatesForm extends ConsumerStatefulWidget {
  const QuoteRatesForm({super.key, required this.settings, required this.onSaved});

  final Json settings;
  final VoidCallback onSaved;

  @override
  ConsumerState<QuoteRatesForm> createState() => _QuoteRatesFormState();
}

class _QuoteRatesFormState extends ConsumerState<QuoteRatesForm> {
  late final List<_RateRow> _rates = [
    for (final r in widget.settings.list('rateCard')) _RateRow(name: r.str('name'), price: r.integer('unitPrice')),
  ];
  late final _validDays = TextEditingController(text: '${widget.settings.integer('validDays', 15)}');
  late final _tax = TextEditingController(text: _num(widget.settings.number('taxPercent')));
  late final _policy = TextEditingController(text: widget.settings.str('paymentPolicy'));
  late final _terms = TextEditingController(text: widget.settings.str('terms'));
  bool _busy = false;

  static String _num(num v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();

  @override
  void dispose() {
    for (final r in _rates) {
      r.dispose();
    }
    _validDays.dispose();
    _tax.dispose();
    _policy.dispose();
    _terms.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    FocusScope.of(context).unfocus();
    final days = int.tryParse(_validDays.text.trim()) ?? 15;
    final tax = double.tryParse(_tax.text.trim()) ?? 0;
    setState(() => _busy = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).patch('/studio/quotations/settings', {
        'validDays': days.clamp(1, 365),
        'taxPercent': tax.clamp(0, 28),
        'paymentPolicy': textOrNull(_policy),
        'terms': textOrNull(_terms),
        'rateCard': [
          for (final r in _rates)
            if (r.name.text.trim().isNotEmpty) {'name': r.name.text.trim(), 'unitPrice': rupees(r.price.text)},
        ],
      }),
      success: 'Rates & defaults saved',
    );
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) widget.onSaved();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Rate card', style: theme.textTheme.titleSmall),
                Text('Your standard services and prices. One tap adds them to a quotation.', style: theme.textTheme.bodySmall),
              ]),
            ),
          ]),
          const SizedBox(height: Space.md),
          if (_rates.isEmpty)
            Container(
              padding: const EdgeInsets.all(Space.lg),
              decoration: BoxDecoration(
                borderRadius: Radii.field,
                border: Border.all(color: theme.colorScheme.outline),
              ),
              child: Text(
                'e.g. Candid photographer · per day, Cinematographer, Drone, Premium album (40 sheets)…',
                textAlign: TextAlign.center,
                style: theme.textTheme.bodySmall,
              ),
            ),
          for (var i = 0; i < _rates.length; i++)
            Padding(
              key: _rates[i].key,
              padding: const EdgeInsets.only(bottom: Space.sm),
              child: Row(children: [
                Expanded(
                  child: TextField(
                    controller: _rates[i].name,
                    maxLength: 120,
                    textCapitalization: TextCapitalization.sentences,
                    decoration: const InputDecoration(labelText: 'Service', counterText: ''),
                  ),
                ),
                const SizedBox(width: Space.sm),
                SizedBox(
                  width: 116,
                  child: TextField(
                    controller: _rates[i].price,
                    keyboardType: TextInputType.number,
                    inputFormatters: [FilteringTextInputFormatter.digitsOnly],
                    decoration: const InputDecoration(labelText: 'Price', prefixText: '₹ '),
                  ),
                ),
                IconButton(
                  tooltip: 'Remove service',
                  icon: const Icon(Icons.delete_outline_rounded),
                  onPressed: () {
                    final row = _rates[i];
                    setState(() => _rates.removeAt(i));
                    WidgetsBinding.instance.addPostFrameCallback((_) => row.dispose());
                  },
                ),
              ]),
            ),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton.icon(
              onPressed: _rates.length >= 60 ? null : () => setState(() => _rates.add(_RateRow())),
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add service'),
            ),
          ),
        ]),
      ),
      const SizedBox(height: Space.lg),
      SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Defaults for new quotations', style: theme.textTheme.titleSmall),
          const SizedBox(height: Space.md),
          Row(children: [
            Expanded(
              child: AppTextField(
                controller: _validDays,
                label: 'Valid for (days)',
                keyboard: TextInputType.number,
                formatters: [FilteringTextInputFormatter.digitsOnly],
              ),
            ),
            const SizedBox(width: Space.md),
            Expanded(
              child: AppTextField(
                controller: _tax,
                label: 'GST (%)',
                keyboard: const TextInputType.numberWithOptions(decimal: true),
              ),
            ),
          ]),
          const FieldGap(),
          AppTextField(controller: _policy, label: 'Payment policy', maxLines: 3),
          const FieldGap(),
          AppTextField(
            controller: _terms,
            label: 'Terms & conditions',
            maxLines: 5,
            hint: 'Delivery timelines, travel outside city, raw files policy…',
          ),
          const SizedBox(height: Space.md),
          Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Icon(Icons.lock_outline_rounded, size: 15, color: theme.colorScheme.onSurfaceVariant),
            const SizedBox(width: Space.sm),
            Expanded(
              child: Text(
                'Clients see only the final line items, totals, payment policy and terms. Never your internal notes.',
                style: theme.textTheme.bodySmall,
              ),
            ),
          ]),
          const SizedBox(height: Space.lg),
          FilledButton(
            onPressed: _busy ? null : _save,
            child: _busy
                ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white))
                : const Text('Save rates & defaults'),
          ),
        ]),
      ),
    ]);
  }
}
