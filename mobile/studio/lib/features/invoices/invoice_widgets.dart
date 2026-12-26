import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/auth/session.dart';
import '../../core/labels.dart';
import 'invoice_editor_screen.dart';

/// Client page for an invoice (src/app/i/[token]).
String invoicePublicUrl(String token) => '${AppConfig.siteBase}/i/$token';

/// Server-rendered PDF (studio-public/invoices/:token/pdf).
String invoicePdfUrl(String token, {bool download = false}) =>
    '${AppConfig.apiBase}/api/studio-public/invoices/$token/pdf${download ? '?download=1' : ''}';

Tone invoiceTone(String displayStatus) => switch (displayStatus) {
      'draft' => Tone.neutral,
      'sent' => Tone.primary,
      'part_paid' => Tone.warning,
      'paid' => Tone.success,
      'overdue' => Tone.danger,
      _ => Tone.neutral,
    };

String _studioName(WidgetRef ref) {
  final session = ref.read(sessionProvider);
  return session is SignedIn ? (session.me.studioName ?? 'us') : 'us';
}

String _whatsappText(Json invoice, String studioName) {
  final due = invoice.dayKey('dueDate');
  return "Hi ${invoice.str('clientName')}, here's invoice ${invoice.str('displayNumber')} from $studioName for "
      "${invoice.str('title')}: ${Fmt.inr(invoice.number('balance'))}${due == null ? '' : ' due ${Fmt.day(due)}'}. "
      'View and pay by UPI: ${invoicePublicUrl(invoice.str('token'))}';
}

/// One invoice: number, client/project, status, money and its actions
/// (the web's InvoiceRow).
class InvoiceCard extends ConsumerWidget {
  const InvoiceCard({super.key, required this.invoice, required this.onChanged, this.projectName});

  final Json invoice;
  final String? projectName;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final inv = invoice;
    final theme = Theme.of(context);
    final display = inv.str('displayStatus');
    final status = inv.str('status');
    final balance = inv.number('balance');
    final paid = inv.number('paid');
    final due = inv.dayKey('dueDate');
    final canPay = balance > 0 && display != 'void';
    final detail = paid > 0 && balance > 0
        ? '${Fmt.inr(paid)} paid · ${Fmt.inr(balance)} due'
        : due != null && balance > 0
            ? 'Due ${Fmt.day(due)}'
            : null;
    return SectionCard(
      padding: const EdgeInsets.all(Space.md + 2),
      onTap: () => showInvoiceActions(context, ref, inv, onChanged: onChanged),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(
                '${inv.str('displayNumber')} · ${inv.str('title')}',
                style: theme.textTheme.titleSmall?.copyWith(
                  decoration: display == 'void' ? TextDecoration.lineThrough : null,
                ),
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
              ),
              const SizedBox(height: 2),
              Text(
                [inv.str('clientName'), ?projectName].join(' · '),
                style: theme.textTheme.bodySmall,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ]),
          ),
          const SizedBox(width: Space.sm),
          Text(Fmt.inr(inv.number('total')), style: theme.textTheme.titleMedium?.copyWith(fontWeight: FontWeight.w700)),
        ]),
        const SizedBox(height: Space.sm),
        Row(children: [
          StatusPill(L.of(L.invoiceStatusLabels, display), tone: invoiceTone(display)),
          if (detail != null) ...[
            const SizedBox(width: Space.sm),
            Expanded(child: Text(detail, style: theme.textTheme.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
          ] else
            const Spacer(),
        ]),
        const SizedBox(height: Space.md),
        Row(children: [
          Expanded(
            child: Wrap(spacing: Space.sm, runSpacing: Space.xs, children: [
          if (canPay && status != 'draft')
            OutlinedButton.icon(
              style: OutlinedButton.styleFrom(
                foregroundColor: AppColors.success,
                side: const BorderSide(color: Color(0xFF6EE7B7)),
                visualDensity: VisualDensity.compact,
              ),
              onPressed: () async {
                if (await showRecordInvoicePaymentSheet(context, inv)) onChanged();
              },
              icon: const Icon(Icons.check_rounded, size: 18),
              label: const Text('Mark paid'),
            ),
          if (status == 'draft')
            FilledButton.icon(
              style: FilledButton.styleFrom(visualDensity: VisualDensity.compact),
              onPressed: () => sendInvoice(context, ref, inv, onChanged: onChanged),
              icon: const Icon(Icons.send_rounded, size: 16),
              label: const Text('Send'),
            ),
          if (status != 'draft' && display != 'void')
            TextButton.icon(
              style: TextButton.styleFrom(visualDensity: VisualDensity.compact),
              onPressed: () => showShareInvoiceSheet(context, ref, inv),
              icon: const Icon(Icons.ios_share_rounded, size: 18),
              label: const Text('Share'),
            ),
            ]),
          ),
          IconButton(
            tooltip: 'More',
            icon: const Icon(Icons.more_horiz_rounded),
            onPressed: () => showInvoiceActions(context, ref, inv, onChanged: onChanged),
          ),
        ]),
      ]),
    );
  }
}

