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

import '../../core/labels.dart';
import '../notifications/notifications.dart';
import 'transaction_sheet.dart';

typedef FinanceQuery = ({String? kind, int limit});

/// GET /mobile/finance: { overview: { totals, projects, company },
/// transactions, members, paymentModes }
final financeProvider = FutureProvider.autoDispose.family<Json, FinanceQuery>(
  (ref, query) => ref.watch(apiProvider).get('/mobile/finance', query: {'kind': query.kind, 'limit': query.limit}),
);

/// 'projects' or a transactions view: 'all' | 'payment' | 'expense' | 'payout'.
const _tabs = <(String, String)>[
  ('projects', 'By project'),
  ('all', 'All transactions'),
  ('payment', 'Client payments'),
  ('expense', 'Expenses'),
  ('payout', 'Crew payouts'),
];

Tone _kindTone(String kind) => switch (kind) {
      'payment' => Tone.success,
      'expense' => Tone.danger,
      'payout' => Tone.violet,
      _ => Tone.neutral,
    };

class FinancesScreen extends ConsumerStatefulWidget {
  const FinancesScreen({super.key, this.initialTab});

  /// One of 'projects', 'all', 'payment', 'expense', 'payout'.
  final String? initialTab;

  @override
  ConsumerState<FinancesScreen> createState() => _FinancesScreenState();
}

class _FinancesScreenState extends ConsumerState<FinancesScreen> {
  late String _tab = _tabs.any((t) => t.$1 == widget.initialTab) ? widget.initialTab! : 'projects';
  int _limit = 30;

  String? get _kind => _tab == 'projects' || _tab == 'all' ? null : _tab;

  void _reload() => ref.invalidate(financeProvider);

  Future<void> _record(String kind, Json? json) async {
    final overview = json?.obj('overview');
    final projects = {
      for (final p in overview?.list('projects') ?? const <Json>[])
        if (p.str('status') != 'archived') p.str('id'): p.str('name'),
    };
    final members = {for (final m in json?.list('members') ?? const <Json>[]) m.str('id'): m.str('name')};
    if (await showTransactionSheet(context, kind: kind, projects: projects, members: members)) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(financeProvider((kind: _kind, limit: _limit)));
    final json = data.value;
    return AppPage(
      title: 'Finances',
      subtitle: 'Client payments, crew payouts and expenses across every project.',
      actions: const [
        NotificationBell(),
      ],
      header: PinnedBar(
        child: ChipsBar<String>(
          options: [for (final t in _tabs) ChipOption(t.$1, t.$2)],
          selected: _tab,
          onSelected: (t) => setState(() {
            _tab = t;
            _limit = 30;
          }),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () => _record('payment', json),
        icon: const Icon(Icons.add_rounded),
        label: const Text('Record payment'),
      ),
      onRefresh: () async => _reload(),
      slivers: asyncSlivers(data, onRetry: _reload, (json) {
        final overview = json.obj('overview');
        return [
          PageSliver(top: Space.sm, child: _Stats(totals: overview.obj('totals'))),
          PageSliver(
            top: Space.md,
            child: Row(children: [
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _record('payout', json),
                  icon: const Icon(Icons.groups_outlined, size: 18),
                  label: const Text('Pay crew'),
                ),
              ),
              const SizedBox(width: Space.sm),
              Expanded(
                child: OutlinedButton.icon(
                  onPressed: () => _record('expense', json),
                  icon: const Icon(Icons.receipt_outlined, size: 18),
                  label: const Text('Add expense'),
                ),
              ),
            ]),
          ),
          if (_tab == 'projects') ..._projectSlivers(overview) else ..._transactionSlivers(json, overview),
        ];
      }),
    );
  }

  List<Widget> _projectSlivers(Json overview) {
    final projects = overview.list('projects');
    final company = overview.obj('company');
    final companyCost = company.number('expenses') + company.number('payouts');
    if (projects.isEmpty && companyCost == 0) {
      return const [
        SliverToBoxAdapter(
          child: EmptyState(
            icon: Icons.account_balance_wallet_outlined,
            title: 'No projects yet',
            message: 'Once you book projects, their payments and costs roll up here.',
          ),
        ),
      ];
    }
    return [
      PageList(
        top: Space.lg,
        itemCount: projects.length,
        itemBuilder: (context, i) => _ProjectMoneyCard(
          project: projects[i],
          onTap: () async {
            await context.push('/projects/${projects[i].str('id')}?tab=payments');
            if (mounted) _reload();
          },
        ),
      ),
      if (companyCost > 0)
        PageSliver(
          top: Space.md,
          child: SectionCard(
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('General studio costs', style: Theme.of(context).textTheme.titleSmall),
                  Text('Expenses and payouts not tied to a project', style: Theme.of(context).textTheme.bodySmall),
                ]),
              ),
              Text(
                Fmt.inr(companyCost),
                style: Theme.of(context).textTheme.titleSmall?.copyWith(color: AppColors.danger, fontWeight: FontWeight.w700),
              ),
            ]),
          ),
        ),
    ];
  }

  List<Widget> _transactionSlivers(Json json, Json overview) {
    final rows = json.list('transactions');
    final projectName = {for (final p in overview.list('projects')) p.str('id'): p.str('name')};
    final memberName = {for (final m in json.list('members')) m.str('id'): m.str('name')};
    if (rows.isEmpty) {
      return const [
        SliverToBoxAdapter(
          child: EmptyState(
            icon: Icons.receipt_long_outlined,
            title: 'Nothing recorded yet',
            message: 'Record payments as they come in and costs as you spend, and your profit works itself out.',
          ),
        ),
      ];
    }
    return [
      PageList(
        top: Space.lg,
        gap: Space.sm,
        itemCount: rows.length,
        itemBuilder: (context, i) => _TransactionTile(
          row: rows[i],
          projectName: projectName,
          memberName: memberName,
          onDeleted: _reload,
        ),
      ),
      LoadMoreSliver(visible: rows.length >= _limit, onPressed: () => setState(() => _limit += 30)),
    ];
  }
}

