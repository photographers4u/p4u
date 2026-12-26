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

import '../../core/auth/session.dart';
import '../../core/labels.dart';

/// GET /mobile/reviews -> { reviews, rating: {slug, isPublished, average, count} }.
final reviewsProvider = FutureProvider.autoDispose<Json>((ref) => ref.watch(apiProvider).get('/mobile/reviews'));

const _star = Color(0xFFF59E0B);

String _reviewMessage(String clientName, String studioName) =>
    'Hi $clientName, thank you for choosing $studioName! It would mean a lot if you could leave us a quick review:';

String _reviewUrl(Json review) =>
    review.strOrNull('link') ?? '${AppConfig.siteBase}/review/${review.str('token')}';

class ReviewsScreen extends ConsumerWidget {
  const ReviewsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(reviewsProvider);
    final me = ref.watch(meProvider);
    final studioName = me.studioName ?? me.name;
    void reload() => ref.invalidate(reviewsProvider);
    final rating = data.value?.obj('rating');
    final slug = rating?.strOrNull('slug');
    return AppPage(
      title: 'Reviews',
      subtitle: 'Verified reviews from your clients, shown on your public profile.',
      actions: [
        if (rating != null && rating.flag('isPublished') && slug != null)
          TextButton(
            onPressed: () => Contact.url(context, '${AppConfig.siteBase}/p/$slug'),
            child: const Text('View profile'),
          ),
      ],
      onRefresh: () async => reload(),
      floatingActionButton: FloatingActionButton.extended(
        onPressed: () async {
          if (await askForReview(context, ref, studioName: studioName)) reload();
        },
        icon: const Icon(Icons.star_outline_rounded),
        label: const Text('Ask for a review'),
      ),
      slivers: asyncSlivers(data, onRetry: reload, (json) {
        final reviews = json.list('reviews');
        final rating = json.obj('rating');
        final published = reviews.where((r) => r.str('status') == 'published').toList();
        final hidden = reviews.where((r) => r.str('status') == 'hidden').toList();
        final waiting = reviews.where((r) => r.str('status') == 'requested').toList();
        final shown = [...published, ...hidden];
        final average = rating.numOrNull('average');
        return [
          PageSliver(
            top: Space.sm,
            child: TileGrid(columns: 3, children: [
              StatTile(
                label: 'Average',
                value: average == null || average == 0 ? '—' : '${average.toStringAsFixed(1)} ★',
                icon: Icons.star_rounded,
                tone: Tone.warning,
              ),
              StatTile(label: 'Published', value: '${published.length}', icon: Icons.thumb_up_alt_rounded, tone: Tone.success),
              StatTile(label: 'Waiting', value: '${waiting.length}', icon: Icons.schedule_rounded),
            ]),
          ),
          if (!rating.flag('isPublished'))
            PageSliver(
              top: Space.md,
              child: SectionCard(
                color: AppColors.warningSoft,
                borderColor: const Color(0xFFFDE68A),
                child: const Text(
                  'Reviews show on your Photographers4U profile. Publish your profile so clients can leave one.',
                  style: TextStyle(color: Color(0xFF78350F), fontSize: 13),
                ),
              ),
            ),
          const PageSliver(top: Space.xl, child: SectionHeader('From your clients')),
          PageSliver(
            child: Text(
              "Mark a project completed and we'll email the client a review link 3 days later. Or tap \"Ask for a review\" on any project.",
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
          if (shown.isEmpty)
            PageSliver(
              top: Space.md,
              child: SectionCard(
                child: EmptyState(
                  icon: Icons.star_rounded,
                  title: 'No reviews yet',
                  message: 'Open a project and tap "Ask for a review", then share the link on WhatsApp.',
                  action: FilledButton.tonal(onPressed: () => context.go('/projects'), child: const Text('Go to projects')),
                ),
              ),
            )
          else
            PageList(
              top: Space.md,
              itemCount: shown.length,
              itemBuilder: (context, i) => _ReviewCard(review: shown[i], onChanged: reload),
            ),
          if (waiting.isNotEmpty) ...[
            const PageSliver(top: Space.xl, child: SectionHeader('Waiting on clients')),
            PageSliver(
              child: Text("Links you've sent that haven't been used yet.", style: Theme.of(context).textTheme.bodySmall),
            ),
            PageList(
              top: Space.md,
              itemCount: waiting.length,
              itemBuilder: (context, i) => _WaitingCard(review: waiting[i], studioName: studioName),
            ),
          ],
        ];
      }),
    );
  }
}

class Stars extends StatelessWidget {
  const Stars({super.key, required this.value, this.size = 16});

  final int value;
  final double size;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          for (var i = 1; i <= 5; i++)
            Icon(i <= value ? Icons.star_rounded : Icons.star_outline_rounded, size: size, color: i <= value ? _star : AppColors.faint),
        ],
      );
}

class _ReviewCard extends ConsumerWidget {
  const _ReviewCard({required this.review, required this.onChanged});

  final Json review;
  final VoidCallback onChanged;

