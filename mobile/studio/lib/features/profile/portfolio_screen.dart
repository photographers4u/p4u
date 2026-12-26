import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'profile_shared.dart';

/// The web's /studio/profile/portfolio (PhotographerImagesManager): upload
/// work, pin up to 5 photos so they show first, delete.
class PortfolioScreen extends ConsumerStatefulWidget {
  const PortfolioScreen({super.key});

  @override
  ConsumerState<PortfolioScreen> createState() => _PortfolioScreenState();
}

class _PortfolioScreenState extends ConsumerState<PortfolioScreen> {
  List<Json>? _uploads;
  final Set<String> _pinning = {};
  late final UploadQueue _queue;

  UploadQueue _newQueue() => UploadQueue(ref.read(apiProvider), onUploaded: (upload) {
    if (!mounted) return;
    setState(() => _uploads = [...?_uploads, upload]);
  })
    ..addListener(_onQueue);

  void _onQueue() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    _queue = _newQueue();
  }

  @override
  void dispose() {
    _queue
      ..removeListener(_onQueue)
      ..dispose();
    super.dispose();
  }

  Future<void> _add() async {
    final files = await pickPhotos();
    if (files.isEmpty) return;
    final ok = <XFile>[];
    for (final f in files) {
      if (await f.length() > maxImageBytes) {
        if (mounted) toast(context, '${f.name}: Please upload an image smaller than 8 MB.', error: true);
      } else {
        ok.add(f);
      }
    }
    _queue.addAll(ok);
  }

  Future<void> _setPinned(Json upload, bool pinned) async {
    final id = upload.str('id');
    final before = (_uploads ?? const <Json>[]).where((u) => u.strOrNull('pinnedAt') != null).map((u) => u.str('id')).toSet();
    setState(() => _pinning.add(id));
    await runAction(context, () async {
      final res = await ref.read(apiProvider).patch('/photographer/uploads/$id/pin', {'isPinned': pinned});
      final next = res.list('uploads');
      final after = next.where((u) => u.strOrNull('pinnedAt') != null).map((u) => u.str('id')).toSet();
      final evicted = before.where((b) => b != id && !after.contains(b)).length;
      if (mounted) {
        setState(() => _uploads = next);
        if (pinned && evicted > 0) {
          toast(context, 'Pinned image saved. The oldest pin was removed to keep the $pinnedLimit-image limit.');
        }
      }
    });
    if (mounted) setState(() => _pinning.remove(id));
  }

  Future<void> _delete(Json upload, int index) async {
    final ok = await deleteUpload(context, ref.read(apiProvider), upload.str('id'), label: 'Portfolio image ${index + 1}');
    if (ok && mounted) {
      setState(() => _uploads = [...?_uploads]..removeWhere((u) => u.str('id') == upload.str('id')));
    }
  }

  void _actions(Json upload, int index) {
    final pinned = upload.strOrNull('pinnedAt') != null;
    showActionsSheet(context, title: 'Portfolio image ${index + 1}', actions: [
      SheetAction(Icons.zoom_in_rounded, 'View', () => showPhotoViewer(context, upload.str('imageUrl'))),
      SheetAction(pinned ? Icons.push_pin_outlined : Icons.push_pin_rounded, pinned ? 'Unpin image' : 'Pin image',
          () => _setPinned(upload, !pinned)),
      SheetAction(Icons.delete_outline_rounded, 'Delete image', () => _delete(upload, index), destructive: true),
    ]);
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(profileProvider);
    ref.listen(profileProvider, (_, next) {
      if (next.hasValue) setState(() => _uploads = next.requireValue.list('portfolio'));
    });
    if (_uploads == null && data.hasValue) _uploads = data.requireValue.list('portfolio');
    final photographer = data.value?.objOrNull('photographer');
    final slug = photographer?.flag('isPublished') == true ? photographer?.strOrNull('slug') : null;

    return AppPage(
      title: 'Portfolio',
      subtitle: 'Upload your work and pin up to 5 photos so they show first on your profile.',
      header: const ProfileTabs(active: '/profile/portfolio'),
      actions: [
        if (slug != null)
          IconButton(
            tooltip: 'View public profile',
            onPressed: () => Contact.url(context, publicProfileUrl(slug)),
            icon: const Icon(Icons.open_in_new_rounded),
          ),
      ],
      floatingActionButton: data.hasValue
          ? FloatingActionButton.extended(
              onPressed: _add,
              icon: const Icon(Icons.add_photo_alternate_rounded),
              label: const Text('Add images'),
            )
          : null,
      onRefresh: () async {
        _uploads = null;
        ref.invalidate(profileProvider);
      },
      slivers: asyncSlivers(data, onRetry: () => ref.invalidate(profileProvider), (_) {
        final uploads = _uploads ?? const <Json>[];
        final pinnedCount = uploads.where((u) => u.strOrNull('pinnedAt') != null).length;
        final theme = Theme.of(context);
        return [
          PageSliver(
            top: Space.sm,
            child: Row(children: [
              Expanded(
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text(
                    uploads.isEmpty ? 'No portfolio images yet.' : '${uploads.length} portfolio image${uploads.length == 1 ? '' : 's'}',
                    style: theme.textTheme.titleSmall,
                  ),
                  Text('$pinnedCount pinned of $pinnedLimit max', style: theme.textTheme.bodySmall),
                ]),
              ),
              if (_queue.items.isNotEmpty)
                StatusPill('${_queue.items.length} uploading', tone: Tone.primary, icon: Icons.cloud_upload_outlined),
            ]),
          ),
          if (uploads.isEmpty && _queue.items.isEmpty)
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.collections_rounded,
                title: 'Add portfolio work',
                message: 'Pick work that feels polished and representative. PNG, JPG, WEBP, GIF. Up to 8 MB each.',
                action: FilledButton.icon(onPressed: _add, icon: const Icon(Icons.add_photo_alternate_rounded), label: const Text('Add images')),
              ),
            )
          else
            PhotoGridSliver(children: [
              for (final item in _queue.items) PendingTile(item: item, queue: _queue),
              for (var i = 0; i < uploads.length; i++)
                Stack(fit: StackFit.expand, children: [
                  PhotoTile(
                    url: uploads[i].str('imageUrl'),
                    onTap: () => _actions(uploads[i], i),
                    badge: uploads[i].strOrNull('pinnedAt') != null
                        ? const StatusPill('Pinned', tone: Tone.primary, icon: Icons.push_pin_rounded)
                        : null,
                  ),
                  if (_pinning.contains(uploads[i].str('id')))
                    const Center(child: SizedBox.square(dimension: 24, child: CircularProgressIndicator(strokeWidth: 2))),
                ]),
            ]),
        ];
      }),
    );
  }
}
