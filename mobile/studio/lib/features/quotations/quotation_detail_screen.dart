import 'package:flutter/material.dart';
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
import 'package:share_plus/share_plus.dart';

import '../../core/labels.dart';
import 'quotation_editor_screen.dart';
import 'quotations_screen.dart';
import 'quote_common.dart';

/// GET /mobile/quotations/:id: { quotation, studioName, settings }
final quotationProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, id) => ref.watch(apiProvider).get('/mobile/quotations/$id'),
);

/// Statuses the studio can pick; "superseded" is set by sending a revision.
final _manualStatuses = {
  for (final e in L.quotationStatusLabels.entries)
    if (e.key != 'superseded') e.key: e.value,
};

class QuotationDetailScreen extends ConsumerWidget {
  const QuotationDetailScreen({super.key, required this.id});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(quotationProvider(id));
    final q = data.value?.obj('quotation');
    void reload() {
      ref.invalidate(quotationProvider(id));
      ref.invalidate(quotationsProvider);
    }

    Future<void> edit() async {
      final saved = await Navigator.of(context).push<bool>(
        MaterialPageRoute(builder: (_) => QuotationEditorScreen(id: id)),
      );
      if (saved == true) reload();
    }

    return AppPage(
      title: q == null ? 'Quotation' : quoteNumber(q.integer('number')),
      onRefresh: () async => reload(),
      actions: [
        if (q != null) ...[
          IconButton(tooltip: 'Edit', icon: const Icon(Icons.edit_outlined), onPressed: edit),
          IconButton(
            tooltip: 'More',
            icon: const Icon(Icons.more_vert_rounded),
            onPressed: () => showActionsSheet(context, actions: [
              SheetAction(Icons.edit_outlined, 'Edit quotation', edit),
              if (q.str('status') != 'draft') ...[
                SheetAction(Icons.picture_as_pdf_outlined, 'Download PDF', () => Contact.url(context, quotePdfUrl(q.str('token')))),
                SheetAction(Icons.open_in_new_rounded, 'Open client page', () => Contact.url(context, quotePublicUrl(q.str('token')))),
              ],
              SheetAction(Icons.delete_outline_rounded, 'Delete quotation', destructive: true, () => _delete(context, ref, id)),
            ]),
          ),
        ],
      ],
      slivers: asyncSlivers(data, onRetry: reload, (json) {
        final q = json.obj('quotation');
        return [
          PageSliver(top: Space.sm, child: _Header(quotation: q)),
          PageSliver(top: Space.lg, child: _ShareCard(quotation: q, studioName: json.str('studioName'), onChanged: reload)),
          PageSliver(top: Space.lg, child: _ActionsCard(quotation: q, onChanged: reload)),
          if (q.strOrNull('clientMessage') != null) PageSliver(top: Space.lg, child: _ClientSays(quotation: q)),
          PageSliver(top: Space.lg, child: _Breakdown(quotation: q, onEdit: edit)),
          if (q.strOrNull('paymentPolicy') != null || q.strOrNull('terms') != null)
            PageSliver(top: Space.lg, child: _Policies(quotation: q)),
        ];
      }),
    );
  }
}

Future<void> _delete(BuildContext context, WidgetRef ref, String id) async {
  final sure = await confirmSheet(
    context,
    title: 'Delete this quotation?',
    message: 'The client link stops working. A project created from it stays.',
    confirmLabel: 'Delete',
    destructive: true,
  );
  if (!sure || !context.mounted) return;
  final ok = await runAction(context, () => ref.read(apiProvider).delete('/studio/quotations/$id'), success: 'Quotation deleted');
  if (ok) {
    ref.invalidate(quotationsProvider);
    if (context.mounted) Navigator.of(context).pop(true);
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.quotation});

  final Json quotation;

  @override
  Widget build(BuildContext context) {
    final q = quotation;
    final theme = Theme.of(context);
    final status = q.str('status');
    final totals = quotationRecordTotals(q);
    final validUntil = q.dayKey('validUntil');
    final expired = status == 'sent' && validUntil != null && validUntil.compareTo(Fmt.todayKey()) < 0;
    final phone = q.strOrNull('clientPhone');
    final email = q.strOrNull('clientEmail');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          StatusPill(L.of(L.quotationStatusLabels, status), tone: quotationTone(status)),
          if ((q.numOrNull('revision') ?? 1) > 1) ...[
            const SizedBox(width: Space.sm),
            StatusPill('Revision ${q.integer('revision')}', icon: Icons.history_rounded),
          ],
        ]),
        const SizedBox(height: Space.sm),
        Text(q.str('title'), style: theme.textTheme.titleLarge),
        const SizedBox(height: 2),
        Text('For ${q.str('clientName')}', style: theme.textTheme.bodyMedium),
        const SizedBox(height: Space.md),
        Text(Fmt.inr(totals.total), style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w700)),
        const SizedBox(height: Space.sm),
        InfoRow(icon: Icons.photo_camera_outlined, text: L.of(L.shootTypeLabels, q.str('shootType'))),
        if (q.dayKey('eventDate') != null) InfoRow(icon: Icons.event_outlined, text: Fmt.day(q.dayKey('eventDate'), style: DayStyle.long)),
        if (q.strOrNull('venue') != null) InfoRow(icon: Icons.place_outlined, text: q.str('venue')),
        if (validUntil != null)
          InfoRow(
            icon: Icons.timer_outlined,
            text: expired ? 'Expired on ${Fmt.day(validUntil)}' : 'Valid until ${Fmt.day(validUntil)}',
          ),
        if (phone != null || email != null) ...[
          const SizedBox(height: Space.sm),
          Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
            if (phone != null && PhoneNumber.normalize(phone) != null) ...[
              OutlinedButton.icon(onPressed: () => Contact.call(context, phone), icon: const Icon(Icons.call_rounded, size: 18), label: const Text('Call')),
            ],
            if (email != null)
              OutlinedButton.icon(onPressed: () => Contact.email(context, email), icon: const Icon(Icons.mail_outline_rounded, size: 18), label: const Text('Email')),
          ]),
        ],
      ]),
    );
  }
}

