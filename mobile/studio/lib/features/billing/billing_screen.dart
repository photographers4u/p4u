import 'dart:async';
import 'dart:io';

import 'package:flutter/material.dart';
import 'package:flutter_cashfree_pg_sdk/api/cfpayment/cfsubscriptioncheckoutpayment.dart';
import 'package:flutter_cashfree_pg_sdk/api/cfpaymentgateway/cfpaymentgatewayservice.dart';
import 'package:flutter_cashfree_pg_sdk/api/cfsession/cfsubssession.dart';
import 'package:flutter_cashfree_pg_sdk/utils/cfenums.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';
import 'package:share_plus/share_plus.dart';

/// GET /mobile/billing -> getBillingOverview():
/// { current, pending, plans, payments, trialEligible, configured }.
final billingProvider = FutureProvider.autoDispose<Json>((ref) => ref.watch(apiProvider).get('/mobile/billing'));

/// src/lib/plans.ts
const _statusLabels = <String, String>{
  'pending': 'Waiting for approval',
  'trialing': 'Free trial',
  'active': 'Active',
  'past_due': 'Payment failed',
  'cancelled': 'Cancelled',
  'expired': 'Expired',
  'abandoned': 'Not completed',
};
const _pastDueGraceDays = 7;

Tone _statusTone(String status) => switch (status) {
      'active' => Tone.success,
      'trialing' => Tone.primary,
      'past_due' => Tone.danger,
      _ => Tone.neutral,
    };

String _rupees(num paise) {
  final value = paise / 100;
  return value == value.roundToDouble() ? Fmt.inr(value) : '₹${value.toStringAsFixed(2)}';
}

String planPrice(num paise, String interval) => '${_rupees(paise)}/${interval == 'year' ? 'year' : 'month'}';

List<String> describeEntitlements(Json e) => [
      if (e.flag('contactSheet')) ...[
        e.integer('maxActiveSheets') > 0
            ? 'Contact Sheet: ${e.integer('maxActiveSheets')} active client selections'
            : 'Contact Sheet: unlimited client selections',
        if (e.integer('storageGb') > 0) '${e.integer('storageGb')} GB photo storage',
        if (e.flag('rawUploads')) 'RAW files (.CR3, .NEF, .ARW…)',
      ],
      if (e.number('searchBoost') > 0) 'Higher in search results',
      if (e.flag('verifiedBadge')) 'Pro badge on your profile',
    ];

String _date(Json json, String key) {
  final d = json.date(key);
  return d == null ? '—' : Fmt.day(Fmt.keyOf(d));
}

class BillingScreen extends ConsumerStatefulWidget {
  const BillingScreen({super.key});

  @override
  ConsumerState<BillingScreen> createState() => _BillingScreenState();
}

class _BillingScreenState extends ConsumerState<BillingScreen> {
  late final AppLifecycleListener _lifecycle;

  /// A checkout this screen opened in the browser; checked on return.
  String? _watching;
  String? _checkingPlan;
  bool _waiting = false;
  Timer? _poll;
  int _tries = 0;

  @override
  void initState() {
    super.initState();
    _lifecycle = AppLifecycleListener(onResume: _onResume);
  }

  @override
  void dispose() {
    _poll?.cancel();
    _lifecycle.dispose();
    super.dispose();
  }

  void _reload() => ref.invalidate(billingProvider);

  /// Back from the browser: ask Cashfree for the status (the web's
  /// CheckoutReturn), then keep checking while the bank approves.
  void _onResume() {
    final pending = _watching ?? ref.read(billingProvider).value?.objOrNull('pending')?.strOrNull('gatewayId');
    if (pending == null) {
      _reload();
      return;
    }
    _tries = 0;
    unawaited(_check(pending));
  }

  Future<void> _check(String gatewayId) async {
    _poll?.cancel();
    _tries += 1;
    try {
      final result = await ref.read(apiProvider).post('/studio/billing/checkout/$gatewayId/refresh');
      if (!mounted) return;
      final status = result.str('status');
      if (status == 'trialing' || status == 'active') {
        setState(() {
          _watching = null;
          _waiting = false;
        });
        toast(context, 'UPI Autopay is set up. Your plan is on!');
        _reload();
        return;
      }
      // Keep checking every 5 s for a few minutes while the bank approves.
      if (_tries < 36 && (result.str('gatewayStatus') == 'BANK_APPROVAL_PENDING' || _tries < 3)) {
        setState(() => _waiting = true);
        _poll = Timer(const Duration(seconds: 5), () => _check(gatewayId));
        return;
      }
      setState(() => _waiting = false);
      _reload();
    } catch (_) {
      if (mounted) {
        setState(() => _waiting = false);
        _reload();
      }
    }
  }