class _Stats extends StatelessWidget {
  const _Stats({required this.totals});

  final Json totals;

  @override
  Widget build(BuildContext context) {
    final net = totals.number('net');
    return Column(children: [
      TileGrid(children: [
        StatTile(label: 'Received', value: Fmt.inr(totals.number('received'), compact: true), icon: Icons.south_west_rounded, tone: Tone.success),
        StatTile(
          label: 'Balance due',
          value: Fmt.inr(totals.number('balanceDue'), compact: true),
          caption: 'Not yet collected',
          icon: Icons.schedule_rounded,
          tone: Tone.warning,
        ),
        StatTile(label: 'Crew payouts', value: Fmt.inr(totals.number('payouts'), compact: true), icon: Icons.groups_outlined, tone: Tone.primary),
        StatTile(label: 'Expenses', value: Fmt.inr(totals.number('expenses'), compact: true), icon: Icons.receipt_outlined),
      ]),
      const SizedBox(height: Space.md),
      SizedBox(
        width: double.infinity,
        child: StatTile(
        label: 'Net profit',
        value: Fmt.inr(net),
        caption: 'Received − payouts − expenses',
        icon: Icons.trending_up_rounded,
        tone: net < 0 ? Tone.danger : Tone.success,
        ),
      ),
    ]);
  }
}

class _ProjectMoneyCard extends StatelessWidget {
  const _ProjectMoneyCard({required this.project, required this.onTap});