class _ShareCard extends ConsumerWidget {
  const _ShareCard({required this.quotation, required this.studioName, required this.onChanged});

  final Json quotation;
  final String studioName;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final q = quotation;
    final theme = Theme.of(context);
    final draft = q.str('status') == 'draft';
    final url = quotePublicUrl(q.str('token'));
    final message = "Hi ${q.str('clientName')}, here's your quotation from $studioName: $url";
    final phone = q.strOrNull('clientPhone');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Share with client', style: theme.textTheme.titleSmall),
        const SizedBox(height: Space.sm),
        if (draft) ...[
          Text('Mark it as sent to get a link your client can open, accept or comment on.', style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.md),
          FilledButton.icon(
            onPressed: () async {
              if (await runAction(
                context,
                () => ref.read(apiProvider).patch('/studio/quotations/${q.str('id')}/status', {'status': 'sent'}),
                success: 'Marked as sent. Share the link.',
              )) {
                onChanged();
              }
            },
            icon: const Icon(Icons.send_rounded, size: 18),
            label: const Text('Mark as sent'),
          ),
        ] else ...[
          Material(
            color: theme.colorScheme.surfaceContainerHighest.withValues(alpha: 0.5),
            borderRadius: Radii.field,
            child: InkWell(
              borderRadius: Radii.field,
              onTap: () => Contact.url(context, url),
              child: Padding(
                padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.md),
                child: Row(children: [
                  Expanded(child: Text(url, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall)),
                  const SizedBox(width: Space.sm),
                  Icon(Icons.open_in_new_rounded, size: 18, color: theme.colorScheme.primary),
                ]),
              ),
            ),
          ),
          const SizedBox(height: Space.md),
          Row(children: [
            Expanded(
              child: OutlinedButton.icon(
                onPressed: () => Contact.copy(context, url, 'Link copied'),
                icon: const Icon(Icons.copy_rounded, size: 18),
                label: const Text('Copy link'),
              ),
            ),
            const SizedBox(width: Space.sm),
            Expanded(
              child: FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: AppColors.whatsapp),
                onPressed: () => phone != null && PhoneNumber.normalize(phone) != null
                    ? Contact.whatsapp(context, phone, text: message)
                    : Contact.url(context, 'https://wa.me/?text=${Uri.encodeComponent(message)}'),
                icon: const Icon(Icons.chat_rounded, size: 18),
                label: const Text('WhatsApp'),
              ),
            ),
          ]),
          const SizedBox(height: Space.sm),
          Row(children: [
            Expanded(
              child: TextButton.icon(
                onPressed: () => SharePlus.instance.share(ShareParams(text: message)),
                icon: const Icon(Icons.ios_share_rounded, size: 18),
                label: const Text('Share'),
              ),
            ),
            Expanded(
              child: TextButton.icon(
                onPressed: () => Contact.url(context, quotePdfUrl(q.str('token'))),
                icon: const Icon(Icons.picture_as_pdf_outlined, size: 18),
                label: const Text('Download PDF'),
              ),
            ),
          ]),
        ],
      ]),
    );
  }
}

class _ActionsCard extends ConsumerWidget {
  const _ActionsCard({required this.quotation, required this.onChanged});

