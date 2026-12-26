import 'dart:math' as math;

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';
import 'package:share_plus/share_plus.dart';

import '../../core/labels.dart';
import '../finance/transaction_sheet.dart';
import '../invoices/invoice_editor_screen.dart';
import '../invoices/invoice_widgets.dart';
import 'project_schedule.dart';
import 'project_sheet.dart';
import 'projects_screen.dart';

final projectProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, id) => ref.watch(apiProvider).get('/mobile/projects/$id'),
);

const _tabs = [
  ('overview', 'Overview'),
  ('schedule', 'Schedule'),
  ('quote', 'Quote'),
  ('deliverables', 'Deliverables'),
  ('payments', 'Payments'),
  ('team', 'Team'),
  ('contract', 'Contract'),
];

String _newId() => 'x${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}${math.Random().nextInt(1 << 20).toRadixString(36)}';

class ProjectDetailScreen extends ConsumerStatefulWidget {
  const ProjectDetailScreen({super.key, required this.id, this.initialTab});

  final String id;
  final String? initialTab;

  @override
  ConsumerState<ProjectDetailScreen> createState() => _ProjectDetailScreenState();
}

class _ProjectDetailScreenState extends ConsumerState<ProjectDetailScreen> {
  late String _tab = _tabs.any((t) => t.$1 == widget.initialTab) ? widget.initialTab! : 'overview';

  void _reload() {
    ref.invalidate(projectProvider(widget.id));
    ref.invalidate(projectsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(projectProvider(widget.id));
    final project = data.value?.obj('project');
    return AppPage(
      title: project?.str('name') ?? 'Project',
      onRefresh: () async => _reload(),
      actions: [
        if (project != null)
          IconButton(
            icon: const Icon(Icons.more_vert_rounded),
            onPressed: () => showActionsSheet(context, actions: [
              SheetAction(Icons.edit_rounded, 'Edit project', () async {
                if (await showProjectSheet(context, project: project) != null) _reload();
              }),
              SheetAction(Icons.star_outline_rounded, 'Ask for a review', () async {
                await runAction(context, () => ref.read(apiProvider).post('/studio/reviews/request/${widget.id}'), success: 'Review link ready in Reviews');
                _reload();
              }),
              SheetAction(Icons.delete_outline_rounded, 'Delete project', destructive: true, () async {
                final sure = await confirmSheet(context,
                    title: 'Delete ${project.str('name')}?',
                    message: 'Events, payments and the client portal go too. This can\'t be undone.',
                    confirmLabel: 'Delete',
                    destructive: true);
                if (sure && context.mounted &&
                    await runAction(context, () => ref.read(apiProvider).delete('/studio/projects/${widget.id}'), success: 'Project deleted')) {
                  ref.invalidate(projectsProvider);
                  if (context.mounted) context.pop();
                }
              }),
            ]),
          ),
      ],
      header: PinnedBar(
        child: ChipsBar<String>(
          options: [for (final t in _tabs) ChipOption(t.$1, t.$2)],
          selected: _tab,
          onSelected: (t) => setState(() => _tab = t),
        ),
      ),
      slivers: asyncSlivers(data, onRetry: _reload, (json) {
        final child = switch (_tab) {
          'schedule' => ProjectScheduleTab(data: json, onChanged: _reload),
          'quote' => _QuoteTab(data: json, onChanged: _reload),
          'deliverables' => _DeliverablesTab(data: json, onChanged: _reload),
          'payments' => _PaymentsTab(data: json, onChanged: _reload),
          'team' => _TeamTab(data: json, onChanged: _reload),
          'contract' => _ContractTab(data: json, onChanged: _reload),
          _ => _OverviewTab(data: json, onChanged: _reload, openTab: (t) => setState(() => _tab = t)),
        };
        return [PageSliver(top: Space.sm, child: child)];
      }),
    );
  }
}

num _grandTotal(Json project) {
  final total = project.number('totalValue');
  return total + total * project.number('taxPercent') / 100;
}

class _OverviewTab extends ConsumerWidget {
  const _OverviewTab({required this.data, required this.onChanged, required this.openTab});

