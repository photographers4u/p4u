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

import 'delivery_common.dart';

typedef DeliveryQuery = ({String? q, String? status, String sort});

/// GET /mobile/deliveries
final deliveriesProvider = FutureProvider.autoDispose.family<Json, DeliveryQuery>((ref, query) {
  return ref.watch(apiProvider).get('/mobile/deliveries', query: {
    'q': query.q,
    'status': query.status,
    'sort': query.sort,
  });
});

/// Deliverables: a themed page per project (the web's /studio/deliverables).
class DeliveriesScreen extends ConsumerStatefulWidget {
  const DeliveriesScreen({super.key});

  @override
  ConsumerState<DeliveriesScreen> createState() => _DeliveriesScreenState();
}

class _DeliveriesScreenState extends ConsumerState<DeliveriesScreen> {
  String? _q;
  String? _status;
  String _sort = 'updated';
  bool _grid = true;

  void _reload() => ref.invalidate(deliveriesProvider);

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(deliveriesProvider((q: _q, status: _status, sort: _sort)));
    return AppPage(
      title: 'Deliverables',
      subtitle: 'A themed page per project where clients find every film, gallery and file, event by event.',
      actions: [
        IconButton(
          tooltip: _grid ? 'List view' : 'Grid view',
          icon: Icon(_grid ? Icons.view_list_rounded : Icons.grid_view_rounded),
          onPressed: () => setState(() => _grid = !_grid),
        ),
      ],
      onRefresh: () async => _reload(),
      floatingActionButton: data.hasValue
          ? FloatingActionButton.extended(
              onPressed: () => _newPage(data.requireValue.list('freeProjects')),
              icon: const Icon(Icons.add_rounded),
              label: const Text('New page'),
            )
          : null,
      slivers: [
        PageSliver(
          top: Space.sm,
          child: Row(children: [
            Expanded(
              child: SearchField(
                hint: 'Search pages…',
                initial: _q ?? '',
                onChanged: (v) => setState(() => _q = v.isEmpty ? null : v),
              ),
            ),
            const SizedBox(width: Space.sm),
            IconButton.outlined(
              tooltip: 'Sort',
              icon: const Icon(Icons.sort_rounded),
              onPressed: () => showActionsSheet(context, title: 'Sort', actions: [
                for (final e in DeliveryText.sortLabels.entries)
                  SheetAction(_sort == e.key ? Icons.check_rounded : Icons.circle_outlined, e.value, () => setState(() => _sort = e.key)),
              ]),
            ),
          ]),
        ),
        ...asyncSlivers(data, onRetry: _reload, (json) {
          final counts = json.obj('counts');
          final total = counts.values.whereType<num>().fold<num>(0, (a, b) => a + b).toInt();
          final deliveries = json.list('deliveries');
          return [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.only(top: Space.md),
                child: ChipsBar<String?>(
                  options: [
                    ChipOption(null, 'All', count: total),
                    for (final e in DeliveryText.statusLabels.entries) ChipOption(e.key, e.value, count: counts.integer(e.key)),
                  ],
                  selected: _status,
                  onSelected: (v) => setState(() => _status = v),
                ),
              ),
            ),
            if (_sort != 'updated')
              PageSliver(
                top: Space.sm,
                child: Text('Sorted by ${DeliveryText.sortLabels[_sort]!.toLowerCase()}', style: Theme.of(context).textTheme.bodySmall),
              ),
            if (deliveries.isEmpty)
              SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(
                  icon: Icons.card_giftcard_rounded,
                  title: total > 0 ? 'Nothing here' : 'No deliverables pages yet',
                  message: total > 0
                      ? 'No pages match this view.'
                      : 'Create a page from a project, then add links to films, galleries and raw files for each event.',
                  action: total > 0
                      ? null
                      : FilledButton.icon(
                          onPressed: () => _newPage(json.list('freeProjects')),
                          icon: const Icon(Icons.add_rounded),
                          label: const Text('New page'),
                        ),
                ),
              )
            else
              PageList(
                top: Space.md,
                itemCount: deliveries.length,
                itemBuilder: (context, i) => _grid
                    ? _DeliveryCard(delivery: deliveries[i], onChanged: _reload)
                    : _DeliveryRow(delivery: deliveries[i], onChanged: _reload),
              ),
          ];
        }),
      ],
    );
  }

  Future<void> _newPage(List<Json> projects) async {
    final id = await showAppSheet<String>(context, builder: (_) => _NewDeliverySheet(projects: projects));
    _reload();
    if (id != null && mounted) context.push('/deliverables/$id');
  }
}

/// Pick a project that doesn't have a page yet; POST /studio/deliveries.
class _NewDeliverySheet extends ConsumerStatefulWidget {
  const _NewDeliverySheet({required this.projects});

  final List<Json> projects;

  @override
  ConsumerState<_NewDeliverySheet> createState() => _NewDeliverySheetState();
}

class _NewDeliverySheetState extends ConsumerState<_NewDeliverySheet> {
  String? _pending;

