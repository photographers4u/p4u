import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/session.dart';
import '../../core/labels.dart';
import '../notifications/notifications.dart';
import 'enquiry_actions.dart';
import 'enquiry_sheet.dart';
import 'landing_page_editor.dart';

typedef EnquiryQuery = ({String? q, String? status, String? source, int limit});

final enquiriesProvider = FutureProvider.autoDispose.family<Json, EnquiryQuery>((ref, query) {
  return ref.watch(apiProvider).get('/mobile/enquiries', query: {
    'q': query.q,
    'status': query.status,
    'source': query.source,
    'limit': query.limit,
  });
});

final landingProvider = FutureProvider.autoDispose<Json>((ref) => ref.watch(apiProvider).get('/mobile/enquiries/landing-page'));

final analyticsProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, range) => ref.watch(apiProvider).get('/mobile/enquiries/analytics', query: {'range': range}),
);

Tone enquiryTone(String status) => switch (status) {
      'new' => Tone.primary,
      'proposal_sent' => Tone.violet,
      'following_up' => Tone.warning,
      'booked' => Tone.success,
      'lost' => Tone.danger,
      _ => Tone.neutral,
    };

enum _Tab { enquiries, landing, analytics }

class EnquiriesScreen extends ConsumerStatefulWidget {
  const EnquiriesScreen({super.key});

  @override
  ConsumerState<EnquiriesScreen> createState() => _EnquiriesScreenState();
}

class _EnquiriesScreenState extends ConsumerState<EnquiriesScreen> {
  _Tab _tab = _Tab.enquiries;
  String? _q;
  String? _status;
  String? _source;
  int _limit = 30;
  String _range = '30';

  EnquiryQuery get _query => (q: _q, status: _status, source: _source, limit: _limit);

  void _reload() {
    ref.invalidate(enquiriesProvider);
    ref.read(sessionProvider.notifier).refresh();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(enquiriesProvider(_query));
    final members = data.value?.list('members') ?? const <Json>[];
    return AppPage(
      title: 'Enquiries',
      actions: [
        if (data.hasValue) _AcceptingToggle(accepting: data.requireValue.flag('acceptingEnquiries', true), onChanged: _reload),
        const NotificationBell(),
      ],
      header: PinnedBar(
        child: ChipsBar<_Tab>(
          options: const [
            ChipOption(_Tab.enquiries, 'Enquiries'),
            ChipOption(_Tab.landing, 'Landing page'),
            ChipOption(_Tab.analytics, 'Analytics'),
          ],
          selected: _tab,
          onSelected: (t) => setState(() => _tab = t),
        ),
      ),
      floatingActionButton: _tab == _Tab.enquiries
          ? FloatingActionButton.extended(
              onPressed: () async {
                if (await showEnquirySheet(context, members: members)) _reload();
              },
              icon: const Icon(Icons.add_rounded),
              label: const Text('Add enquiry'),
            )
          : null,
      onRefresh: () async {
        switch (_tab) {
          case _Tab.enquiries:
            _reload();
          case _Tab.landing:
            ref.invalidate(landingProvider);
          case _Tab.analytics:
            ref.invalidate(analyticsProvider);
        }
      },
      slivers: switch (_tab) {
        _Tab.enquiries => _listSlivers(data, members),
        _Tab.landing => _landingSlivers(),
        _Tab.analytics => _analyticsSlivers(),
      },
    );
  }