  final Json data;
  final VoidCallback onChanged;
  final ValueChanged<String> openTab;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = data.obj('project');
    final theme = Theme.of(context);
    final received = data.obj('finance').obj('totals').number('received');
    final grand = _grandTotal(p);
    final today = Fmt.todayKey();
    final events = [...p.list('events')]..sort((a, b) => a.str('date').compareTo(b.str('date')));
    final next = events.where((e) => (e.dayKey('date') ?? '').compareTo(today) >= 0).firstOrNull;
    final phone = p.strOrNull('clientPhone');
    final steps = [
      ('schedule', 'Events & crew', events.isNotEmpty, events.isEmpty ? 'Add the shoot days' : Fmt.plural(events.length, 'event')),
      ('quote', 'Quote', p['quoteDocument'] != null, p['quoteDocument'] != null ? 'Attached for the client' : 'Attach the quote you shared (optional)'),
      ('deliverables', 'Deliverables', p.list('deliverables').isNotEmpty, p.list('deliverables').isEmpty ? 'List what you\'ll deliver' : Fmt.plural(p.list('deliverables').length, 'item')),
      ('payments', 'Payments', p.numOrNull('totalValue') != null && p.list('paymentSplits').isNotEmpty,
          p.numOrNull('totalValue') == null ? 'Set the package value and plan' : '${Fmt.inr(received)} of ${Fmt.inr(grand)} received'),
      ('team', 'Team', p.list('clientTeam').isNotEmpty, p.list('clientTeam').isEmpty ? 'Who the client will meet (optional)' : '${p.list('clientTeam').length} shown to the client'),
      ('contract', 'Contract', p['contractSignature'] != null,
          p['contractSignature'] != null ? 'Signed by ${p.obj('contractSignature').str('name')}' : 'Share for the client to sign'),
    ];
    final done = steps.where((s) => s.$3).length;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      TileGrid(children: [
        StatTile(label: 'Package value', value: p.numOrNull('totalValue') == null ? 'Not set' : Fmt.inr(grand, compact: true)),
        StatTile(label: 'Received', value: Fmt.inr(received, compact: true), tone: Tone.success),
        StatTile(label: 'Balance due', value: Fmt.inr(math.max(0, grand - received), compact: true), tone: grand - received > 0 ? Tone.warning : Tone.neutral),
        StatTile(label: 'Next event', value: next == null ? 'No date' : Fmt.day(next.dayKey('date'), style: DayStyle.short), caption: next?.str('name')),
      ]),
      const SizedBox(height: Space.lg),
      SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(p.str('clientName'), style: theme.textTheme.titleMedium),
          Text(L.of(L.shootTypeLabels, p.str('type')), style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.md),
          Wrap(spacing: 8, runSpacing: 8, children: [
            if (phone != null) ...[
              OutlinedButton.icon(onPressed: () => Contact.call(context, phone), icon: const Icon(Icons.call_rounded, size: 18), label: Text(Fmt.phone(PhoneNumber.normalize(phone) ?? phone))),
              FilledButton.icon(
                style: FilledButton.styleFrom(backgroundColor: AppColors.success),
                onPressed: () => Contact.whatsapp(context, phone),
                icon: const Icon(Icons.chat_rounded, size: 18),
                label: const Text('WhatsApp'),
              ),
            ],
            if (p.strOrNull('clientEmail') != null)
              OutlinedButton.icon(onPressed: () => Contact.email(context, p.str('clientEmail')), icon: const Icon(Icons.mail_rounded, size: 18), label: const Text('Email')),
          ]),
          const Divider(height: Space.xl),
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.groups_rounded, color: AppColors.success),
            title: Text(p.strOrNull('whatsappGroupUrl') == null ? 'Add the WhatsApp group' : 'Client WhatsApp group'),
            subtitle: p.strOrNull('whatsappGroupUrl') == null ? const Text('Paste the group invite link') : null,
            trailing: p.strOrNull('whatsappGroupUrl') == null ? const Icon(Icons.add_rounded) : const Icon(Icons.open_in_new_rounded),
            onTap: () async {
              if (p.strOrNull('whatsappGroupUrl') != null) {
                await Contact.url(context, p.str('whatsappGroupUrl'));
              } else if (await _whatsappGroupSheet(context, ref, p)) {
                onChanged();
              }
            },
            onLongPress: () async {
              if (await _whatsappGroupSheet(context, ref, p)) onChanged();
            },
          ),
          if (p.strOrNull('notes') != null) ...[
            const SectionHeader('Notes'),
            Text(p.str('notes')),
          ],
        ]),
      ),
      const SizedBox(height: Space.lg),
      SectionCard(
        padding: const EdgeInsets.fromLTRB(Space.lg, Space.lg, Space.lg, Space.sm),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text('Project setup', style: theme.textTheme.titleSmall)),
            Text('$done of ${steps.length} done', style: theme.textTheme.bodySmall),
          ]),
          const SizedBox(height: Space.sm),
          ProgressLine(value: done / steps.length),
          for (final s in steps)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: Icon(s.$3 ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded, color: s.$3 ? AppColors.success : AppColors.faint),
              title: Text(s.$2),
              subtitle: Text(s.$4, maxLines: 1, overflow: TextOverflow.ellipsis),
              trailing: const Icon(Icons.chevron_right_rounded),
              onTap: () => openTab(s.$1),
            ),
        ]),
      ),
      if (data.integer('openRequests') > 0) ...[
        const SizedBox(height: Space.lg),
        SectionCard(
          color: AppColors.primarySoft,
          onTap: () => context.push('/requests'),
          child: Row(children: [
            Expanded(child: Text(Fmt.plural(data.integer('openRequests'), 'open client request'), style: const TextStyle(color: AppColors.primary, fontWeight: FontWeight.w600))),
            const Icon(Icons.arrow_forward_rounded, color: AppColors.primary),
          ]),
        ),
      ],
    ]);
  }
}