/// Draft -> sent (emails the client when they have an email), then share.
Future<void> sendInvoice(BuildContext context, WidgetRef ref, Json invoice, {required VoidCallback onChanged}) async {
  Json? updated;
  final ok = await runAction(
    context,
    () async => updated = await ref.read(apiProvider).patch('/studio/invoices/${invoice.str('id')}/status', {'status': 'sent'}),
    success: invoice.strOrNull('clientEmail') != null ? 'Invoice sent by email' : 'Invoice marked as sent',
  );
  if (!ok) return;
  onChanged();
  if (context.mounted) await showShareInvoiceSheet(context, ref, updated ?? invoice);
}

/// Everything in the web row's "…" menu.
Future<void> showInvoiceActions(BuildContext context, WidgetRef ref, Json invoice, {required VoidCallback onChanged}) {
  final inv = invoice;
  final id = inv.str('id');
  final status = inv.str('status');
  final payments = inv.list('payments');
  final noPayments = payments.isEmpty;
  final api = ref.read(apiProvider);
  final token = inv.str('token');
  final canPay = inv.number('balance') > 0 && inv.str('displayStatus') != 'void';
  return showActionsSheet(context, title: '${inv.str('displayNumber')} · ${inv.str('title')}', actions: [
    if (status == 'draft') SheetAction(Icons.send_rounded, 'Send to client', () => sendInvoice(context, ref, inv, onChanged: onChanged)),
    if (canPay && status != 'draft')
      SheetAction(Icons.check_circle_outline_rounded, 'Mark paid', () async {
        if (await showRecordInvoicePaymentSheet(context, inv)) onChanged();
      }),
    if (status != 'draft') ...[
      SheetAction(Icons.chat_outlined, 'Share with client', () => showShareInvoiceSheet(context, ref, inv)),
      SheetAction(Icons.copy_rounded, 'Copy link', () => Contact.copy(context, invoicePublicUrl(token), 'Link copied')),
      SheetAction(Icons.open_in_new_rounded, 'Open client page', () => Contact.url(context, invoicePublicUrl(token))),
      SheetAction(Icons.download_rounded, 'Download PDF', () => Contact.url(context, invoicePdfUrl(token, download: true))),
    ],
    if (noPayments && status != 'void')
      SheetAction(Icons.edit_outlined, 'Edit invoice', () async {
        final saved = await Navigator.of(context).push<bool>(
          MaterialPageRoute(builder: (_) => InvoiceEditorScreen(invoice: inv)),
        );
        if (saved == true) onChanged();
      }),
    SheetAction(Icons.folder_open_rounded, 'Open project', () => context.push('/projects/${inv.str('projectId')}?tab=payments')),
    for (final p in payments)
      SheetAction(Icons.undo_rounded, 'Undo ${Fmt.inr(p.number('amount'))} (${Fmt.day(p.dayKey('date'))})', () async {
        final sure = await confirmSheet(
          context,
          title: 'Remove this payment?',
          message: '${Fmt.inr(p.number('amount'))} comes off the invoice and out of Finances.',
          confirmLabel: 'Remove',
          destructive: true,
        );
        if (sure && context.mounted &&
            await runAction(context, () => api.delete('/studio/invoices/$id/payments/${p.str('id')}'), success: 'Payment removed')) {
          onChanged();
        }
      }),
    if (noPayments && status != 'void')
      SheetAction(Icons.block_rounded, 'Cancel invoice', () async {
        final sure = await confirmSheet(
          context,
          title: 'Cancel ${inv.str('displayNumber')}?',
          message: 'It stays on record as cancelled and the client can no longer pay it.',
          confirmLabel: 'Cancel invoice',
          destructive: true,
        );
        if (sure && context.mounted &&
            await runAction(context, () => api.patch('/studio/invoices/$id/status', {'status': 'void'}), success: 'Invoice cancelled')) {
          onChanged();
        }
      }),
    if (noPayments)
      SheetAction(Icons.delete_outline_rounded, 'Delete', destructive: true, () async {
        final sure = await confirmSheet(
          context,
          title: 'Delete ${inv.str('displayNumber')}?',
          message: 'The client link stops working. This can\'t be undone.',
          confirmLabel: 'Delete',
          destructive: true,
        );
        if (sure && context.mounted && await runAction(context, () => api.delete('/studio/invoices/$id'), success: 'Invoice deleted')) {
          onChanged();
        }
      }),
  ]);
}