  final Json quotation;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final q = quotation;
    final id = q.str('id');
    final status = q.str('status');
    final projectId = q.strOrNull('projectId');
    final api = ref.read(apiProvider);
    final theme = Theme.of(context);
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (status == 'superseded')
          Container(
            padding: const EdgeInsets.all(Space.md),
            decoration: BoxDecoration(color: Tone.neutral.bg, borderRadius: Radii.field),
            child: Text(
              'Replaced by a newer revision. The client can no longer accept this quote.',
              style: theme.textTheme.bodySmall,
            ),
          )
        else
          LabelDropdown(
            key: ValueKey('status-$status'),
            label: 'Status',
            labels: _manualStatuses,
            value: status,
            onChanged: (v) async {
              if (v == null || v == status) return;
              if (await runAction(
                context,
                () => api.patch('/studio/quotations/$id/status', {'status': v}),
                success: 'Status set to ${L.of(L.quotationStatusLabels, v)}',
              )) {
                onChanged();
              }
            },
          ),
        const SizedBox(height: Space.md),
        if (projectId != null)
          OutlinedButton.icon(
            onPressed: () => context.push('/projects/$projectId'),
            icon: const Icon(Icons.folder_open_rounded, size: 18),
            label: const Text('Open project'),
          )
        else if (status == 'accepted')
          FilledButton.icon(
            onPressed: () => _convert(context, ref),
            icon: const Icon(Icons.create_new_folder_outlined, size: 18),
            label: const Text('Create project'),
          )
        else
          OutlinedButton.icon(
            onPressed: () => _convert(context, ref),
            icon: const Icon(Icons.create_new_folder_outlined, size: 18),
            label: const Text('Create project'),
          ),
        const SizedBox(height: Space.xs),
        TextButton.icon(
          style: TextButton.styleFrom(foregroundColor: AppColors.danger),
          onPressed: () => _delete(context, ref, id),
          icon: const Icon(Icons.delete_outline_rounded, size: 18),
          label: const Text('Delete quotation'),
        ),
      ]),
    );
  }

  Future<void> _convert(BuildContext context, WidgetRef ref) async {
    String? projectId;
    final ok = await runAction(
      context,
      () async {
        final res = await ref.read(apiProvider).post('/studio/quotations/${quotation.str('id')}/convert');
        projectId = res.strOrNull('projectId');
      },
      success: 'Project created from quotation',
    );
    if (!ok) return;
    onChanged();
    if (projectId != null && context.mounted) context.push('/projects/$projectId');
  }
}

class _ClientSays extends StatelessWidget {
  const _ClientSays({required this.quotation});

  final Json quotation;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final at = quotation.date('respondedAt');
    return SectionCard(
      color: AppColors.warningSoft,
      borderColor: const Color(0xFFFDE68A),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          const Icon(Icons.format_quote_rounded, size: 18, color: Color(0xFF92400E)),
          const SizedBox(width: Space.sm),
          Expanded(
            child: Text('Client says', style: theme.textTheme.titleSmall?.copyWith(color: const Color(0xFF92400E))),
          ),
          if (at != null) Text(Fmt.ago(at), style: theme.textTheme.bodySmall?.copyWith(color: const Color(0xFF92400E))),
        ]),
        const SizedBox(height: Space.sm),
        Text(quotation.str('clientMessage'), style: theme.textTheme.bodyMedium?.copyWith(color: const Color(0xFF78350F))),
      ]),
    );
  }
}

class _Breakdown extends StatelessWidget {
  const _Breakdown({required this.quotation, required this.onEdit});

  final Json quotation;
  final VoidCallback onEdit;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final totals = quotationRecordTotals(quotation);
    final items = quotation.list('items');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(child: Text("What's included", style: theme.textTheme.titleSmall)),
          TextButton(onPressed: onEdit, child: const Text('Edit')),
        ]),
        for (final item in items)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(item.str('description'), style: theme.textTheme.bodyMedium),
                  if (item.integer('quantity', 1) > 1)
                    Text(
                      '${item.integer('quantity', 1)} × ${Fmt.inr(item.integer('unitPrice'))}',
                      style: theme.textTheme.bodySmall,
                    ),
                ]),
              ),
              const SizedBox(width: Space.md),
              Text(
                Fmt.inr(item.integer('quantity', 1) * item.integer('unitPrice')),
                style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600),
              ),
            ]),
          ),
        const Divider(height: Space.xl),
        AmountRow('Subtotal', totals.subtotal),
        if (totals.discount > 0) AmountRow('Discount', totals.discount, prefix: '− '),
        if (totals.tax > 0) AmountRow('GST (${_pct(quotation.number('taxPercent'))}%)', totals.tax),
        const SizedBox(height: Space.xs),
        AmountRow('Total', totals.total, strong: true),
      ]),
    );
  }

  static String _pct(num v) => v == v.roundToDouble() ? v.toInt().toString() : v.toString();
}

class _Policies extends StatelessWidget {
  const _Policies({required this.quotation});

  final Json quotation;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (quotation.strOrNull('paymentPolicy') != null) ...[
          const SectionHeader('Payment policy'),
          Text(quotation.str('paymentPolicy'), style: theme.textTheme.bodyMedium),
        ],
        if (quotation.strOrNull('paymentPolicy') != null && quotation.strOrNull('terms') != null) const SizedBox(height: Space.lg),
        if (quotation.strOrNull('terms') != null) ...[
          const SectionHeader('Terms & conditions'),
          Text(quotation.str('terms'), style: theme.textTheme.bodyMedium),
        ],
      ]),
    );
  }
}