Future<bool> _whatsappGroupSheet(BuildContext context, WidgetRef ref, Json p) async {
  final controller = TextEditingController(text: p.str('whatsappGroupUrl'));
  final saved = await showAppSheet<bool>(
    context,
    builder: (_) => FormSheet(
      title: 'Client WhatsApp group',
      subtitle: 'Paste the group invite link (https://chat.whatsapp.com/…). Leave empty to remove.',
      onSubmit: () => ref.read(apiProvider).patch('/studio/projects/${p.str('id')}/whatsapp-group', {'url': controller.text.trim()}),
      children: [AppTextField(controller: controller, label: 'Invite link', keyboard: TextInputType.url, capitalization: TextCapitalization.none)],
    ),
  );
  return saved ?? false;
}

class _QuoteTab extends ConsumerWidget {
  const _QuoteTab({required this.data, required this.onChanged});

  final Json data;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = data.obj('project');
    final doc = p.objOrNull('quoteDocument');
    final api = ref.read(apiProvider);
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (doc == null)
          const EmptyState(icon: Icons.description_rounded, title: 'No quote attached', message: 'Attach the quote you shared so the client sees it on their portal.')
        else
          ListTile(
            contentPadding: EdgeInsets.zero,
            leading: const Icon(Icons.description_rounded, color: AppColors.primary),
            title: Text(doc.str('name', 'Quote')),
            subtitle: Text(doc.str('url'), maxLines: 1, overflow: TextOverflow.ellipsis),
            trailing: IconButton(icon: const Icon(Icons.open_in_new_rounded), onPressed: () => Contact.url(context, doc.str('url'))),
          ),
        SwitchListTile(
          contentPadding: EdgeInsets.zero,
          title: const Text('Show on the client portal'),
          value: p.flag('quoteVisible', true),
          onChanged: (v) async {
            if (await runAction(context, () => api.patch('/studio/projects/${p.str('id')}/quote', {'visible': v}))) onChanged();
          },
        ),
        Row(children: [
          Expanded(
            child: OutlinedButton.icon(
              icon: const Icon(Icons.link_rounded),
              label: Text(doc == null ? 'Attach a link' : 'Replace link'),
              onPressed: () async {
                final controller = TextEditingController();
                final ok = await showAppSheet<bool>(
                  context,
                  builder: (_) => FormSheet(
                    title: 'Quote link',
                    subtitle: 'A Google Drive or PDF link starting with https://',
                    onSubmit: () => api.patch('/studio/projects/${p.str('id')}/quote', {'url': controller.text.trim()}),
                    children: [AppTextField(controller: controller, label: 'Link', keyboard: TextInputType.url, capitalization: TextCapitalization.none, required: true)],
                  ),
                );
                if (ok == true) onChanged();
              },
            ),
          ),
          if (doc != null) ...[
            const SizedBox(width: 8),
            TextButton(
              onPressed: () async {
                if (await runAction(context, () => api.patch('/studio/projects/${p.str('id')}/quote', {'url': null}), success: 'Quote removed')) onChanged();
              },
              child: const Text('Remove'),
            ),
          ],
        ]),
      ]),
    );
  }
}