  Future<void> _remove(BuildContext context, WidgetRef ref) async {
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/reviews/${review.str('id')}/reply', {'reply': null}),
      success: 'Reply removed',
    );
    if (ok) onChanged();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final r = review;
    final reply = r.strOrNull('reply');
    final shootType = r.strOrNull('shootType');
    final when = r.date('submittedAt') ?? r.date('createdAt');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Stars(value: r.integer('rating')),
          const Spacer(),
          Text(when == null ? '' : Fmt.day(Fmt.keyOf(when)), style: theme.textTheme.bodySmall),
        ]),
        const SizedBox(height: Space.sm),
        Text.rich(
          TextSpan(children: [
            TextSpan(text: r.strOrNull('displayName') ?? r.str('clientName')),
            if (shootType != null)
              TextSpan(text: '  ·  ${L.of(L.shootTypeLabels, shootType)}', style: theme.textTheme.bodySmall),
          ]),
          style: theme.textTheme.titleSmall,
        ),
        if (r.str('status') == 'hidden') ...[
          const SizedBox(height: Space.xs),
          StatusPill(
            r.strOrNull('hiddenReason') == null ? 'Hidden by P4U' : 'Hidden by P4U: ${r.str('hiddenReason')}',
          ),
        ],
        if (r.strOrNull('text') != null) ...[
          const SizedBox(height: Space.sm),
          Text(r.str('text'), style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
        ],
        const SizedBox(height: Space.md),
        if (reply != null)
          Container(
            width: double.infinity,
            padding: const EdgeInsets.all(Space.md),
            decoration: BoxDecoration(color: Tone.neutral.bg, borderRadius: Radii.field),
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text('Your reply', style: theme.textTheme.labelSmall?.copyWith(color: AppColors.muted)),
              const SizedBox(height: Space.xs),
              Text(reply, style: theme.textTheme.bodyMedium),
              const SizedBox(height: Space.xs),
              Row(children: [
                TextButton(
                  onPressed: () async {
                    if (await _showReplySheet(context, r)) onChanged();
                  },
                  child: const Text('Edit'),
                ),
                TextButton(
                  style: TextButton.styleFrom(foregroundColor: AppColors.danger),
                  onPressed: () => _remove(context, ref),
                  child: const Text('Remove'),
                ),
              ]),
            ]),
          )
        else
          OutlinedButton.icon(
            onPressed: () async {
              if (await _showReplySheet(context, r)) onChanged();
            },
            icon: const Icon(Icons.format_quote_rounded, size: 18),
            label: const Text('Reply'),
          ),
      ]),
    );
  }
}

/// PUT /studio/reviews/:id/reply {reply} (reviewReplySchema, max 1000).
Future<bool> _showReplySheet(BuildContext context, Json review) async =>
    await showAppSheet<bool>(context, builder: (_) => _ReplyForm(review: review)) == true;

class _ReplyForm extends ConsumerStatefulWidget {
  const _ReplyForm({required this.review});

  final Json review;

  @override
  ConsumerState<_ReplyForm> createState() => _ReplyFormState();
}

class _ReplyFormState extends ConsumerState<_ReplyForm> {
  late final _reply = TextEditingController(text: widget.review.str('reply'));

  @override
  void dispose() {
    _reply.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Reply to ${widget.review.strOrNull('displayName') ?? widget.review.str('clientName')}',
        subtitle: 'Your thank-you shows publicly under their review.',
        submitLabel: 'Post reply',
        onSubmit: () async {
          await ref.read(apiProvider).put('/studio/reviews/${widget.review.str('id')}/reply', {'reply': _reply.text.trim()});
          if (context.mounted) toast(context, 'Reply posted');
        },
        children: [
          TextFormField(
            controller: _reply,
            autofocus: true,
            maxLines: 5,
            minLines: 3,
            maxLength: 1000,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(hintText: 'Thank you so much! It was a joy to shoot your wedding…'),
            validator: (v) => (v ?? '').trim().isEmpty ? 'Write a reply' : null,
          ),
        ],
      );
}

class _WaitingCard extends StatelessWidget {
  const _WaitingCard({required this.review, required this.studioName});

  final Json review;
  final String studioName;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final r = review;
    final asked = r.date('requestedAt');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        InkWell(
          onTap: () => context.push('/projects/${r.str('projectId')}'),
          child: Text(r.str('clientName'), style: theme.textTheme.titleSmall?.copyWith(decoration: TextDecoration.underline)),
        ),
        Text(
          'Asked ${asked == null ? '—' : Fmt.day(Fmt.keyOf(asked))}${r.date('emailedAt') != null ? ' · emailed' : ''}',
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: Space.md),
        ShareLinkBox(url: _reviewUrl(r), message: _reviewMessage(r.str('clientName'), studioName)),
      ]),
    );
  }
}

/// Copy / open / WhatsApp / share for a client-facing link (the web's ShareLink).
class ShareLinkBox extends StatelessWidget {
  const ShareLinkBox({super.key, required this.url, required this.message, this.phone});

