import 'package:fl_chart/fl_chart.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'profile_shared.dart';

final profileInsightsProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, range) => ref.watch(apiProvider).get('/mobile/profile/insights', query: {'range': range}),
);

/// src/lib/dashboard-overview-range.ts
const _ranges = {'1m': '1 Month', '3m': '3 Months', '6m': '6 Months', '1y': 'This Year'};

const _callColor = AppColors.primary;
const _emailColor = AppColors.violet;

/// The web's /studio/profile/insights: ranking tips, stats, views chart,
/// contact breakdown, recent activity.
class ProfileInsightsScreen extends ConsumerStatefulWidget {
  const ProfileInsightsScreen({super.key, this.initialRange});

  final String? initialRange;

  @override
  ConsumerState<ProfileInsightsScreen> createState() => _ProfileInsightsScreenState();
}

class _ProfileInsightsScreenState extends ConsumerState<ProfileInsightsScreen> {
  late String _range = _ranges.containsKey(widget.initialRange) ? widget.initialRange! : '1m';

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(profileInsightsProvider(_range));
    final slug = data.value?.strOrNull('publicSlug');
    return AppPage(
      title: 'Profile insights',
      subtitle: "How your Photographers4U profile is performing and who's reaching out.",
      header: const ProfileTabs(active: '/profile/insights'),
      actions: [
        if (slug != null)
          IconButton(
            tooltip: 'View public profile',
            onPressed: () => Contact.url(context, publicProfileUrl(slug)),
            icon: const Icon(Icons.open_in_new_rounded),
          ),
      ],
      onRefresh: () async => ref.invalidate(profileInsightsProvider),
      slivers: [
        SliverToBoxAdapter(
          child: Padding(
            padding: const EdgeInsets.only(top: Space.sm),
            child: OneLine(child: ChipsBar<String>(
              options: [for (final e in _ranges.entries) ChipOption(e.key, e.value)],
              selected: _range,
              onSelected: (r) => setState(() => _range = r),
            )),
          ),
        ),
        ...asyncSlivers(data, onRetry: () => ref.invalidate(profileInsightsProvider), (json) {
          final tips = json.objOrNull('tips');
          final overview = json.obj('overview');
          final counts = overview.obj('counts');
          final calls = counts.integer('contactCalls');
          final emails = counts.integer('contactEmails');
          final recent = overview.list('recentContactEvents');
          final series = overview.list('viewSeries');
          return [
            if (tips != null) PageSliver(top: Space.lg, child: _RankingTips(tips: tips)),
            PageSliver(
              top: Space.lg,
              child: TileGrid(children: [
                StatTile(label: 'Profile views', value: Fmt.count(counts.integer('views')), caption: 'In selected range', icon: Icons.visibility_outlined, tone: Tone.primary),
                StatTile(label: 'Contact clicks', value: Fmt.count(calls + emails), caption: '$calls calls · $emails emails', icon: Icons.phone_outlined, tone: Tone.success),
                StatTile(label: 'Saved by', value: Fmt.count(overview.integer('savedByCount')), caption: 'Users who wishlisted you', icon: Icons.bookmark_outline_rounded, tone: Tone.violet),
                StatTile(
                  label: 'Portfolio images',
                  value: Fmt.count(overview.integer('portfolioImageCount')),
                  icon: Icons.collections_outlined,
                  onTap: () => context.go('/profile/portfolio'),
                ),
              ]),
            ),
            PageSliver(top: Space.xl, child: const SectionHeader('Profile views over time')),
            PageSliver(
              child: SectionCard(
                child: SizedBox(
                  height: 200,
                  child: series.isEmpty
                      ? Center(child: Text('No views in this range yet.', style: Theme.of(context).textTheme.bodySmall))
                      : _ViewsChart(series: series, range: _range),
                ),
              ),
            ),
            PageSliver(top: Space.xl, child: const SectionHeader('Contact breakdown')),
            PageSliver(child: SectionCard(child: _ContactDonut(calls: calls, emails: emails))),
            PageSliver(top: Space.xl, child: const SectionHeader('Recent activity')),
            PageSliver(
              child: SectionCard(
                child: recent.isEmpty
                    ? Text('No contact activity yet.', style: Theme.of(context).textTheme.bodySmall)
                    : Column(children: [
                        for (final event in recent)
                          InfoRow(
                            icon: event.str('eventType') == 'contact_call' ? Icons.call_outlined : Icons.mail_outline_rounded,
                            text: 'Someone ${event.str('eventType') == 'contact_call' ? 'called' : 'emailed'} you · ${Fmt.ago(event.date('createdAt'))}',
                          ),
                      ]),
              ),
            ),
          ];
        }),
      ],
    );
  }
}