/// Link, WhatsApp, PDF (the web's ShareInvoiceDialog).
Future<void> showShareInvoiceSheet(BuildContext context, WidgetRef ref, Json invoice) {
  final url = invoicePublicUrl(invoice.str('token'));
  final text = _whatsappText(invoice, _studioName(ref));
  final phone = invoice.strOrNull('clientPhone');
  final email = invoice.strOrNull('clientEmail');
  return showAppSheet<void>(
    context,
    builder: (sheetContext) {
      final theme = Theme.of(sheetContext);
      return Padding(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Share ${invoice.str('displayNumber')}', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text(
            email != null
                ? "We've emailed it to $email. You can also send it on WhatsApp."
                : 'Send the link to your client. They can pay by UPI and download the PDF.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: Space.lg),
          Container(
            padding: const EdgeInsets.fromLTRB(Space.md, Space.xs, Space.xs, Space.xs),
            decoration: BoxDecoration(
              borderRadius: Radii.field,
              border: Border.all(color: theme.colorScheme.outline),
            ),
            child: Row(children: [
              Expanded(child: Text(url, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall)),
              TextButton.icon(
                onPressed: () => Contact.copy(sheetContext, url, 'Link copied'),
                icon: const Icon(Icons.copy_rounded, size: 18),
                label: const Text('Copy'),
              ),
            ]),
          ),
          const SizedBox(height: Space.md),
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: AppColors.whatsapp),
            onPressed: () => phone != null && PhoneNumber.normalize(phone) != null
                ? Contact.whatsapp(sheetContext, phone, text: text)
                : Contact.url(sheetContext, 'https://wa.me/?text=${Uri.encodeComponent(text)}'),
            icon: const Icon(Icons.chat_rounded, size: 18),
            label: const Text('Send on WhatsApp'),
          ),
          const SizedBox(height: Space.sm),
          Row(children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => Contact.url(sheetContext, invoicePdfUrl(invoice.str('token'))),
                icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
                label: const Text('View PDF'),
              ),
            ),
            const SizedBox(width: Space.sm),
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => SharePlus.instance.share(ShareParams(text: text)),
                icon: const Icon(Icons.ios_share_rounded, size: 18),
                label: const Text('More apps'),
              ),
            ),
          ]),
        ]),
      );
    },
  );
}

/// "Mark paid": POST /studio/invoices/:id/payments. Part payments add up.
Future<bool> showRecordInvoicePaymentSheet(BuildContext context, Json invoice) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _RecordPaymentForm(invoice: invoice));
  return saved ?? false;
}

class _RecordPaymentForm extends ConsumerStatefulWidget {
  const _RecordPaymentForm({required this.invoice});

  final Json invoice;

