import 'package:flutter/material.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/tokens.dart';

/// Subtotal, discount, GST on the discounted amount and total, in rupees.
/// Mirrors `quotationTotals` in src/lib/studio.ts.
({int subtotal, int discount, int tax, int total}) quotationTotals(
  Iterable<({int quantity, int unitPrice})> items, {
  required int discount,
  required num taxPercent,
}) {
  final subtotal = items.fold<int>(0, (sum, item) => sum + item.quantity * item.unitPrice);
  final cut = discount < subtotal ? discount : subtotal;
  final taxable = subtotal - cut;
  final tax = (taxable * taxPercent / 100).round();
  return (subtotal: subtotal, discount: cut, tax: tax, total: taxable + tax);
}

/// Totals for a quotation record from the API.
({int subtotal, int discount, int tax, int total}) quotationRecordTotals(Json quotation) => quotationTotals(
      quotation.list('items').map((item) => (quantity: item.integer('quantity', 1), unitPrice: item.integer('unitPrice'))),
      discount: quotation.integer('discount'),
      taxPercent: quotation.number('taxPercent'),
    );

/// `Q-0007`, like formatQuoteNumber on the web.
String quoteNumber(num number) => 'Q-${number.toInt().toString().padLeft(4, '0')}';

/// Client page for a sent quotation (src/app/q/[token]).
String quotePublicUrl(String token) => '${AppConfig.siteBase}/q/$token';

/// Server-rendered PDF (studio-public/quotes/:token/pdf). Drafts have none.
String quotePdfUrl(String token, {bool download = true}) =>
    '${AppConfig.apiBase}/api/studio-public/quotes/$token/pdf${download ? '?download=1' : ''}';

Tone quotationTone(String status) => switch (status) {
      'draft' => Tone.neutral,
      'sent' => Tone.primary,
      'accepted' => Tone.success,
      'changes_requested' => Tone.warning,
      'declined' => Tone.danger,
      'superseded' => Tone.neutral,
      _ => Tone.neutral,
    };

/// Whole rupees from a text field ("1,20,000" and "₹ 500" both work).
int rupees(String text) {
  final value = double.tryParse(text.replaceAll(RegExp(r'[,\s₹]'), ''));
  if (value == null || !value.isFinite || value < 0) return 0;
  return value.round();
}

/// Sticky bottom bar on long forms: a running total and the primary button.
class SaveBar extends StatelessWidget {
  const SaveBar({
    super.key,
    required this.label,
    required this.onPressed,
    this.busy = false,
    this.caption,
    this.value,
    this.secondary,
  });

  final String label;
  final VoidCallback? onPressed;
  final bool busy;

  /// Small label over [value], e.g. "Total".
  final String? caption;
  final String? value;

  /// Optional second button (e.g. "Save draft").
  final Widget? secondary;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surface,
      elevation: 0,
      child: DecoratedBox(
        decoration: BoxDecoration(
          border: Border(top: BorderSide(color: theme.colorScheme.outline.withValues(alpha: 0.7))),
        ),
        child: SafeArea(
          top: false,
          child: Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, Space.md, Space.page, Space.md),
            child: Row(children: [
              if (value != null)
                Expanded(
                  child: Column(
                    mainAxisSize: MainAxisSize.min,
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      if (caption != null) Text(caption!, style: theme.textTheme.bodySmall),
                      FittedBox(
                        fit: BoxFit.scaleDown,
                        alignment: Alignment.centerLeft,
                        child: Text(value!, style: theme.textTheme.titleLarge?.copyWith(fontWeight: FontWeight.w700)),
                      ),
                    ],
                  ),
                )
              else if (secondary == null)
                const Spacer(),
              if (secondary != null) ...[
                if (value == null) Expanded(child: secondary!) else secondary!,
                const SizedBox(width: Space.sm),
              ],
              ConstrainedBox(
                constraints: const BoxConstraints(minWidth: 140),
                child: FilledButton(
                  onPressed: busy ? null : onPressed,
                  child: busy
                      ? const SizedBox.square(
                          dimension: 20,
                          child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
                        )
                      : Text(label),
                ),
              ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Label / value line inside a totals card.
class AmountRow extends StatelessWidget {
  const AmountRow(this.label, this.amount, {super.key, this.strong = false, this.color, this.prefix = ''});

  final String label;
  final num amount;
  final bool strong;
  final Color? color;
  final String prefix;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final style = strong
        ? theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700, color: color)
        : theme.textTheme.bodyMedium?.copyWith(color: color);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(children: [
        Expanded(
          child: Text(
            label,
            style: strong ? style : theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
        ),
        Text('$prefix${Fmt.inr(amount)}', style: style),
      ]),
    );
  }
}