class _DeliverablesTab extends ConsumerWidget {
  const _DeliverablesTab({required this.data, required this.onChanged});

  final Json data;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = data.obj('project');
    final items = p.list('deliverables');
    final delivery = data.objOrNull('delivery');
    final packages = data.obj('studio').list('packages');
    final theme = Theme.of(context);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (items.isEmpty) Text('Nothing listed yet.', style: theme.textTheme.bodySmall),
          for (final item in items)
            ListTile(
              contentPadding: EdgeInsets.zero,
              leading: const Icon(Icons.inventory_2_rounded),
              title: Text(L.of(L.deliverableTypeLabels, item.str('type'))),
              subtitle: Text('${item.numOrNull('quantity') == null ? 'Unlimited' : item.integer('quantity')} · ${L.of(L.deliverableEditLabels, item.str('edit'))}'),
            ),
          const SizedBox(height: Space.sm),
          OutlinedButton.icon(
            icon: const Icon(Icons.edit_rounded),
            label: const Text('Edit deliverables'),
            onPressed: () async {
              final ok = await showAppSheet<bool>(context, builder: (_) => _DeliverablesForm(projectId: p.str('id'), items: items, packages: packages));
              if (ok == true) onChanged();
            },
          ),
        ]),
      ),
      const SizedBox(height: Space.lg),
      SectionCard(
        onTap: delivery == null ? null : () => context.push('/deliverables/${delivery.str('id')}'),
        child: Row(children: [
          const Icon(Icons.cloud_done_rounded, color: AppColors.primary),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Delivery page', style: theme.textTheme.titleSmall),
              Text(delivery == null ? 'Create it from Deliverables' : 'Status: ${delivery.str('status')}', style: theme.textTheme.bodySmall),
            ]),
          ),
          Icon(delivery == null ? Icons.add_rounded : Icons.chevron_right_rounded),
        ]),
      ),
    ]);
  }
}

class _DeliverablesForm extends ConsumerStatefulWidget {
  const _DeliverablesForm({required this.projectId, required this.items, required this.packages});

  final String projectId;
  final List<Json> items;
  final List<Json> packages;

  @override
  ConsumerState<_DeliverablesForm> createState() => _DeliverablesFormState();
}

