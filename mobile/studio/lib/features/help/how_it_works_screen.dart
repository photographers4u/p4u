import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/nav/sections.dart';

/// Mirrors src/config/how-it-works.ts. To add a video, paste its YouTube
/// link into [videoUrl] there and here.
class HowItWorksTopic {
  const HowItWorksTopic(this.slug, this.title, this.description, this.href, [this.videoUrl]);

  final String slug;
  final String title;
  final String description;

  /// Web path of the feature (mapped to the app route for "Open").
  final String href;
  final String? videoUrl;
}

const howItWorksTopics = <HowItWorksTopic>[
  HowItWorksTopic('getting-started', 'Getting started', 'A quick tour of P4U Studio and how everything fits together.', '/studio'),
  HowItWorksTopic('enquiries', 'Enquiries', 'Capture leads from your landing page and P4U profile, then book them.', '/studio/enquiries'),
  HowItWorksTopic('projects', 'Projects', 'Create a project and fill in the overview and client details.', '/studio/projects'),
  HowItWorksTopic('schedule', 'Schedule', 'Add events, plan crew sizes and extra services for each day.', '/studio/projects'),
  HowItWorksTopic('quote', 'Quote', 'Upload the quote you sent and share it on the client portal.', '/studio/projects'),
  HowItWorksTopic('deliverables', 'Deliverables', "List what you'll deliver, using packages to save time.", '/studio/projects'),
  HowItWorksTopic('payments', 'Payments', 'Set the total and tax, plan instalments and record payments.', '/studio/projects'),
  HowItWorksTopic('team', 'Team', "Show your client who's working on their project.", '/studio/projects'),
  HowItWorksTopic('contract', 'Contract & client portal', 'Share the portal link and PIN, and get the contract signed online.', '/studio/projects'),
  HowItWorksTopic('crew-scheduling', 'Crew scheduling', 'See every event in one calendar and assign crew.', '/studio/schedule'),
  HowItWorksTopic('finances', 'Finances', 'Track money in and out across all your projects.', '/studio/finances'),
];

/// YouTube link -> video id (getYouTubeId in src/config/how-it-works.ts).
String? youTubeId(String? url) {
  if (url == null) return null;
  final parsed = Uri.tryParse(url.trim());
  if (parsed == null) return null;
  final host = parsed.host.replaceFirst(RegExp(r'^(www\.|m\.)'), '');
  String? id;
  if (host == 'youtu.be') {
    id = parsed.pathSegments.isEmpty ? null : parsed.pathSegments.first;
  } else if (host == 'youtube.com' || host == 'youtube-nocookie.com') {
    id = parsed.queryParameters['v'] ?? RegExp(r'^/(?:embed|shorts|live)/([^/?#]+)').firstMatch(parsed.path)?.group(1);
  }
  return id != null && RegExp(r'^[\w-]{11}$').hasMatch(id) ? id : null;
}

class HowItWorksScreen extends StatefulWidget {
  const HowItWorksScreen({super.key, this.initialTopic});

  /// The web's ?topic= slug.
  final String? initialTopic;

  @override
  State<HowItWorksScreen> createState() => _HowItWorksScreenState();
}

class _HowItWorksScreenState extends State<HowItWorksScreen> {
  final _scroll = ScrollController();
  late int _index = howItWorksTopics.indexWhere((t) => t.slug == widget.initialTopic).clamp(0, howItWorksTopics.length - 1);

  @override
  void dispose() {
    _scroll.dispose();
    super.dispose();
  }

