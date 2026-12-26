import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'sheet_forms.dart';
import 'uploader.dart';

/// GET /mobile/contact-sheets -> { sheets, entitlements, usage, projects }
final contactSheetsProvider = FutureProvider.autoDispose<Json>((ref) {
  return ref.watch(apiProvider).get('/mobile/contact-sheets');
});

/// Contact Sheets (the web's /studio/contact-sheets).
class ContactSheetsScreen extends ConsumerWidget {
  const ContactSheetsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(contactSheetsProvider);
    final json = data.value;
    final entitlements = json?.obj('entitlements') ?? const <String, dynamic>{};
    final usage = json?.obj('usage') ?? const <String, dynamic>{};
    final pro = entitlements.flag('contactSheet');
    final maxActive = entitlements.integer('maxActiveSheets');
    final atLimit = maxActive > 0 && usage.integer('activeSheets') >= maxActive;

    Future<void> create() async {
      if (atLimit) {
        toast(context, 'Your plan allows $maxActive open Contact Sheets. Close a finished one or upgrade.', error: true);
        return;
      }
      final created = await showNewSheetSheet(context, projects: json?.list('projects') ?? const []);
      ref.invalidate(contactSheetsProvider);
      if (created == null || !context.mounted) return;
      if (created.existing) {
        toast(context, 'This client already has a Contact Sheet. Add the new photos as a new set.');
      }
      context.push('/contact-sheets/${created.id}');
    }

    return AppPage(
      title: 'Contact Sheets',
      subtitle: 'Clients heart their favourites on one private link; you download the originals and deliver edits back to the same link.',
      actions: [
        ListenableBuilder(
          listenable: SheetUploader.instance,
          builder: (context, _) => IconButton(
            tooltip: 'Uploads',
            onPressed: () => context.push('/uploads'),
            icon: Badge(
              isLabelVisible: SheetUploader.instance.hasActive,
              smallSize: 8,
              child: const Icon(Icons.cloud_upload_outlined),
            ),
          ),
        ),
      ],
      onRefresh: () async => ref.invalidate(contactSheetsProvider),
      floatingActionButton: pro
          ? FloatingActionButton.extended(
              onPressed: create,
              icon: const Icon(Icons.add_rounded),
              label: const Text('New Contact Sheet'),
            )
          : null,
      slivers: asyncSlivers(data, onRetry: () => ref.invalidate(contactSheetsProvider), (json) {
        final sheets = json.list('sheets');
        if (sheets.isEmpty && !pro) {
          return [const PageSliver(top: Space.sm, child: _ProGate())];
        }
        final theme = Theme.of(context);
        final storageGb = entitlements.integer('storageGb');
        return [
          PageSliver(
            top: Space.xs,
            child: pro
                ? Text(
                    '${usage.integer('activeSheets')}${maxActive > 0 ? ' of $maxActive' : ''} open · '
                    '${SheetText.bytes(usage.number('storageBytes'))}${storageGb > 0 ? ' of $storageGb GB' : ''} used',
                    style: theme.textTheme.bodySmall,
                  )
                : SectionCard(
                    color: AppColors.warningSoft,
                    borderColor: const Color(0xFFFDE68A),
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      const Text(
                        "Your Pro plan has ended. Clients can still open their links, but you can't add photos or new sheets.",
                        style: TextStyle(color: Color(0xFF92400E)),
                      ),
                      const SizedBox(height: Space.sm),
                      FilledButton.tonal(onPressed: () => context.push('/billing'), child: const Text('Renew Pro')),
                    ]),
                  ),
          ),
          if (sheets.isEmpty)
            const SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.photo_library_outlined,
                title: 'No Contact Sheets yet',
                message: 'Upload a shoot, send the link on WhatsApp, and your client hearts the photos they want.',
              ),
            )
          else
            PageList(
              top: Space.md,
              itemCount: sheets.length,
              itemBuilder: (context, i) => _SheetCard(sheet: sheets[i]),
            ),
        ];
      }),
    );
  }
}

class _SheetCard extends StatelessWidget {
  const _SheetCard({required this.sheet});

  final Json sheet;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = sheet.str('status');
    final limit = sheet.numOrNull('selectionLimit');
    final edits = sheet.integer('edits');
    final updated = sheet.date('updatedAt');
    return SectionCard(
      onTap: () => context.push('/contact-sheets/${sheet.str('id')}'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(sheet.str('title'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              Text(
                '${sheet.str('clientName')} · ${Fmt.phone(sheet.str('clientPhone'))}',
                style: theme.textTheme.bodySmall,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ]),
          ),
          const SizedBox(width: Space.sm),
          StatusPill(SheetText.statusLabels[status] ?? status, tone: sheetTone(status)),
        ]),
        const SizedBox(height: Space.md),
        Row(children: [
          Text(Fmt.plural(sheet.integer('photos'), 'photo'), style: theme.textTheme.bodySmall),
          const SizedBox(width: Space.lg),
          const Icon(Icons.favorite_rounded, size: 14, color: Color(0xFFF43F5E)),
          const SizedBox(width: 4),
          Text('${sheet.integer('loved')}${limit != null ? ' / $limit' : ''}', style: theme.textTheme.bodySmall),
          if (edits > 0) ...[
            const SizedBox(width: Space.lg),
            Text('$edits edits', style: theme.textTheme.bodySmall),
          ],
          const Spacer(),
          if (updated != null) Text(Fmt.day(Fmt.keyOf(updated), style: DayStyle.short), style: theme.textTheme.bodySmall),
        ]),
      ]),
    );
  }
}

class _ProGate extends StatelessWidget {
  const _ProGate();

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SectionCard(
      padding: const EdgeInsets.all(Space.xl),
      child: Column(children: [
        Container(
          padding: const EdgeInsets.all(14),
          decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: BorderRadius.circular(Radii.md)),
          child: const Icon(Icons.auto_awesome_rounded, color: AppColors.warning),
        ),
        const SizedBox(height: Space.lg),
        Text('Contact Sheet is a Pro feature', style: theme.textTheme.titleMedium, textAlign: TextAlign.center),
        const SizedBox(height: Space.xs),
        Text(
          'Upload RAW or JPEG shoots, let clients pick on their phone, and download every selected original in one zip.',
          style: theme.textTheme.bodySmall,
          textAlign: TextAlign.center,
        ),
        const SizedBox(height: Space.lg),
        FilledButton(onPressed: () => context.push('/billing'), child: const Text('See Pro plans')),
      ]),
    );
  }
}