  List<Widget> _listSlivers(AsyncValue<Json> data, List<Json> members) => [
        PageSliver(
          top: Space.sm,
          child: SearchField(hint: 'Search name, phone or venue', initial: _q ?? '', onChanged: (v) => setState(() => _q = v.isEmpty ? null : v)),
        ),
        ...asyncSlivers(data, onRetry: _reload, (json) {
          final counts = json.obj('counts');
          final enquiries = json.list('enquiries');
          final quotes = json.obj('quotes');
          final total = counts.values.whereType<num>().fold<num>(0, (a, b) => a + b);
          return [
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.only(top: Space.md),
                child: ChipsBar<String?>(
                  options: [
                    ChipOption(null, 'All', count: total.toInt()),
                    for (final e in L.enquiryStatusLabels.entries) ChipOption(e.key, e.value, count: counts.integer(e.key)),
                  ],
                  selected: _status,
                  onSelected: (v) => setState(() {
                    _status = v;
                    _limit = 30;
                  }),
                ),
              ),
            ),
            SliverToBoxAdapter(
              child: Padding(
                padding: const EdgeInsets.only(top: Space.sm),
                child: ChipsBar<String?>(
                  options: [
                    const ChipOption(null, 'Any source'),
                    for (final e in L.enquirySourceLabels.entries) ChipOption(e.key, e.value),
                  ],
                  selected: _source,
                  onSelected: (v) => setState(() => _source = v),
                ),
              ),
            ),
            if (enquiries.isEmpty)
              const SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(
                  icon: Icons.inbox_rounded,
                  title: 'No enquiries here',
                  message: 'New leads from your landing page, profile and Instagram land here.',
                ),
              )
            else
              PageList(
                top: Space.md,
                itemCount: enquiries.length,
                itemBuilder: (context, i) => EnquiryCard(
                  enquiry: enquiries[i],
                  quotes: quotes[enquiries[i].str('id')] is List
                      ? (quotes[enquiries[i].str('id')] as List).whereType<Map>().map((m) => m.cast<String, dynamic>()).toList()
                      : const [],
                  members: members,
                  onChanged: _reload,
                ),
              ),
            LoadMoreSliver(visible: enquiries.length >= _limit, onPressed: () => setState(() => _limit += 30)),
          ];
        }),
      ];

  List<Widget> _landingSlivers() {
    final landing = ref.watch(landingProvider);
    return asyncSlivers(landing, onRetry: () => ref.invalidate(landingProvider), (json) {
      final page = json.obj('page');
      final url = '${AppConfig.siteBase}/book/${page.str('slug')}';
      return [
        PageSliver(
          top: Space.sm,
          child: SectionCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(children: [
                  Expanded(child: Text(page.str('headline'), style: Theme.of(context).textTheme.titleMedium)),
                  StatusPill(page.flag('enabled') ? 'Live' : 'Off', tone: page.flag('enabled') ? Tone.success : Tone.neutral),
                ]),
                if (page.strOrNull('subtext') != null) ...[
                  const SizedBox(height: 4),
                  Text(page.str('subtext'), style: Theme.of(context).textTheme.bodySmall),
                ],
                const SizedBox(height: Space.md),
                Text(url, style: const TextStyle(color: AppColors.primary, fontWeight: FontWeight.w500)),
                const SizedBox(height: Space.md),
                Wrap(spacing: 8, runSpacing: 8, children: [
                  FilledButton.tonalIcon(onPressed: () => Contact.copy(context, url, 'Link copied'), icon: const Icon(Icons.copy_rounded, size: 18), label: const Text('Copy link')),
                  OutlinedButton.icon(onPressed: () => Contact.url(context, url), icon: const Icon(Icons.open_in_new_rounded, size: 18), label: const Text('Preview')),
                  OutlinedButton.icon(
                    onPressed: () async {
                      if (await showLandingEditor(context, ref, json)) ref.invalidate(landingProvider);
                    },
                    icon: const Icon(Icons.edit_rounded, size: 18),
                    label: const Text('Edit'),
                  ),
                ]),
              ],
            ),
          ),
        ),
        PageSliver(top: Space.xl, child: const SectionHeader('Tracked links')),
        PageSliver(
          child: SectionCard(
            padding: EdgeInsets.zero,
            child: Column(children: [
              for (final (label, source) in const [
                ('Instagram bio', 'instagram'),
                ('WhatsApp', 'whatsapp'),
                ('Facebook', 'facebook'),
                ('Google', 'google'),
                ('Website', 'website'),
              ])
                ListTile(
                  title: Text(label),
                  subtitle: Text('$url?src=$source', maxLines: 1, overflow: TextOverflow.ellipsis),
                  trailing: IconButton(icon: const Icon(Icons.copy_rounded), onPressed: () => Contact.copy(context, '$url?src=$source', '$label link copied')),
                ),
            ]),
          ),
        ),
      ];
    });
  }

  List<Widget> _analyticsSlivers() {
    final data = ref.watch(analyticsProvider(_range));
    return [
      SliverToBoxAdapter(
        child: Padding(
          padding: const EdgeInsets.only(top: Space.sm),
          child: ChipsBar<String>(
            options: const [ChipOption('30', '30 days'), ChipOption('90', '90 days'), ChipOption('365', '1 year'), ChipOption('all', 'All time')],
            selected: _range,
            onSelected: (v) => setState(() => _range = v),
          ),
        ),
      ),
      ...asyncSlivers(data, onRetry: () => ref.invalidate(analyticsProvider), (json) {
        final totals = json.obj('totals');
        final trend = json.list('trend');
        final bySource = json.list('bySource');
        final byCampaign = json.list('byCampaign');
        return [
          PageSliver(
            top: Space.md,
            child: TileGrid(children: [
              StatTile(label: 'Page visits', value: Fmt.count(totals.integer('visits')), icon: Icons.visibility_rounded, tone: Tone.primary),
              StatTile(label: 'Enquiries', value: Fmt.count(totals.integer('enquiries')), icon: Icons.inbox_rounded, tone: Tone.violet),
              StatTile(label: 'From landing page', value: Fmt.count(totals.integer('landingEnquiries')), icon: Icons.link_rounded),
              StatTile(
                label: 'Visit → enquiry',
                value: totals.numOrNull('conversion') == null ? '—' : '${totals.number('conversion')}%',
                icon: Icons.trending_up_rounded,
                tone: Tone.success,
              ),
            ]),
          ),
          if (trend.isNotEmpty)
            PageSliver(
              top: Space.lg,
              child: SectionCard(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  const SectionHeader('Trend'),
                  SizedBox(height: 180, child: _TrendChart(trend: trend)),
                ]),
              ),
            ),
          if (bySource.isNotEmpty) ...[
            PageSliver(top: Space.lg, child: const SectionHeader('By source')),
            PageSliver(child: _BucketList(rows: bySource, labelOf: (r) => L.of(L.enquirySourceLabels, r.str('source')))),
          ],
          if (byCampaign.isNotEmpty) ...[
            PageSliver(top: Space.lg, child: const SectionHeader('By campaign')),
            PageSliver(child: _BucketList(rows: byCampaign, labelOf: (r) => r.str('campaign', '(none)'))),
          ],
        ];
      }),
    ];
  }
}