  /// POST /studio/billing/checkout, then Cashfree's native subscription
  /// checkout (UPI Autopay). The result comes back to this screen directly.
  Future<void> _checkout(Json plan) async {
    if (_checkingPlan != null) return;
    setState(() => _checkingPlan = plan.str('id'));
    try {
      final result = await ref.read(apiProvider).post('/studio/billing/checkout', {'planId': plan.str('id'), 'source': 'app'});
      final gatewayId = result.str('gatewayId');
      _watching = gatewayId;
      final session = CFSubscriptionSessionBuilder()
          .setEnvironment(result.str('mode') == 'sandbox' ? CFEnvironment.SANDBOX : CFEnvironment.PRODUCTION)
          .setSubscriptionId(gatewayId)
          .setSubscriptionSessionId(result.str('sessionId'))
          .build();
      final gateway = CFPaymentGatewayService();
      gateway.setCallback(
        (_) {
          if (mounted) _check(gatewayId);
        },
        (error, _) {
          if (!mounted) return;
          toast(context, error.getMessage() ?? 'Payment was not completed.', error: true);
          _check(gatewayId);
        },
      );
      gateway.doPayment(CFSubscriptionPaymentBuilder().setSession(session).build());
    } catch (error) {
      if (mounted) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted) setState(() => _checkingPlan = null);
    }
  }

  Future<void> _cancel(Json current) async {
    final done = await showAppSheet<bool>(context, builder: (_) => _CancelSheet(until: _date(current, 'currentPeriodEnd')));
    if (done == true) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(billingProvider);
    return AppPage(
      title: 'Plans & billing',
      subtitle: 'Your P4U plan, UPI Autopay and receipts.',
      onRefresh: () async => _reload(),
      slivers: asyncSlivers(data, onRetry: _reload, (json) {
        final current = json.objOrNull('current');
        final pending = json.objOrNull('pending');
        final plans = json.list('plans');
        final payments = json.list('payments');
        final trialEligible = json.flag('trialEligible');
        final configured = json.flag('configured');
        return [
          if (_waiting)
            const PageSliver(
              top: Space.sm,
              child: _Banner(
                tone: Tone.primary,
                loading: true,
                text: 'Waiting for your bank to approve UPI Autopay…',
              ),
            ),
          if (current?.str('status') == 'past_due')
            const PageSliver(
              top: Space.sm,
              child: _Banner(
                tone: Tone.danger,
                icon: Icons.warning_amber_rounded,
                text: 'Your last UPI Autopay debit failed. Cashfree will retry; keep enough money in the linked account, '
                    'or set up Autopay again below. Pro stays on for $_pastDueGraceDays days from the failed payment.',
              ),
            ),
          if (!_waiting && pending != null && current == null && pending.strOrNull('gatewayId') != null)
            PageSliver(
              top: Space.sm,
              child: _Banner(
                tone: Tone.primary,
                text: "Your UPI Autopay approval for ${pending.obj('plan').str('name')} is waiting on the bank. Pull to refresh once it's approved.",
                action: TextButton(
                  onPressed: () {
                    _tries = 0;
                    _check(pending.str('gatewayId'));
                  },
                  child: const Text('Check now'),
                ),
              ),
            ),
          PageSliver(top: Space.md, child: _CurrentPlan(current: current, onCancel: _cancel)),
          PageSliver(top: Space.xl, child: SectionHeader(current != null ? 'Change plan' : 'Upgrade')),
          if (!configured)
            const PageSliver(
              child: SectionCard(child: Text("Payments aren't switched on yet. Please check back soon.")),
            )
          else if (plans.isEmpty)
            const PageSliver(
              child: SectionCard(
                child: EmptyState(
                  icon: Icons.credit_card_rounded,
                  title: 'Plans are coming soon',
                  message: "We're getting Pro ready. You'll see it here.",
                ),
              ),
            )
          else
            PageList(
              top: 0,
              itemCount: plans.length,
              itemBuilder: (context, i) {
                final plan = plans[i];
                final samePlan = current?.str('planId') == plan.str('id');
                final isCurrent = samePlan &&
                    current?.str('provider') == 'cashfree' &&
                    {'active', 'trialing'}.contains(current?.str('status'));
                final resetup = samePlan && current?.str('status') == 'past_due';
                final label = resetup
                    ? 'Set up Autopay again'
                    : trialEligible && plan.integer('trialDays') > 0
                        ? 'Start ${plan.integer('trialDays')}-day free trial'
                        : current != null
                            ? 'Switch to ${plan.str('name')}'
                            : 'Upgrade to ${plan.str('name')}';
                return _PlanCard(
                  plan: plan,
                  isCurrent: isCurrent,
                  label: label,
                  busy: _checkingPlan == plan.str('id'),
                  onPressed: () => _checkout(plan),
                );
              },
            ),
          const PageSliver(top: Space.xl, child: SectionHeader('Billing history')),
          if (payments.isEmpty)
            const PageSliver(
              child: SectionCard(
                child: EmptyState(
                  icon: Icons.receipt_long_rounded,
                  title: 'No payments yet',
                  message: 'Each UPI Autopay debit shows here with a receipt.',
                ),
              ),
            )
          else
            PageList(
              top: 0,
              gap: Space.sm,
              itemCount: payments.length,
              itemBuilder: (context, i) => _PaymentRow(payment: payments[i]),
            ),
        ];
      }),
    );
  }
}