  Future<void> _create(String projectId) async {
    setState(() => _pending = projectId);
    try {
      final res = await ref.read(apiProvider).post('/studio/deliveries', {'projectId': projectId});
      if (mounted) Navigator.of(context).pop(res.str('id'));
    } catch (error) {
      if (mounted) {
        setState(() => _pending = null);
        toast(context, ApiException.from(error).message, error: true);
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('New deliverables page', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text(
            'Each project gets one page. Pick the project to start from: its events become sections you can fill with links.',
            style: theme.textTheme.bodySmall,
          ),
          const SizedBox(height: Space.lg),
          if (widget.projects.isEmpty)
            SectionCard(
              child: Column(children: [
                Text('Every project already has a page. Create a project first.', textAlign: TextAlign.center, style: theme.textTheme.bodyMedium),
                const SizedBox(height: Space.md),
                OutlinedButton(
                  onPressed: () {
                    Navigator.of(context).pop();
                    context.push('/projects');
                  },
                  child: const Text('Go to projects'),
                ),
              ]),
            )
          else
            Flexible(
              child: SectionCard(
                padding: EdgeInsets.zero,
                child: SingleChildScrollView(
                  child: Column(children: [
                    for (final (i, p) in widget.projects.indexed) ...[
                      if (i > 0) const Divider(height: 1),
                      ListTile(
                        enabled: _pending == null,
                        title: Text(p.str('name'), maxLines: 1, overflow: TextOverflow.ellipsis),
                        subtitle: Text(p.str('clientName'), maxLines: 1, overflow: TextOverflow.ellipsis),
                        trailing: _pending == p.str('id')
                            ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
                            : const Icon(Icons.chevron_right_rounded),
                        onTap: () => _create(p.str('id')),
                      ),
                    ],
                  ]),
                ),
              ),
            ),
        ],
      ),
    );
  }
}

/// PATCH /studio/deliveries/:id/status
Future<bool> setDeliveryStatus(BuildContext context, WidgetRef ref, String id, String status, String success) {
  return runAction(
    context,
    () => ref.read(apiProvider).patch('/studio/deliveries/$id/status', {'status': status}),
    success: success,
  );
}

class _DeliveryActions extends ConsumerWidget {
  const _DeliveryActions({required this.delivery, required this.onChanged});

  final Json delivery;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final archived = delivery.str('status') == 'archived';
    final url = deliveryUrl(delivery.str('slug'));
    return Row(mainAxisSize: MainAxisSize.min, children: [
      IconButton(
        tooltip: 'Copy link',
        icon: const Icon(Icons.copy_rounded, size: 19),
        onPressed: () => Contact.copy(context, url, 'Link copied'),
      ),
      IconButton(
        tooltip: 'Open page',
        icon: const Icon(Icons.open_in_new_rounded, size: 19),
        onPressed: () => Contact.url(context, url),
      ),
      IconButton(
        tooltip: archived ? 'Restore as draft' : 'Archive',
        icon: Icon(archived ? Icons.unarchive_outlined : Icons.archive_outlined, size: 19),
        onPressed: () async {
          final ok = await setDeliveryStatus(
            context,
            ref,
            delivery.str('id'),
            archived ? 'draft' : 'archived',
            archived ? 'Page restored as a draft' : 'Page archived',
          );
          if (ok) onChanged();
        },
      ),
    ]);
  }
}

class _DeliveryCard extends StatelessWidget {
  const _DeliveryCard({required this.delivery, required this.onChanged});

  final Json delivery;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = delivery.str('status');
    final updated = delivery.date('updatedAt');
    void open() => context.push('/deliverables/${delivery.str('id')}');
    return SectionCard(
      padding: EdgeInsets.zero,
      onTap: open,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        DeliveryCover(delivery: delivery),
        Padding(
          padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.lg, 0),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Flexible(child: Text(delivery.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
                  if (delivery['password'] != null) ...[
                    const SizedBox(width: 4),
                    Icon(Icons.lock_rounded, size: 13, color: theme.colorScheme.onSurfaceVariant),
                  ],
                ]),
                Text(
                  '${delivery.strOrNull('clientName') ?? 'Project removed'} · Updated ${updated == null ? '—' : Fmt.day(Fmt.keyOf(updated))}',
                  style: theme.textTheme.bodySmall,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ]),
            ),
            const SizedBox(width: Space.sm),
            StatusPill(DeliveryText.statusLabels[status] ?? status, tone: deliveryTone(status)),
          ]),
        ),
        const SizedBox(height: Space.xs),
        const Divider(height: 1),
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: Space.xs),
          child: Row(children: [
            TextButton.icon(onPressed: open, icon: const Icon(Icons.edit_outlined, size: 18), label: const Text('Edit')),
            const Spacer(),
            _DeliveryActions(delivery: delivery, onChanged: onChanged),
          ]),
        ),
      ]),
    );
  }
}

class _DeliveryRow extends StatelessWidget {
  const _DeliveryRow({required this.delivery, required this.onChanged});

  final Json delivery;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = delivery.str('status');
    final updated = delivery.date('updatedAt');
    return SectionCard(
      padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.xs, Space.xs),
      onTap: () => context.push('/deliverables/${delivery.str('id')}'),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Expanded(child: Text(delivery.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
          StatusPill(DeliveryText.statusLabels[status] ?? status, tone: deliveryTone(status)),
          const SizedBox(width: Space.md),
        ]),
        Row(children: [
          Text('/d/${delivery.str('slug')}', style: theme.textTheme.bodySmall),
          if (delivery['password'] != null) ...[
            const SizedBox(width: 4),
            Icon(Icons.lock_rounded, size: 12, color: theme.colorScheme.onSurfaceVariant),
          ],
        ]),
        Text(
          [
            delivery.strOrNull('projectName') ?? '—',
            deliveryThemes[delivery.str('theme')]?.label ?? delivery.str('theme'),
            if (updated != null) Fmt.day(Fmt.keyOf(updated)),
          ].join(' · '),
          style: theme.textTheme.bodySmall,
          maxLines: 1,
          overflow: TextOverflow.ellipsis,
        ),
        Align(alignment: Alignment.centerRight, child: _DeliveryActions(delivery: delivery, onChanged: onChanged)),
      ]),
    );
  }
}