  final Json project;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final p = project;
    final theme = Theme.of(context);
    final balance = p.number('balance');
    final net = p.number('net');
    final value = p.number('value');
    final received = p.number('received');
    Widget cell(String label, num amount, {Color? color}) => Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(label.toUpperCase(), style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
            const SizedBox(height: 2),
            FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Text(Fmt.inr(amount), style: theme.textTheme.titleSmall?.copyWith(color: color, fontWeight: FontWeight.w600)),
            ),
          ]),
        );
    return SectionCard(
      onTap: onTap,
      padding: const EdgeInsets.all(Space.md + 2),
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(p.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
              Text(
                '${p.str('clientName')} · ${L.of(L.projectStatusLabels, p.str('status'))}',
                style: theme.textTheme.bodySmall,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ]),
          ),
          Icon(Icons.chevron_right_rounded, color: theme.colorScheme.onSurfaceVariant),
        ]),
        if (value > 0) ...[
          const SizedBox(height: Space.sm),
          ProgressLine(value: received / value),
        ],
        const SizedBox(height: Space.md),
        Row(children: [
          cell('Value', value),
          cell('Received', received, color: AppColors.success),
          cell('Balance', balance, color: balance > 0 ? AppColors.warning : null),
          cell('Net', net, color: net < 0 ? AppColors.danger : null),
        ]),
      ]),
    );
  }
}

class _TransactionTile extends ConsumerWidget {
  const _TransactionTile({required this.row, required this.projectName, required this.memberName, required this.onDeleted});

  final Json row;
  final Map<String, String> projectName;
  final Map<String, String> memberName;
  final VoidCallback onDeleted;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final kind = row.str('kind');
    final isIn = kind == 'payment';
    final projectId = row.strOrNull('projectId');
    final title = kind == 'payout'
        ? (memberName[row.str('memberId')] ?? 'Removed')
        : projectId != null
            ? (projectName[projectId] ?? '—')
            : 'General';
    final details = [
      if (kind == 'payout' && projectId != null) ?projectName[projectId],
      if (row.strOrNull('category') != null) L.of(L.expenseCategoryLabels, row.str('category')),
      ?row.strOrNull('description'),
    ];
    final tone = _kindTone(kind);
    return SectionCard(
      padding: const EdgeInsets.fromLTRB(Space.md + 2, Space.md, Space.xs, Space.md),
      onTap: projectId == null ? null : () => context.push('/projects/$projectId?tab=payments'),
      child: Row(children: [
        Container(
          padding: const EdgeInsets.all(8),
          decoration: BoxDecoration(color: tone.bg, shape: BoxShape.circle),
          child: Icon(isIn ? Icons.south_west_rounded : Icons.north_east_rounded, size: 18, color: tone.fg),
        ),
        const SizedBox(width: Space.md),
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(title, style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
            Text(
              [
                L.of(L.transactionKindLabels, kind),
                Fmt.day(row.dayKey('date')),
                L.of(L.paymentModeLabels, row.str('mode')),
              ].join(' · '),
              style: theme.textTheme.bodySmall,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
            if (details.isNotEmpty)
              Text(details.join(' · '), style: theme.textTheme.bodySmall, maxLines: 2, overflow: TextOverflow.ellipsis),
          ]),
        ),
        const SizedBox(width: Space.sm),
        Text(
          '${isIn ? '+' : '−'}${Fmt.inr(row.number('amount'))}',
          style: theme.textTheme.titleSmall?.copyWith(
            fontWeight: FontWeight.w700,
            color: isIn ? AppColors.success : null,
          ),
        ),
        IconButton(
          tooltip: 'Delete',
          icon: const Icon(Icons.delete_outline_rounded, size: 20),
          onPressed: () async {
            final sure = await confirmSheet(
              context,
              title: 'Delete this ${L.of(L.transactionKindLabels, kind).toLowerCase()}?',
              message: isIn
                  ? '${Fmt.inr(row.number('amount'))} comes out of Finances. If it was recorded on an invoice, it comes off that invoice too.'
                  : '${Fmt.inr(row.number('amount'))} comes out of Finances.',
              confirmLabel: 'Delete',
              destructive: true,
            );
            if (sure && context.mounted &&
                await runAction(context, () => ref.read(apiProvider).delete('/studio/finance/${row.str('id')}'), success: 'Deleted')) {
              onDeleted();
            }
          },
        ),
      ]),
    );
  }
}