  @override
  ConsumerState<_RecordPaymentForm> createState() => _RecordPaymentFormState();
}

class _RecordPaymentFormState extends ConsumerState<_RecordPaymentForm> {
  late final int _balance = widget.invoice.integer('balance');
  late final _amount = TextEditingController(text: '$_balance');
  late final _reference = TextEditingController(text: widget.invoice.objOrNull('clientClaim')?.str('reference') ?? '');
  String _date = Fmt.todayKey();
  String _mode = 'upi';

  @override
  void initState() {
    super.initState();
    _amount.addListener(() {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _amount.dispose();
    _reference.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final value = int.tryParse(_amount.text.trim()) ?? 0;
    final full = value >= _balance;
    final inv = widget.invoice;
    return FormSheet(
      title: 'Mark ${inv.str('displayNumber')} paid',
      subtitle:
          "${Fmt.inr(_balance)} due from ${inv.str('clientName')}. Part payments add up until it's fully paid. This also adds the payment to Finances.",
      submitLabel: full ? 'Mark fully paid' : 'Record part payment',
      onSubmit: () async {
        if (value <= 0) throw ApiException('Enter the amount received');
        if (value > _balance) throw ApiException('Only ${Fmt.inr(_balance)} is due on this invoice.');
        await ref.read(apiProvider).post('/studio/invoices/${inv.str('id')}/payments', {
          'amount': value,
          'date': _date,
          'mode': _mode,
          'reference': textOrNull(_reference),
        });
        if (context.mounted) {
          HapticFeedback.lightImpact();
          toast(context, full ? 'Marked paid. Receipt emailed to the client.' : '${Fmt.inr(value)} recorded');
        }
      },
      children: [
        AppTextField.money(_amount, 'Amount received', required: true),
        const FieldGap(),
        Row(children: [
          Expanded(
            child: DayField(
              label: 'Received on',
              value: _date,
              clearable: false,
              onChanged: (v) => setState(() => _date = v ?? _date),
            ),
          ),
          const SizedBox(width: Space.md),
          Expanded(
            child: LabelDropdown(
              label: 'Paid via',
              labels: L.paymentModeLabels,
              value: _mode,
              onChanged: (v) => setState(() => _mode = v ?? _mode),
            ),
          ),
        ]),
        const FieldGap(),
        AppTextField(controller: _reference, label: 'UTR / reference (optional)', capitalization: TextCapitalization.characters),
      ],
    );
  }
}

/// "Client says it's paid" banner with a Confirm button.
class ClientClaimBanner extends StatelessWidget {
  const ClientClaimBanner({super.key, required this.invoice, required this.onChanged});

  final Json invoice;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final claim = invoice.obj('clientClaim');
    final ref = claim.strOrNull('reference');
    final note = claim.strOrNull('note');
    final theme = Theme.of(context);
    const ink = Color(0xFF78350F);
    return SectionCard(
      color: AppColors.warningSoft,
      borderColor: const Color(0xFFFDE68A),
      padding: const EdgeInsets.all(Space.md + 2),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          const Icon(Icons.verified_outlined, size: 20, color: AppColors.warning),
          const SizedBox(width: Space.sm),
          Expanded(
            child: Text(
              '${invoice.str('clientName')} says ${invoice.str('displayNumber')} is paid${ref == null ? '' : ' · ref $ref'}. Check your account, then confirm.',
              style: theme.textTheme.bodyMedium?.copyWith(color: ink),
            ),
          ),
        ]),
        if (note != null) ...[
          const SizedBox(height: Space.xs),
          Padding(
            padding: const EdgeInsets.only(left: 28),
            child: Text('“$note”', style: theme.textTheme.bodySmall?.copyWith(color: ink)),
          ),
        ],
        const SizedBox(height: Space.sm),
        Align(
          alignment: Alignment.centerRight,
          child: FilledButton(
            onPressed: () async {
              if (await showRecordInvoicePaymentSheet(context, invoice)) onChanged();
            },
            child: const Text('Confirm payment'),
          ),
        ),
      ]),
    );
  }
}