class _AcceptingToggle extends ConsumerWidget {
  const _AcceptingToggle({required this.accepting, required this.onChanged});

  final bool accepting;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) => IconButton(
        tooltip: accepting ? 'Taking enquiries' : 'Enquiries paused',
        icon: Icon(accepting ? Icons.toggle_on_rounded : Icons.toggle_off_rounded, color: accepting ? AppColors.success : AppColors.faint, size: 32),
        onPressed: () async {
          final sure = await confirmSheet(
            context,
            title: accepting ? 'Pause new enquiries?' : 'Start taking enquiries again?',
            message: accepting
                ? 'Your landing page and profile show you are fully booked until you turn this back on.'
                : 'Clients can send you enquiries again.',
            confirmLabel: accepting ? 'Pause' : 'Resume',
          );
          if (sure && context.mounted) {
            await runAction(
              context,
              () => ref.read(apiProvider).patch('/studio/enquiry-availability', {'acceptingEnquiries': !accepting}),
              success: accepting ? 'Enquiries paused' : 'Taking enquiries again',
            );
            onChanged();
          }
        },
      );
}

class EnquiryCard extends ConsumerStatefulWidget {
  const EnquiryCard({super.key, required this.enquiry, required this.quotes, required this.members, required this.onChanged});

  final Json enquiry;
  final List<Json> quotes;
  final List<Json> members;
  final VoidCallback onChanged;