class _Banner extends StatelessWidget {
  const _Banner({required this.tone, required this.text, this.icon, this.loading = false, this.action});

  final Tone tone;
  final String text;
  final IconData? icon;
  final bool loading;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(Space.md),
        decoration: BoxDecoration(
          color: tone.bg,
          borderRadius: Radii.card,
          border: Border.all(color: tone.fg.withValues(alpha: 0.2)),
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            if (loading)
              Padding(
                padding: const EdgeInsets.only(top: 2, right: Space.md),
                child: SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: tone.fg)),
              )
            else if (icon != null)
              Padding(padding: const EdgeInsets.only(right: Space.md), child: Icon(icon, size: 18, color: tone.fg)),
            Expanded(child: Text(text, style: TextStyle(color: tone.fg, fontSize: 13, height: 1.4))),
            ?action,
          ],
        ),
      );
}

class _CurrentPlan extends StatelessWidget {
  const _CurrentPlan({required this.current, required this.onCancel});

  final Json? current;
  final void Function(Json current) onCancel;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final c = current;
    if (c == null) {
      return SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text('Current plan', style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.xs),
          Text('Free', style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w600)),
          const SizedBox(height: Space.xs),
          Text(
            'Enquiries, quotes, projects, invoices and your public profile are free forever. Upgrade for Contact Sheet and more.',
            style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant),
          ),
        ]),
      );
    }
    final plan = c.obj('plan');
    final status = c.str('status');
    final manual = c.str('provider') == 'manual';
    final until = _date(c, 'currentPeriodEnd');
    final price = planPrice(plan.number('pricePaise'), plan.str('interval'));
    final line = manual
        ? 'Free until $until.'
        : status == 'trialing'
            ? 'Free trial until $until. The first debit of $price is then.'
            : status == 'cancelled'
                ? 'Cancelled. Pro stays on until $until.'
                : '$price by UPI Autopay. Renews $until.';
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Current plan', style: theme.textTheme.bodySmall),
        const SizedBox(height: Space.xs),
        Row(children: [
          Flexible(child: Text(plan.str('name'), style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w600))),
          const SizedBox(width: Space.sm),
          StatusPill(manual ? 'Given by P4U' : (_statusLabels[status] ?? status), tone: manual ? Tone.success : _statusTone(status)),
        ]),
        const SizedBox(height: Space.xs),
        Text(line, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
        const SizedBox(height: Space.md),
        for (final item in describeEntitlements(plan.obj('entitlements'))) _Check(item),
        if (!manual && status != 'cancelled') ...[
          const Divider(height: Space.xl),
          Align(
            alignment: Alignment.centerLeft,
            child: TextButton(
              style: TextButton.styleFrom(foregroundColor: theme.colorScheme.onSurfaceVariant),
              onPressed: () => onCancel(c),
              child: const Text('Cancel plan'),
            ),
          ),
        ],
      ]),
    );
  }
}

class _Check extends StatelessWidget {
  const _Check(this.text);

  final String text;

  @override
  Widget build(BuildContext context) => Padding(
        padding: const EdgeInsets.symmetric(vertical: 3),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Icon(Icons.check_rounded, size: 18, color: Theme.of(context).colorScheme.primary),
          const SizedBox(width: Space.sm),
          Expanded(child: Text(text, style: Theme.of(context).textTheme.bodyMedium)),
        ]),
      );
}

class _PlanCard extends StatelessWidget {
  const _PlanCard({
    required this.plan,
    required this.isCurrent,
    required this.label,
    required this.busy,
    required this.onPressed,
  });