class _RankingTips extends StatelessWidget {
  const _RankingTips({required this.tips});

  final Json tips;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final parts = tips.obj('parts');
    final checks = tips.list('checks');
    final missing = checks.where((c) => !c.flag('done')).length;
    final ratingCount = tips.integer('ratingCount');
    final answered = tips.numOrNull('answered');
    final rows = [
      ('Complete profile', parts.number('profile'), missing > 0 ? '$missing thing${missing == 1 ? '' : 's'} missing' : 'All done', '/profile'),
      (
        'Client reviews',
        parts.number('rating'),
        ratingCount > 0 ? '$ratingCount review${ratingCount == 1 ? '' : 's'}. More good reviews help most.' : 'Ask finished clients for a review',
        '/reviews',
      ),
      (
        'Replying to enquiries',
        parts.number('responsiveness'),
        answered == null ? 'No P4U enquiries yet' : '${(answered * 100).round()}% answered within 2 days',
        '/enquiries',
      ),
      ('Recent activity', parts.number('activity'), parts.number('activity') >= 1 ? 'Active this month' : 'Update your portfolio or use Studio', '/profile/portfolio'),
    ];
    Color barColor(double v) => v >= 0.75 ? AppColors.success : (v >= 0.4 ? AppColors.warning : AppColors.danger);
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Row(children: [
                Icon(Icons.trending_up_rounded, size: 18, color: theme.colorScheme.primary),
                const SizedBox(width: 6),
                Flexible(child: Text('How to rank higher in search', style: theme.textTheme.titleSmall)),
              ]),
              const SizedBox(height: 4),
              Text('Clients see “Recommended” photographers first. This is what puts you there. Scores update every night.',
                  style: theme.textTheme.bodySmall),
            ]),
          ),
          const SizedBox(width: Space.md),
          Text.rich(TextSpan(children: [
            TextSpan(text: '${tips.number('score').round()}', style: theme.textTheme.headlineSmall?.copyWith(fontWeight: FontWeight.w600)),
            TextSpan(text: '/100', style: theme.textTheme.bodySmall),
          ])),
        ]),
        const SizedBox(height: Space.md),
        for (final row in rows)
          InkWell(
            onTap: () => context.go(row.$4),
            borderRadius: BorderRadius.circular(Radii.sm),
            child: Padding(
              padding: const EdgeInsets.symmetric(vertical: 6),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Expanded(child: Text(row.$1, style: const TextStyle(fontWeight: FontWeight.w500))),
                  Text('${(row.$2 * 100).round()}%', style: theme.textTheme.bodySmall),
                  const Icon(Icons.chevron_right_rounded, size: 18),
                ]),
                const SizedBox(height: 4),
                ProgressLine(value: row.$2, color: barColor(row.$2)),
                const SizedBox(height: 4),
                Text(row.$3, style: theme.textTheme.bodySmall),
              ]),
            ),
          ),
        if (missing > 0) ...[
          const Divider(height: Space.xl),
          Text('FINISH YOUR PROFILE', style: theme.textTheme.labelSmall),
          const SizedBox(height: Space.sm),
          for (final check in checks)
            Padding(
              padding: const EdgeInsets.symmetric(vertical: 2),
              child: Row(children: [
                Icon(
                  check.flag('done') ? Icons.check_circle_rounded : Icons.circle_outlined,
                  size: 16,
                  color: check.flag('done') ? AppColors.success : AppColors.faint,
                ),
                const SizedBox(width: Space.sm),
                Expanded(
                  child: Text(check.str('label'),
                      style: check.flag('done') ? theme.textTheme.bodySmall : theme.textTheme.bodyMedium),
                ),
              ]),
            ),
        ],
      ]),
    );
  }
}

class _ViewsChart extends StatelessWidget {
  const _ViewsChart({required this.series, required this.range});

  final List<Json> series;
  final String range;

