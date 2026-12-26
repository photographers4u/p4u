import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../notifications/notifications.dart';
import 'invoice_editor_screen.dart';
import 'invoice_widgets.dart';
import 'payment_details_sheet.dart';

typedef InvoiceQuery = ({String? status, int limit});

/// GET /mobile/invoices: { invoices, summary, projectNames, paymentDetailsReady }
final invoicesProvider = FutureProvider.autoDispose.family<Json, InvoiceQuery>(
  (ref, query) => ref.watch(apiProvider).get('/mobile/invoices', query: {'status': query.status, 'limit': query.limit}),
);

const _filters = <(String?, String)>[
  (null, 'All'),
  ('unpaid', 'Unpaid'),
  ('overdue', 'Overdue'),
  ('paid', 'Paid'),
  ('draft', 'Drafts'),
];

class InvoicesScreen extends ConsumerStatefulWidget {
  const InvoicesScreen({super.key, this.initialStatus});

  /// 'unpaid' | 'overdue' | 'paid' | 'draft'; null = all.
  final String? initialStatus;

  @override
  ConsumerState<InvoicesScreen> createState() => _InvoicesScreenState();
}

class _InvoicesScreenState extends ConsumerState<InvoicesScreen> {
  late String? _status = _filters.any((f) => f.$1 == widget.initialStatus) ? widget.initialStatus : null;
  int _limit = 30;

  void _reload() => ref.invalidate(invoicesProvider);

  Future<void> _newInvoice() async {
    final saved = await Navigator.of(context).push<bool>(
      MaterialPageRoute(builder: (_) => const InvoiceEditorScreen()),
    );
    if (saved == true) _reload();
  }

  Future<void> _paymentDetails() async {
    if (await showPaymentDetailsSheet(context)) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(invoicesProvider((status: _status, limit: _limit)));
    final summary = data.value?.obj('summary');
    final open = summary?.integer('openCount') ?? 0;
    return AppPage(
      title: 'Invoices',
      subtitle: summary == null ? null : '${Fmt.inr(summary.number('outstanding'))} to collect across ${Fmt.plural(open, 'invoice')}',
      actions: [
        IconButton(tooltip: 'Payment details', icon: const Icon(Icons.account_balance_outlined), onPressed: _paymentDetails),
        const NotificationBell(),
      ],
      header: PinnedBar(
        child: ChipsBar<String?>(
          options: [for (final f in _filters) ChipOption(f.$1, f.$2)],
          selected: _status,
          onSelected: (v) => setState(() {
            _status = v;
            _limit = 30;
          }),
        ),
      ),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: _newInvoice,
        icon: const Icon(Icons.add_rounded),
        label: const Text('New invoice'),
      ),
      onRefresh: () async => _reload(),
      slivers: asyncSlivers(data, onRetry: _reload, (json) {
        final summary = json.obj('summary');
        final invoices = json.list('invoices');
        final names = json.obj('projectNames');
        final claims = invoices.where((i) => i['clientClaim'] != null && i.number('balance') > 0).toList();
        return [
          if (!json.flag('paymentDetailsReady', true))
            PageSliver(
              top: Space.sm,
              child: SectionCard(
                color: AppColors.warningSoft,
                borderColor: const Color(0xFFFDE68A),
                child: Row(children: [
                  const Expanded(
                    child: Text(
                      'Add your UPI ID, QR or bank details so clients can pay your invoices.',
                      style: TextStyle(color: Color(0xFF78350F)),
                    ),
                  ),
                  const SizedBox(width: Space.md),
                  FilledButton(onPressed: _paymentDetails, child: const Text('Set up payments')),
                ]),
              ),
            ),
          PageSliver(
            top: Space.sm,
            child: TileGrid(columns: 3, children: [
              StatTile(label: 'Outstanding', value: Fmt.inr(summary.number('outstanding'), compact: true), tone: Tone.primary),
              StatTile(
                label: summary.integer('overdueCount') > 0 ? 'Overdue (${summary.integer('overdueCount')})' : 'Overdue',
                value: Fmt.inr(summary.number('overdue'), compact: true),
                tone: summary.number('overdue') > 0 ? Tone.danger : Tone.neutral,
                onTap: () => setState(() => _status = 'overdue'),
              ),
              StatTile(label: 'Open invoices', value: Fmt.count(summary.integer('openCount')), onTap: () => setState(() => _status = 'unpaid')),
            ]),
          ),
          if (claims.isNotEmpty)
            PageList(
              top: Space.lg,
              itemCount: claims.length,
              itemBuilder: (_, i) => ClientClaimBanner(invoice: claims[i], onChanged: _reload),
            ),
          if (invoices.isEmpty)
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.receipt_long_rounded,
                title: _status == null ? 'No invoices yet' : 'Nothing here',
                message:
                    "Open a project's Payments tab and invoice an instalment, or tap New invoice. Your client gets a link with a UPI QR and a PDF.",
                action: OutlinedButton(onPressed: () => context.go('/projects'), child: const Text('Go to projects')),
              ),
            )
          else
            PageList(
              top: Space.lg,
              itemCount: invoices.length,
              itemBuilder: (_, i) => InvoiceCard(
                invoice: invoices[i],
                projectName: names.strOrNull(invoices[i].str('projectId')),
                onChanged: _reload,
              ),
            ),
          LoadMoreSliver(visible: invoices.length >= _limit, onPressed: () => setState(() => _limit += 30)),
        ];
      }),
    );
  }
}