  @override
  ConsumerState<EnquiryCard> createState() => _EnquiryCardState();
}

class _EnquiryCardState extends ConsumerState<EnquiryCard> {
  bool _open = false;

  @override
  Widget build(BuildContext context) {
    final e = widget.enquiry;
    final theme = Theme.of(context);
    final status = e.str('status');
    final contact = e.str('contact');
    final isPhone = PhoneNumber.normalize(contact) != null;
    final followUps = e.list('followUps').where((f) => f.str('status') == 'pending').toList();
    final assigned = widget.members.where((m) => m.str('id') == e.strOrNull('assignedTo')).map((m) => m.str('name')).firstOrNull;
    final details = [
      if (e.strOrNull('shootType') != null) L.of(L.shootTypeLabels, e.str('shootType')),
      if (e.dayKey('eventDate') != null) Fmt.day(e.dayKey('eventDate'), style: DayStyle.short),
      if (e.numOrNull('budget') != null) Fmt.inr(e.numOrNull('budget'), compact: true),
      if (e.strOrNull('venue') != null) e.str('venue'),
    ];
    return SectionCard(
      padding: const EdgeInsets.all(Space.md + 2),
      onTap: () => setState(() => _open = !_open),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(children: [
            Avatar(name: e.str('name'), size: 38),
            const SizedBox(width: Space.md),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text(e.str('name'), style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                Text(
                  '${L.of(L.enquirySourceLabels, e.str('source'))} · ${Fmt.ago(e.date('receivedAt'))}${assigned == null ? '' : ' · $assigned'}',
                  style: theme.textTheme.bodySmall,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                ),
              ]),
            ),
            StatusPill(L.of(L.enquiryStatusLabels, status), tone: enquiryTone(status)),
          ]),
          if (details.isNotEmpty) ...[
            const SizedBox(height: Space.sm),
            Text(details.join(' · '), style: theme.textTheme.bodyMedium),
          ],
          if (followUps.isNotEmpty) ...[
            const SizedBox(height: Space.sm),
            StatusPill(
              'Follow up ${Fmt.day(followUps.first.dayKey('dueAt'), style: DayStyle.short)}${followUps.first.strOrNull('time') == null ? '' : ' · ${followUps.first.str('time')}'}',
              tone: Tone.warning,
              icon: Icons.event_rounded,
            ),
          ],
          const SizedBox(height: Space.md),
          Row(children: [
            if (isPhone) ...[
              _RoundAction(icon: Icons.call_rounded, onTap: () => Contact.call(context, contact)),
              const SizedBox(width: Space.sm),
              _RoundAction(icon: Icons.chat_rounded, color: AppColors.whatsapp, onTap: () => Contact.whatsapp(context, contact)),
            ] else
              Flexible(child: Text(contact, style: theme.textTheme.bodySmall, overflow: TextOverflow.ellipsis)),
            if (e.strOrNull('email') != null) ...[
              const SizedBox(width: Space.sm),
              _RoundAction(icon: Icons.mail_rounded, onTap: () => Contact.email(context, e.str('email'))),
            ],
            const Spacer(),
            if (widget.quotes.isNotEmpty)
              Padding(
                padding: const EdgeInsets.only(right: 4),
                child: StatusPill(Fmt.plural(widget.quotes.length, 'quote'), icon: Icons.request_quote_rounded),
              ),
            IconButton(
              icon: const Icon(Icons.more_horiz_rounded),
              onPressed: () => showEnquiryActions(context, ref, e, members: widget.members, onChanged: widget.onChanged),
            ),
          ]),
          AnimatedSize(
            duration: const Duration(milliseconds: 220),
            curve: Curves.easeOutCubic,
            child: !_open
                ? const SizedBox(width: double.infinity)
                : Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    const Divider(height: Space.xl),
                    InfoRow(icon: Icons.person_outline_rounded, text: contact),
                    if (e.strOrNull('notes') != null) InfoRow(icon: Icons.notes_rounded, text: e.str('notes')),
                    if (e.numOrNull('guests') != null) InfoRow(icon: Icons.groups_rounded, text: Fmt.plural(e.integer('guests'), 'guest')),
                    for (final q in widget.quotes)
                      InfoRow(
                        icon: Icons.request_quote_rounded,
                        text: 'Quote #${q.integer('number')} · ${Fmt.inr(q.numOrNull('total'))} · ${L.of(L.quotationStatusLabels, q.str('status'))}',
                      ),
                    for (final f in followUps)
                      InfoRow(
                        icon: Icons.event_available_rounded,
                        text: '${L.of(L.followUpModeLabels, f.str('mode'))} on ${Fmt.day(f.dayKey('dueAt'), style: DayStyle.weekdayShort)}${f.strOrNull('note') == null ? '' : ' · ${f.str('note')}'}',
                        trailing: TextButton(
                          onPressed: () async {
                            if (await showFollowUpResultSheet(context, ref, enquiryId: e.str('id'), followUp: f)) widget.onChanged();
                          },
                          child: const Text('Done?'),
                        ),
                      ),
                  ]),
          ),
        ],
      ),
    );
  }
}