class _DeliverablesFormState extends ConsumerState<_DeliverablesForm> {
  late final List<Map<String, dynamic>> _items = [for (final i in widget.items) Map<String, dynamic>.from(i)];

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Deliverables',
        onSubmit: () => ref.read(apiProvider).put('/studio/projects/${widget.projectId}/deliverables', {
          'items': [
            for (final i in _items) {'id': i['id'], 'type': i['type'], 'quantity': i['quantity'], 'edit': i['edit'] ?? 'edited'},
          ],
        }),
        children: [
          if (widget.packages.isNotEmpty) ...[
            const SectionHeader('Fill from a package'),
            Wrap(spacing: 8, children: [
              for (final pkg in widget.packages)
                ActionChip(
                  label: Text(pkg.str('name')),
                  onPressed: () => setState(() {
                    _items
                      ..clear()
                      ..addAll([
                        for (final d in pkg.list('deliverables')) {'id': _newId(), 'type': d['type'], 'quantity': d['quantity'], 'edit': d['edit']},
                      ]);
                  }),
                ),
            ]),
            const SizedBox(height: 12),
          ],
          for (var i = 0; i < _items.length; i++)
            Padding(
              padding: const EdgeInsets.only(bottom: 10),
              child: Row(children: [
                Expanded(
                  flex: 3,
                  child: LabelDropdown(label: 'Item', labels: L.deliverableTypeLabels, value: _items[i]['type'] as String?, onChanged: (v) => setState(() => _items[i]['type'] = v)),
                ),
                const SizedBox(width: 8),
                SizedBox(
                  width: 72,
                  child: TextFormField(
                    initialValue: _items[i]['quantity']?.toString() ?? '',
                    keyboardType: TextInputType.number,
                    decoration: const InputDecoration(labelText: 'Qty'),
                    onChanged: (v) => _items[i]['quantity'] = int.tryParse(v),
                  ),
                ),
                IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => setState(() => _items.removeAt(i))),
              ]),
            ),
          TextButton.icon(
            onPressed: () => setState(() => _items.add({'id': _newId(), 'type': L.deliverableTypeLabels.keys.first, 'quantity': 1, 'edit': L.deliverableEditLabels.keys.first})),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add item'),
          ),
        ],
      );
}

class _PaymentsTab extends ConsumerWidget {
  const _PaymentsTab({required this.data, required this.onChanged});

  final Json data;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = data.obj('project');
    final finance = data.obj('finance');
    final received = finance.obj('totals').number('received');
    final payments = finance.list('transactions').where((t) => t.str('kind') == 'payment').toList();
    final splits = p.list('paymentSplits');
    final invoices = data.list('invoices');
    final grand = _grandTotal(p);
    final theme = Theme.of(context);
    var running = 0.0;
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text('Payment plan', style: theme.textTheme.titleSmall)),
            TextButton(
              onPressed: () async {
                final ok = await showAppSheet<bool>(context, builder: (_) => _PlanForm(project: p, template: data.obj('studio').list('paymentSplits')));
                if (ok == true) onChanged();
              },
              child: const Text('Edit'),
            ),
          ]),
          Text('${Fmt.inr(received)} of ${Fmt.inr(grand)} received${p.number('taxPercent') > 0 ? ' (incl. ${p.number('taxPercent')}% GST)' : ''}', style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.sm),
          ProgressLine(value: grand == 0 ? 0 : received / grand),
          const SizedBox(height: Space.sm),
          if (splits.isEmpty) Text('No instalments yet. Tap Edit to set them.', style: theme.textTheme.bodySmall),
          for (final s in splits)
            Builder(builder: (_) {
              running += s.number('amount');
              final paid = received >= running;
              return ListTile(
                contentPadding: EdgeInsets.zero,
                leading: Icon(paid ? Icons.check_circle_rounded : Icons.schedule_rounded, color: paid ? AppColors.success : AppColors.warning),
                title: Text(s.str('label')),
                subtitle: Text(s.dayKey('dueDate') == null ? 'No due date' : 'Due ${Fmt.day(s.dayKey('dueDate'))}'),
                trailing: Text(Fmt.inr(s.numOrNull('amount')), style: theme.textTheme.titleSmall),
              );
            }),
        ]),
      ),
      const SizedBox(height: Space.md),
      FilledButton.icon(
        onPressed: () async {
          if (await showTransactionSheet(context, projectId: p.str('id'), description: p.str('name'))) onChanged();
        },
        icon: const Icon(Icons.add_rounded),
        label: const Text('Record payment'),
      ),
      if (payments.isNotEmpty) ...[
        const SizedBox(height: Space.xl),
        const SectionHeader('Payments received'),
        SectionCard(
          padding: EdgeInsets.zero,
          child: Column(children: [
            for (final t in payments)
              ListTile(
                title: Text(Fmt.inr(t.numOrNull('amount'))),
                subtitle: Text('${Fmt.day(t.dayKey('date'))} · ${L.of(L.paymentModeLabels, t.str('mode'))}${t.strOrNull('description') == null ? '' : ' · ${t.str('description')}'}'),
              ),
          ]),
        ),
      ],
      const SizedBox(height: Space.xl),
      const SectionHeader('Invoices'),
      for (final inv in invoices) ...[
        InvoiceCard(invoice: inv, projectName: p.str('name'), onChanged: onChanged),
        const SizedBox(height: Space.md),
      ],
      OutlinedButton.icon(
        icon: const Icon(Icons.receipt_long_rounded),
        label: const Text('Create invoice'),
        onPressed: () async {
          final created = await Navigator.of(context).push<bool>(
            MaterialPageRoute(builder: (_) => InvoiceEditorScreen(projectId: p.str('id'))),
          );
          if (created == true) onChanged();
        },
      ),
    ]);
  }
}