  final String url;
  final String message;
  final String? phone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final text = '$message $url';
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Container(
        padding: const EdgeInsets.only(left: Space.md),
        decoration: BoxDecoration(
          color: Tone.neutral.bg,
          borderRadius: Radii.field,
          border: Border.all(color: theme.colorScheme.outline.withValues(alpha: 0.6)),
        ),
        child: Row(children: [
          Expanded(child: Text(url, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall)),
          IconButton(tooltip: 'Open link', icon: const Icon(Icons.open_in_new_rounded, size: 18), onPressed: () => Contact.url(context, url)),
          IconButton(
            tooltip: 'Share',
            icon: const Icon(Icons.ios_share_rounded, size: 18),
            onPressed: () => SharePlus.instance.share(ShareParams(text: text)),
          ),
        ]),
      ),
      const SizedBox(height: Space.sm),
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
            style: FilledButton.styleFrom(backgroundColor: AppColors.success),
            onPressed: () => phone != null
                ? Contact.whatsapp(context, phone!, text: text)
                : Contact.url(context, 'https://wa.me/?text=${Uri.encodeComponent(text)}'),
            icon: const Icon(Icons.chat_rounded, size: 18),
            label: const Text('WhatsApp'),
          ),
        ),
      ]),
    ]);
  }
}

/// "Ask for a review": pick a project (or pass one), POST
/// /studio/reviews/request/:projectId, then share the one-time link.
/// Returns whether a link was created.
Future<bool> askForReview(
  BuildContext context,
  WidgetRef ref, {
  required String studioName,
  Json? project,
}) async {
  final picked = project ?? await showAppSheet<Json>(context, builder: (_) => const _ProjectPicker());
  if (picked == null || !context.mounted) return false;
  Json result;
  try {
    result = await ref.read(apiProvider).post('/studio/reviews/request/${picked.str('id')}');
  } catch (error) {
    if (context.mounted) toast(context, ApiException.from(error).message, error: true);
    return false;
  }
  if (!context.mounted) return true;
  final clientName = picked.str('clientName');
  if (result.flag('emailed')) toast(context, 'Emailed $clientName the link');
  if (result.str('status') != 'requested') {
    toast(context, '$clientName has already reviewed this project');
    return true;
  }
  await showAppSheet<void>(
    context,
    builder: (sheetContext) {
      final theme = Theme.of(sheetContext);
      return Padding(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Ask $clientName for a review', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text('Their review goes live on your Photographers4U profile. The link works once.', style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.lg),
          ShareLinkBox(
            url: '${AppConfig.siteBase}${result.str('path')}',
            phone: picked.strOrNull('clientPhone'),
            message: _reviewMessage(clientName, studioName),
          ),
        ]),
      );
    },
  );
  return true;
}

class _ProjectPicker extends ConsumerStatefulWidget {
  const _ProjectPicker();

  @override
  ConsumerState<_ProjectPicker> createState() => _ProjectPickerState();
}

class _ProjectPickerState extends ConsumerState<_ProjectPicker> {
  String? _q;
  late Future<Json> _load = _fetch();

  Future<Json> _fetch() => ref.read(apiProvider).get('/mobile/projects', query: {'q': _q, 'limit': 50});

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Text('Ask for a review', style: theme.textTheme.titleLarge),
        const SizedBox(height: Space.xs),
        Text('Pick the project. We email the client when we have their address.', style: theme.textTheme.bodySmall),
        const SizedBox(height: Space.md),
        SearchField(
          hint: 'Search project or client',
          onChanged: (v) => setState(() {
            _q = v.isEmpty ? null : v;
            _load = _fetch();
          }),
        ),
        const SizedBox(height: Space.sm),
        ConstrainedBox(
          constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.5),
          child: FutureBuilder<Json>(
            future: _load,
            builder: (context, snap) {
              if (snap.hasError) {
                return Padding(
                  padding: const EdgeInsets.all(Space.xl),
                  child: Text(ApiException.from(snap.error!).message, textAlign: TextAlign.center),
                );
              }
              if (!snap.hasData) {
                return const Padding(padding: EdgeInsets.all(Space.xl), child: Center(child: CircularProgressIndicator()));
              }
              final projects = snap.data!.list('projects');
              if (projects.isEmpty) {
                return const Padding(padding: EdgeInsets.all(Space.xl), child: Text('No projects found.', textAlign: TextAlign.center));
              }
              return SingleChildScrollView(
                child: Column(children: [
                  for (final p in projects)
                    ListTile(
                      contentPadding: EdgeInsets.zero,
                      title: Text(p.str('name'), maxLines: 1, overflow: TextOverflow.ellipsis),
                      subtitle: Text(p.str('clientName')),
                      trailing: StatusPill(L.of(L.projectStatusLabels, p.str('status'))),
                      onTap: () => Navigator.of(context).pop(p),
                    ),
                ]),
              );
            },
          ),
        ),
      ]),
    );
  }
}