  final Json plan;
  final bool isCurrent;
  final String label;
  final bool busy;
  final VoidCallback onPressed;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final description = plan.strOrNull('description');
    return SectionCard(
      borderColor: isCurrent ? theme.colorScheme.primary : null,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text(plan.str('name'), style: theme.textTheme.titleMedium),
        const SizedBox(height: Space.xs),
        Text(
          planPrice(plan.number('pricePaise'), plan.str('interval')),
          style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w600),
        ),
        if (description != null) ...[
          const SizedBox(height: Space.xs),
          Text(description, style: theme.textTheme.bodySmall),
        ],
        const SizedBox(height: Space.md),
        for (final item in [...describeEntitlements(plan.obj('entitlements')), ...plan.strings('features')]) _Check(item),
        const SizedBox(height: Space.lg),
        if (isCurrent)
          Container(
            padding: const EdgeInsets.symmetric(vertical: Space.sm + 2),
            decoration: BoxDecoration(color: Tone.neutral.bg, borderRadius: Radii.field),
            child: Text('Your plan', textAlign: TextAlign.center, style: theme.textTheme.titleSmall),
          )
        else
          FilledButton(
            onPressed: busy ? null : onPressed,
            child: busy
                ? const Row(mainAxisSize: MainAxisSize.min, children: [
                    SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white)),
                    SizedBox(width: Space.sm),
                    Text('Opening UPI Autopay…'),
                  ])
                : Text(label),
          ),
        const SizedBox(height: Space.sm),
        Text(
          'UPI Autopay: approve once (₹1, refunded). Cancel anytime.',
          textAlign: TextAlign.center,
          style: theme.textTheme.bodySmall,
        ),
      ]),
    );
  }
}

class _PaymentRow extends ConsumerStatefulWidget {
  const _PaymentRow({required this.payment});

  final Json payment;

  @override
  ConsumerState<_PaymentRow> createState() => _PaymentRowState();
}

class _PaymentRowState extends ConsumerState<_PaymentRow> {
  bool _busy = false;

  String get _number => 'P4U-${widget.payment.integer('number').toString().padLeft(4, '0')}';

  /// GET /studio/billing/receipts/:id/pdf needs the bearer token, so the app
  /// downloads it and hands it to the share sheet (save, print, send).
  Future<void> _receipt() async {
    setState(() => _busy = true);
    try {
      final path = '${Directory.systemTemp.path}/$_number.pdf';
      await ref.read(apiProvider).dio.download(
            '/studio/billing/receipts/${widget.payment.str('id')}/pdf',
            path,
          );
      await SharePlus.instance.share(ShareParams(files: [XFile(path, mimeType: 'application/pdf')], title: 'Receipt $_number'));
    } catch (error) {
      if (mounted) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final p = widget.payment;
    return SectionCard(
      padding: const EdgeInsets.fromLTRB(Space.lg, Space.md, Space.sm, Space.md),
      child: Row(children: [
        Expanded(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text('${p.str('planName')} · ${_rupees(p.number('amountPaise'))}', style: theme.textTheme.titleSmall),
            const SizedBox(height: 2),
            Text(
              '$_number · Paid ${_date(p, 'paidAt')} · Covers until ${_date(p, 'periodEnd')}',
              style: theme.textTheme.bodySmall,
            ),
          ]),
        ),
        TextButton.icon(
          onPressed: _busy ? null : _receipt,
          icon: _busy
              ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.download_rounded, size: 18),
          label: const Text('Receipt'),
        ),
      ]),
    );
  }
}

/// The web's CancelPlanButton dialog. POST /studio/billing/cancel {reason}.
class _CancelSheet extends ConsumerStatefulWidget {
  const _CancelSheet({required this.until});

  final String until;

  @override
  ConsumerState<_CancelSheet> createState() => _CancelSheetState();
}

class _CancelSheetState extends ConsumerState<_CancelSheet> {
  final _reason = TextEditingController();

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Cancel your plan?',
        subtitle: 'We stop UPI Autopay now, so nothing more is debited.'
            '${widget.until == '—' ? '' : ' You keep Pro until ${widget.until}.'}',
        submitLabel: 'Cancel plan',
        destructive: true,
        onSubmit: () async {
          await ref.read(apiProvider).post('/studio/billing/cancel', {'reason': textOrNull(_reason)});
          if (context.mounted) toast(context, 'UPI Autopay stopped. No more debits.');
        },
        children: [
          AppTextField(controller: _reason, label: 'Why are you cancelling? (optional)', maxLines: 3),
          const SizedBox(height: Space.sm),
          OutlinedButton(onPressed: () => Navigator.of(context).pop(false), child: const Text('Keep plan')),
        ],
      );
}