class _PlanForm extends ConsumerStatefulWidget {
  const _PlanForm({required this.project, required this.template});

  final Json project;
  final List<Json> template;

  @override
  ConsumerState<_PlanForm> createState() => _PlanFormState();
}

class _PlanFormState extends ConsumerState<_PlanForm> {
  late final _total = TextEditingController(text: widget.project.numOrNull('totalValue')?.toString() ?? '');
  late final _tax = TextEditingController(text: widget.project.number('taxPercent') == 0 ? '' : widget.project.number('taxPercent').toString());
  late bool _visible = widget.project.flag('paymentsVisible', true);
  late final List<Map<String, dynamic>> _splits = [
    for (final s in widget.project.list('paymentSplits')) {'id': s['id'], 'label': s['label'], 'amount': s['amount'], 'dueDate': s.dayKey('dueDate')},
  ];

  @override
  void dispose() {
    _total.dispose();
    _tax.dispose();
    super.dispose();
  }

  void _fromTemplate() {
    final total = int.tryParse(_total.text) ?? 0;
    final tax = double.tryParse(_tax.text) ?? 0;
    final grand = (total + total * tax / 100).round();
    setState(() {
      _splits
        ..clear()
        ..addAll([
          for (final t in widget.template)
            {'id': _newId(), 'label': t.str('label'), 'amount': (grand * t.number('percent') / 100).round(), 'dueDate': null},
        ]);
    });
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Payment plan',
        onSubmit: () => ref.read(apiProvider).patch('/studio/projects/${widget.project.str('id')}/payments', {
          'totalValue': int.tryParse(_total.text.trim()),
          'taxPercent': double.tryParse(_tax.text.trim()) ?? 0,
          'visible': _visible,
          'splits': [
            for (final s in _splits) {'id': s['id'], 'label': (s['label'] as String?)?.trim() ?? '', 'amount': s['amount'] ?? 0, 'dueDate': s['dueDate']},
          ],
        }),
        children: [
          Row(children: [
            Expanded(flex: 3, child: AppTextField.money(_total, 'Package value')),
            const SizedBox(width: 12),
            Expanded(flex: 2, child: AppTextField(controller: _tax, label: 'GST %', keyboard: const TextInputType.numberWithOptions(decimal: true))),
          ]),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Show payments on the client portal'),
            value: _visible,
            onChanged: (v) => setState(() => _visible = v),
          ),
          Row(children: [
            const Expanded(child: SectionHeader('Instalments')),
            if (widget.template.isNotEmpty) TextButton(onPressed: _fromTemplate, child: const Text('Use my default split')),
          ]),
          for (var i = 0; i < _splits.length; i++)
            Padding(
              key: ValueKey(_splits[i]['id']),
              padding: const EdgeInsets.only(bottom: 10),
              child: Column(children: [
                Row(children: [
                  Expanded(
                    child: TextFormField(
                      initialValue: _splits[i]['label'] as String? ?? '',
                      decoration: const InputDecoration(labelText: 'Label'),
                      onChanged: (v) => _splits[i]['label'] = v,
                    ),
                  ),
                  const SizedBox(width: 8),
                  SizedBox(
                    width: 120,
                    child: TextFormField(
                      initialValue: _splits[i]['amount']?.toString() ?? '',
                      keyboardType: TextInputType.number,
                      decoration: const InputDecoration(labelText: 'Amount', prefixText: '₹ '),
                      onChanged: (v) => _splits[i]['amount'] = int.tryParse(v) ?? 0,
                    ),
                  ),
                  IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => setState(() => _splits.removeAt(i))),
                ]),
                const SizedBox(height: 6),
                DayField(label: 'Due date', value: _splits[i]['dueDate'] as String?, onChanged: (v) => setState(() => _splits[i]['dueDate'] = v)),
              ]),
            ),
          TextButton.icon(
            onPressed: () => setState(() => _splits.add({'id': _newId(), 'label': 'Instalment ${_splits.length + 1}', 'amount': 0, 'dueDate': null})),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add instalment'),
          ),
        ],
      );
}