class _RoundAction extends StatelessWidget {
  const _RoundAction({required this.icon, required this.onTap, this.color});

  final IconData icon;
  final VoidCallback onTap;
  final Color? color;

  @override
  Widget build(BuildContext context) {
    final c = color ?? Theme.of(context).colorScheme.primary;
    return Material(
      color: c.withValues(alpha: 0.1),
      shape: const CircleBorder(),
      child: InkWell(
        customBorder: const CircleBorder(),
        onTap: onTap,
        child: Padding(padding: const EdgeInsets.all(9), child: Icon(icon, size: 18, color: c)),
      ),
    );
  }
}

class _TrendChart extends StatelessWidget {
  const _TrendChart({required this.trend});

  final List<Json> trend;

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    LineChartBarData line(String key, Color color) => LineChartBarData(
          spots: [for (var i = 0; i < trend.length; i++) FlSpot(i.toDouble(), trend[i].number(key))],
          isCurved: true,
          color: color,
          barWidth: 2.4,
          dotData: const FlDotData(show: false),
          belowBarData: BarAreaData(show: true, color: color.withValues(alpha: 0.08)),
        );
    return LineChart(LineChartData(
      gridData: const FlGridData(show: false),
      borderData: FlBorderData(show: false),
      titlesData: const FlTitlesData(show: false),
      lineTouchData: const LineTouchData(enabled: true),
      lineBarsData: [line('visits', primary), line('enquiries', AppColors.success)],
    ));
  }
}

class _BucketList extends StatelessWidget {
  const _BucketList({required this.rows, required this.labelOf});

  final List<Json> rows;
  final String Function(Json) labelOf;

  @override
  Widget build(BuildContext context) {
    final max = rows.map((r) => r.number('visits')).fold<double>(1, (a, b) => b > a ? b : a);
    return SectionCard(
      child: Column(children: [
        for (final row in rows.take(8))
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 6),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Expanded(child: Text(labelOf(row), style: const TextStyle(fontWeight: FontWeight.w500))),
                Text('${Fmt.plural(row.integer('visits'), 'visit')} · ${Fmt.plural(row.integer('enquiries'), 'enquiry', 'enquiries')}', style: Theme.of(context).textTheme.bodySmall),
              ]),
              const SizedBox(height: 6),
              ProgressLine(value: row.number('visits') / max, color: Theme.of(context).colorScheme.primary),
            ]),
          ),
      ]),
    );
  }
}