  @override
  Widget build(BuildContext context) {
    final primary = Theme.of(context).colorScheme.primary;
    final labelFormat = range == '1m' ? DateFormat('d MMM', 'en_IN') : DateFormat('MMM', 'en_IN');
    final dates = [for (final p in series) p.date('date')];
    final step = (series.length / 4).ceil().clamp(1, 1000);
    final maxY = series.map((p) => p.number('count')).fold<double>(0, (a, b) => b > a ? b : a);
    return LineChart(LineChartData(
      minY: 0,
      maxY: maxY < 4 ? 4 : maxY * 1.15,
      gridData: FlGridData(
        drawVerticalLine: false,
        getDrawingHorizontalLine: (_) => FlLine(color: Theme.of(context).colorScheme.outline.withValues(alpha: 0.4), strokeWidth: 1),
      ),
      borderData: FlBorderData(show: false),
      titlesData: FlTitlesData(
        topTitles: const AxisTitles(),
        rightTitles: const AxisTitles(),
        leftTitles: AxisTitles(
          sideTitles: SideTitles(
            showTitles: true,
            reservedSize: 32,
            getTitlesWidget: (value, meta) => SideTitleWidget(
              meta: meta,
              child: Text(meta.formattedValue, style: Theme.of(context).textTheme.bodySmall),
            ),
          ),
        ),
        bottomTitles: AxisTitles(
          sideTitles: SideTitles(
            showTitles: true,
            reservedSize: 24,
            interval: 1,
            getTitlesWidget: (value, meta) {
              final i = value.round();
              if (i < 0 || i >= dates.length || i % step != 0 || dates[i] == null) return const SizedBox.shrink();
              return SideTitleWidget(
                meta: meta,
                child: Text(labelFormat.format(dates[i]!), style: Theme.of(context).textTheme.bodySmall),
              );
            },
          ),
        ),
      ),
      lineTouchData: LineTouchData(
        touchTooltipData: LineTouchTooltipData(
          getTooltipItems: (spots) => [
            for (final s in spots)
              LineTooltipItem(
                '${dates[s.x.round()] == null ? '' : labelFormat.format(dates[s.x.round()]!)}\n${s.y.round()} views',
                const TextStyle(color: Colors.white, fontSize: 12),
              ),
          ],
        ),
      ),
      lineBarsData: [
        LineChartBarData(
          spots: [for (var i = 0; i < series.length; i++) FlSpot(i.toDouble(), series[i].number('count'))],
          isCurved: true,
          preventCurveOverShooting: true,
          color: primary,
          barWidth: 2.4,
          dotData: const FlDotData(show: false),
          belowBarData: BarAreaData(show: true, color: primary.withValues(alpha: 0.08)),
        ),
      ],
    ));
  }
}

class _ContactDonut extends StatelessWidget {
  const _ContactDonut({required this.calls, required this.emails});

  final int calls;
  final int emails;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final total = calls + emails;
    Widget legend(Color color, String label, int value) => Padding(
          padding: const EdgeInsets.symmetric(vertical: 4),
          child: Row(children: [
            Container(width: 10, height: 10, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
            const SizedBox(width: Space.sm),
            Expanded(child: Text(label)),
            Text(Fmt.count(value), style: theme.textTheme.titleSmall),
          ]),
        );
    return Row(children: [
      SizedBox.square(
        dimension: 120,
        child: Stack(alignment: Alignment.center, children: [
          PieChart(PieChartData(
            sectionsSpace: total > 0 && calls > 0 && emails > 0 ? 2 : 0,
            centerSpaceRadius: 38,
            startDegreeOffset: -90,
            sections: total == 0
                ? [PieChartSectionData(value: 1, color: theme.colorScheme.outline.withValues(alpha: 0.5), radius: 16, showTitle: false)]
                : [
                    if (calls > 0) PieChartSectionData(value: calls.toDouble(), color: _callColor, radius: 16, showTitle: false),
                    if (emails > 0) PieChartSectionData(value: emails.toDouble(), color: _emailColor, radius: 16, showTitle: false),
                  ],
          )),
          Column(mainAxisSize: MainAxisSize.min, children: [
            Text(Fmt.count(total), style: theme.textTheme.titleMedium),
            Text('total', style: theme.textTheme.bodySmall),
          ]),
        ]),
      ),
      const SizedBox(width: Space.xl),
      Expanded(
        child: Column(mainAxisSize: MainAxisSize.min, children: [
          legend(_callColor, 'Calls', calls),
          legend(_emailColor, 'Emails', emails),
        ]),
      ),
    ]);
  }
}