class _TeamTab extends ConsumerWidget {
  const _TeamTab({required this.data, required this.onChanged});

  final Json data;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = data.obj('project');
    final team = p.list('clientTeam');
    final members = data.list('members').where((m) => m.strOrNull('inviteStatus') == null || m.str('inviteStatus') == 'accepted').toList();
    Future<void> save(List<Json> next) async {
      if (await runAction(context, () => ref.read(apiProvider).put('/studio/projects/${p.str('id')}/team', {
            'team': [for (final t in next) {'id': t['id'], 'memberId': t['memberId'], 'name': t['name'], 'role': t['role'] ?? ''}],
          }))) {
        onChanged();
      }
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Text('Who the client sees on their portal. This is not crew assignment.', style: Theme.of(context).textTheme.bodySmall),
      const SizedBox(height: Space.md),
      SectionCard(
        padding: EdgeInsets.zero,
        child: Column(children: [
          if (team.isEmpty) const Padding(padding: EdgeInsets.all(Space.lg), child: Text('Nobody added yet.')),
          for (final t in team)
            ListTile(
              leading: Avatar(name: t.str('name')),
              title: Text(t.str('name')),
              subtitle: t.strOrNull('role') == null ? null : Text(t.str('role')),
              trailing: IconButton(icon: const Icon(Icons.close_rounded), onPressed: () => save(team.where((x) => x.str('id') != t.str('id')).toList())),
            ),
        ]),
      ),
      const SizedBox(height: Space.md),
      OutlinedButton.icon(
        icon: const Icon(Icons.person_add_alt_rounded),
        label: const Text('Add from your team'),
        onPressed: () => showActionsSheet(context, title: 'Add to client team', actions: [
          for (final m in members.where((m) => !team.any((t) => t.strOrNull('memberId') == m.str('id'))))
            SheetAction(Icons.person_rounded, m.str('name'), () => save([
                  ...team,
                  {'id': _newId(), 'memberId': m.str('id'), 'name': m.str('name'), 'role': L.of(L.memberRoleLabels, m.str('role'))},
                ])),
        ]),
      ),
    ]);
  }
}

class _ContractTab extends ConsumerWidget {
  const _ContractTab({required this.data, required this.onChanged});

  final Json data;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final p = data.obj('project');
    final api = ref.read(apiProvider);
    final id = p.str('id');
    final signature = p.objOrNull('contractSignature');
    final token = p.strOrNull('portalToken');
    final link = token == null ? null : '${AppConfig.siteBase}/portal/$token';
    final theme = Theme.of(context);
    Future<void> patch(Map<String, dynamic> body, [String? done]) async {
      if (await runAction(context, () => api.patch('/studio/projects/$id/contract', body), success: done)) onChanged();
    }