  void _select(int index) {
    setState(() => _index = index);
    if (_scroll.hasClients) {
      _scroll.animateTo(0, duration: const Duration(milliseconds: 300), curve: Curves.easeOutCubic);
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final topic = howItWorksTopics[_index];
    final next = _index + 1 < howItWorksTopics.length ? howItWorksTopics[_index + 1] : null;
    final videoId = youTubeId(topic.videoUrl);
    final ready = howItWorksTopics.where((t) => youTubeId(t.videoUrl) != null).length;
    final appRoute = appRouteForLink(topic.href);
    return AppPage(
      title: 'How it works',
      subtitle: 'Short videos that walk you through every part of P4U Studio.',
      controller: _scroll,
      slivers: [
        PageSliver(
          top: Space.sm,
          child: SectionCard(
            padding: EdgeInsets.zero,
            child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              _Video(topic: topic, videoId: videoId),
              Padding(
                padding: const EdgeInsets.all(Space.lg),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(
                    'Step ${_index + 1} of ${howItWorksTopics.length}',
                    style: theme.textTheme.labelMedium?.copyWith(color: theme.colorScheme.primary),
                  ),
                  const SizedBox(height: Space.xs),
                  Text(topic.title, style: theme.textTheme.titleLarge),
                  const SizedBox(height: Space.xs),
                  Text(topic.description, style: theme.textTheme.bodyMedium?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
                  const SizedBox(height: Space.lg),
                  Wrap(spacing: Space.sm, runSpacing: Space.sm, crossAxisAlignment: WrapCrossAlignment.center, children: [
                    if (appRoute != null)
                      OutlinedButton(
                        onPressed: () => context.go(appRoute),
                        child: Text('Open ${topic.title.split(' ').first}'),
                      ),
                    if (next != null)
                      FilledButton.icon(
                        onPressed: () => _select(_index + 1),
                        icon: const Icon(Icons.arrow_forward_rounded, size: 18),
                        iconAlignment: IconAlignment.end,
                        label: Text('Next: ${next.title}'),
                      )
                    else
                      const Row(mainAxisSize: MainAxisSize.min, children: [
                        Icon(Icons.check_circle_rounded, size: 18, color: AppColors.success),
                        SizedBox(width: 6),
                        Text("That's everything", style: TextStyle(color: AppColors.success, fontWeight: FontWeight.w600)),
                      ]),
                  ]),
                ]),
              ),
            ]),
          ),
        ),
        PageSliver(
          top: Space.xl,
          child: SectionHeader('Topics', trailing: '$ready of ${howItWorksTopics.length} videos available'),
        ),
        PageList(
          top: 0,
          gap: Space.xs,
          itemCount: howItWorksTopics.length,
          itemBuilder: (context, i) {
            final item = howItWorksTopics[i];
            final active = i == _index;
            return Material(
              color: active ? theme.colorScheme.primary.withValues(alpha: 0.08) : Colors.transparent,
              borderRadius: Radii.field,
              child: ListTile(
                shape: const RoundedRectangleBorder(borderRadius: Radii.field),
                onTap: () => _select(i),
                leading: CircleAvatar(
                  radius: 13,
                  backgroundColor: active ? theme.colorScheme.primary : Tone.neutral.bg,
                  child: Text(
                    '${i + 1}',
                    style: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, color: active ? Colors.white : AppColors.muted),
                  ),
                ),
                title: Text(
                  item.title,
                  style: theme.textTheme.bodyMedium?.copyWith(
                    fontWeight: active ? FontWeight.w600 : null,
                    color: active ? theme.colorScheme.primary : null,
                  ),
                ),
                trailing: youTubeId(item.videoUrl) != null
                    ? const Icon(Icons.play_circle_outline_rounded, size: 18, color: AppColors.faint)
                    : null,
              ),
            );
          },
        ),
      ],
    );
  }
}

class _Video extends StatelessWidget {
  const _Video({required this.topic, required this.videoId});

  final HowItWorksTopic topic;
  final String? videoId;

  @override
  Widget build(BuildContext context) {
    final id = videoId;
    return AspectRatio(
      aspectRatio: 16 / 9,
      child: id == null
          ? DecoratedBox(
              decoration: const BoxDecoration(
                gradient: LinearGradient(colors: [Color(0xFF0F172A), Color(0xFF1E293B)], begin: Alignment.topLeft, end: Alignment.bottomRight),
              ),
              child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
                Container(
                  padding: const EdgeInsets.all(14),
                  decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.1), shape: BoxShape.circle),
                  child: const Icon(Icons.play_circle_outline_rounded, color: Colors.white, size: 28),
                ),
                const SizedBox(height: Space.md),
                const Text('Video coming soon', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600, fontSize: 15)),
                const SizedBox(height: Space.xs),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: Space.xl),
                  child: Text(
                    "We're recording a walkthrough of ${topic.title}.",
                    textAlign: TextAlign.center,
                    style: TextStyle(color: Colors.white.withValues(alpha: 0.6), fontSize: 13),
                  ),
                ),
              ]),
            )
          // Opens in the YouTube app (no in-app player package).
          : InkWell(
              onTap: () => Contact.url(context, 'https://www.youtube.com/watch?v=$id'),
              child: Stack(fit: StackFit.expand, children: [
                Image.network('https://i.ytimg.com/vi/$id/hqdefault.jpg', fit: BoxFit.cover),
                Container(color: Colors.black.withValues(alpha: 0.25)),
                const Center(child: Icon(Icons.play_circle_fill_rounded, size: 64, color: Colors.white)),
              ]),
            ),
    );
  }
}