    Future<String?> ensureLink() async {
      if (link != null) return link;
      try {
        final result = await api.post('/studio/requests/portal/$id');
        onChanged();
        return '${AppConfig.siteBase}/portal/${result.str('token')}';
      } catch (error) {
        if (context.mounted) toast(context, ApiException.from(error).message, error: true);
        return null;
      }
    }

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Expanded(child: Text('Contract', style: theme.textTheme.titleSmall)),
            StatusPill(
              signature != null ? 'Signed' : L.of(L.contractStatusLabels, p.str('contractStatus', 'draft')),
              tone: signature != null ? Tone.success : Tone.neutral,
            ),
          ]),
          if (signature != null)
            Padding(
              padding: const EdgeInsets.only(top: 6),
              child: Text('Signed by ${signature.str('name')} on ${Fmt.dateTime(signature.date('signedAt'))}', style: theme.textTheme.bodySmall),
            ),
          SwitchListTile(contentPadding: EdgeInsets.zero, title: const Text('Show on the client portal'), value: p.flag('contractVisible', true), onChanged: (v) => patch({'visible': v})),
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Ask the client to sign'),
            value: p.flag('contractRequireSignature'),
            onChanged: (v) => patch({'requireSignature': v}),
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Portal PIN'),
            subtitle: Text(p.strOrNull('portalPin') ?? 'Not set'),
            trailing: const Icon(Icons.edit_rounded),
            onTap: () async {
              final controller = TextEditingController(text: p.str('portalPin'));
              final ok = await showAppSheet<bool>(
                context,
                builder: (_) => FormSheet(
                  title: 'Portal PIN',
                  subtitle: '4 digits the client enters to open their portal. Leave empty for no PIN.',
                  onSubmit: () => api.patch('/studio/projects/$id/contract', {'pin': controller.text.trim().isEmpty ? null : controller.text.trim()}),
                  children: [AppTextField(controller: controller, label: 'PIN', keyboard: TextInputType.number)],
                ),
              );
              if (ok == true) onChanged();
            },
          ),
          ListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Terms'),
            subtitle: Text(
              p.strOrNull('contractTerms') ?? (data.obj('studio').objOrNull('contractTemplate') == null ? 'Using the default terms' : 'Using your contract template'),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
            trailing: const Icon(Icons.edit_rounded),
            onTap: () async {
              final controller = TextEditingController(text: p.str('contractTerms'));
              final ok = await showAppSheet<bool>(
                context,
                builder: (_) => FormSheet(
                  title: 'Contract terms for this project',
                  subtitle: 'Leave empty to use your template from Settings.',
                  onSubmit: () => api.patch('/studio/projects/$id/contract', {'terms': textOrNull(controller)}),
                  children: [AppTextField(controller: controller, label: 'Terms', maxLines: 10)],
                ),
              );
              if (ok == true) onChanged();
            },
          ),
        ]),
      ),
      const SizedBox(height: Space.md),
      FilledButton.icon(
        icon: const Icon(Icons.send_rounded),
        label: Text(p.strOrNull('contractSentAt') == null ? 'Send to client' : 'Send again'),
        onPressed: () async {
          if (await runAction(context, () => api.post('/studio/requests/contract/$id/send'), success: 'Contract sent to the client')) onChanged();
        },
      ),
      const SizedBox(height: Space.sm),
      Row(children: [
        Expanded(
          child: OutlinedButton.icon(
            icon: const Icon(Icons.copy_rounded, size: 18),
            label: const Text('Copy link'),
            onPressed: () async {
              final url = await ensureLink();
              if (url != null && context.mounted) await Contact.copy(context, url, 'Client link copied');
            },
          ),
        ),
        const SizedBox(width: 8),
        Expanded(
          child: OutlinedButton.icon(
            icon: const Icon(Icons.share_rounded, size: 18),
            label: const Text('Share'),
            onPressed: () async {
              final url = await ensureLink();
              if (url != null) {
                await SharePlus.instance.share(ShareParams(text: 'Hi ${p.str('clientName')}, here are your project details and contract: $url${p.strOrNull('portalPin') == null ? '' : '\nPIN: ${p.str('portalPin')}'}'));
              }
            },
          ),
        ),
      ]),
      if (signature != null) ...[
        const SizedBox(height: Space.sm),
        TextButton(
          onPressed: () async {
            final sure = await confirmSheet(context, title: 'Ask the client to sign again?', message: 'Their current signature is cleared.', confirmLabel: 'Reset signature', destructive: true);
            if (sure) await patch({'resetSignature': true}, 'Signature cleared');
          },
          child: const Text('Ask to sign again'),
        ),
      ],
    ]);
  }
}
