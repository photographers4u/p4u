import 'dart:async';
import 'dart:ui' show ImmutableBuffer;

import 'package:cached_network_image/cached_network_image.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

/// GET /mobile/profile: photographer, onboarding state, specialities and
/// portfolio uploads. 404 when the user has no P4U listing yet.
final profileProvider = FutureProvider.autoDispose<Json>(
  (ref) => ref.watch(apiProvider).get('/mobile/profile'),
);

/// Mirrors src/zod/helpers/enum.ts.
const p4uCities = [
  'Agra', 'Ahmedabad', 'Amritsar', 'Asansol', 'Aurangabad', 'Bengaluru', 'Bhopal', 'Chandigarh', 'Chennai',
  'Coimbatore', 'Dhanbad', 'Durg-Bhilai Nagar', 'Faridabad', 'Ghaziabad', 'Gwalior', 'Hyderabad', 'Indore',
  'Jabalpur', 'Jaipur', 'Jamshedpur', 'Jodhpur', 'Kanpur', 'Kochi', 'Kolkata', 'Kollam', 'Kota', 'Kozhikode',
  'Lucknow', 'Ludhiana', 'Madurai', 'Malappuram', 'Meerut', 'Mumbai', 'Nagpur', 'Nashik', 'Patna',
  'Pimpri-Chinchwad', 'Prayagraj', 'Pune', 'Raipur', 'Rajkot', 'Ranchi', 'Srinagar', 'Surat', 'Thane',
  'Thrissur', 'Tiruchirappalli', 'Tiruppur', 'Vadodara', 'Varanasi', 'Vasai-Virar', 'Vijayawada', 'Visakhapatnam',
];

final cityLabels = {for (final c in p4uCities) c: c};

final experienceLabels = {
  for (final y in ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10+']) y: '$y ${y == '1' ? 'year' : 'years'}',
};

/// src/lib/photographer-upload-config.ts
const pinnedLimit = 5;
const reviewPhotoMinimum = 1;
const reviewPhotoRecommended = 4;
const maxImageBytes = 8 * 1024 * 1024;

String publicProfileUrl(String slug) => '${AppConfig.siteBase}/p/$slug';

/// src/lib/photographer-presentation.ts getPhotographerStatusViewModel.
class ListingStatus {
  ListingStatus(Json? photographer)
      : status = (photographer?.strOrNull('status')) ?? 'draft',
        isPublished = photographer?.flag('isPublished') ?? false,
        rejectionReason = photographer?.str('rejectionReason').trim() ?? '';

  final String status;
  final bool isPublished;
  final String rejectionReason;

  bool get isApproved => status == 'approved';
  bool get isSubmitted => status == 'submitted';
  bool get isRejected => status == 'rejected';
  bool get isOnHold => status == 'on_hold';
  bool get isPendingVerification => status == 'pending_verification';
  bool get isDraft => !isApproved && !isSubmitted && !isRejected && !isOnHold && !isPendingVerification;

  bool get canEdit => isApproved;
  bool get showForms => !isDraft;

  String get label => switch (status) {
        'approved' => 'Approved',
        'submitted' => 'Submitted',
        'rejected' => 'Rejected',
        'on_hold' => 'On hold',
        'pending_verification' => 'Pending verification',
        _ => 'Draft',
      };

  Tone get tone => switch (status) {
        'approved' => Tone.success,
        'submitted' || 'pending_verification' => Tone.primary,
        'rejected' => Tone.danger,
        'on_hold' => Tone.warning,
        _ => Tone.neutral,
      };

  /// (tone, message, description) or null.
  (Tone, String, String)? get banner {
    if (isPendingVerification) {
      return (
        Tone.primary,
        'Your profile is live with a pending verification badge.',
        'Our team will call you to confirm permission before switching it to a verified badge.',
      );
    }
    if (isSubmitted) {
      return (
        Tone.primary,
        'Your profile has been submitted for review.',
        'It is hidden from visitors right now and will go live after approval.',
      );
    }
    if (isRejected) {
      return (
        Tone.danger,
        'Your profile has been rejected.',
        rejectionReason.isEmpty ? 'It is not visible to visitors right now.' : rejectionReason,
      );
    }
    if (isOnHold) {
      return (
        Tone.warning,
        'Your profile is on hold.',
        rejectionReason.isEmpty ? 'It is currently hidden from visitors on the public page.' : rejectionReason,
      );
    }
    return null;
  }
}

/// The web's ProfileNav tabs (Profile / Portfolio / Insights).
class ProfileTabs extends StatelessWidget implements PreferredSizeWidget {
  const ProfileTabs({super.key, required this.active, this.approved = true});

  final String active;
  final bool approved;

  @override
  Size get preferredSize => const Size.fromHeight(52);

  @override
  Widget build(BuildContext context) => PinnedBar(
        child: ChipsBar<String>(
          options: [
            const ChipOption('/profile', 'Profile'),
            if (approved) ...const [
              ChipOption('/profile/portfolio', 'Portfolio'),
              ChipOption('/profile/insights', 'Insights'),
            ],
          ],
          selected: active,
          onSelected: (path) {
            if (path != active) context.go(path);
          },
        ),
      );
}

class StatusBanner extends StatelessWidget {
  const StatusBanner({super.key, required this.tone, required this.title, this.message, this.action});

  final Tone tone;
  final String title;
  final String? message;
  final Widget? action;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(Space.lg),
        decoration: BoxDecoration(
          color: tone.bg,
          borderRadius: Radii.card,
          border: Border.all(color: tone.fg.withValues(alpha: 0.25)),
        ),
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Text(title, style: TextStyle(color: tone.fg, fontWeight: FontWeight.w600)),
          if (message != null) ...[
            const SizedBox(height: 4),
            Text(message!, style: TextStyle(color: tone.fg.withValues(alpha: 0.9), fontSize: 13)),
          ],
          if (action != null) ...[const SizedBox(height: Space.md), action!],
        ]),
      );
}

// ---------------------------------------------------------------------------
// Uploads (same endpoints the web uses)
// ---------------------------------------------------------------------------

String _mimeOf(XFile file) {
  final mime = file.mimeType;
  if (mime != null && mime.startsWith('image/')) return mime;
  final name = file.name.toLowerCase();
  if (name.endsWith('.png')) return 'image/png';
  if (name.endsWith('.webp')) return 'image/webp';
  if (name.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

Future<FormData> _form(XFile file, [Map<String, String> fields = const {}]) async {
  final multipart = await MultipartFile.fromFile(
    file.path,
    filename: file.name,
    contentType: DioMediaType.parse(_mimeOf(file)),
  );
  return FormData.fromMap({'file': multipart, ...fields});
}

Future<void> _checkSize(XFile file) async {
  if (await file.length() > maxImageBytes) {
    throw ApiException('Please upload an image smaller than 8 MB.');
  }
}

/// POST /api/uploads/images (multipart) -> hosted image URL. Used for the
/// avatar (uploadKind photographerAvatar).
Future<String> uploadImage(ApiClient api, XFile file, String uploadKind) async {
  await _checkSize(file);
  try {
    final response = await api.dio.post('/uploads/images', data: await _form(file, {'uploadKind': uploadKind}));
    final data = response.data;
    final url = data is Map ? data['url'] : null;
    if (url is! String || url.isEmpty) {
      throw ApiException("Upload finished, but we couldn't save the image.");
    }
    return url;
  } catch (error) {
    throw ApiException.from(error);
  }
}

/// POST /api/uploads/photographer-portfolio (multipart) -> the saved upload
/// `{id, displayOrder, imageUrl, pinnedAt}`.
Future<Json> uploadPortfolioImage(
  ApiClient api,
  XFile file, {
  void Function(double progress)? onProgress,
  CancelToken? cancel,
}) async {
  await _checkSize(file);
  try {
    final response = await api.dio.post(
      '/uploads/photographer-portfolio',
      data: await _form(file),
      cancelToken: cancel,
      onSendProgress: (sent, total) {
        if (total > 0) onProgress?.call(sent / total);
      },
    );
    final data = response.data;
    if (data is! Map || data['id'] == null || data['imageUrl'] == null) {
      throw ApiException("Upload finished, but we couldn't save the image.");
    }
    return data.cast<String, dynamic>();
  } catch (error) {
    if (error is DioException && CancelToken.isCancel(error)) throw ApiException('Upload canceled.');
    throw ApiException.from(error);
  }
}

/// Pick one photo (avatar).
Future<XFile?> pickOnePhoto() => ImagePicker().pickImage(source: ImageSource.gallery, imageQuality: 90, maxWidth: 2400);

/// Pick several photos (portfolio / review photos).
Future<List<XFile>> pickPhotos() => ImagePicker().pickMultiImage(imageQuality: 92, maxWidth: 4096);

enum UploadState { queued, uploading, failed }

class PendingUpload {
  PendingUpload(this.file);

  final XFile file;
  UploadState state = UploadState.queued;
  double progress = 0;
  String? error;
  CancelToken? cancel;
}

/// Uploads picked photos three at a time (the web's queue concurrency),
/// one automatic retry, and reports each saved upload.
class UploadQueue extends ChangeNotifier {
  UploadQueue(this._api, {required this.onUploaded});

  final ApiClient _api;
  final void Function(Json upload) onUploaded;
  final List<PendingUpload> items = [];
  static const _concurrency = 3;

  bool get busy => items.any((i) => i.state != UploadState.failed);

  void addAll(List<XFile> files) {
    items.addAll(files.map(PendingUpload.new));
    notifyListeners();
    _pump();
  }

  void retry(PendingUpload item) {
    item
      ..state = UploadState.queued
      ..error = null
      ..progress = 0;
    notifyListeners();
    _pump();
  }

  void remove(PendingUpload item) {
    item.cancel?.cancel();
    items.remove(item);
    notifyListeners();
    _pump();
  }

  void _pump() {
    final active = items.where((i) => i.state == UploadState.uploading).length;
    final next = items.where((i) => i.state == UploadState.queued).take(_concurrency - active).toList();
    for (final item in next) {
      unawaited(_run(item));
    }
  }

  Future<void> _run(PendingUpload item, {int attempt = 0}) async {
    item
      ..state = UploadState.uploading
      ..cancel = CancelToken();
    notifyListeners();
    try {
      final saved = await uploadPortfolioImage(_api, item.file, cancel: item.cancel, onProgress: (p) {
        item.progress = p;
        notifyListeners();
      });
      items.remove(item);
      onUploaded(saved);
    } catch (error) {
      final e = ApiException.from(error);
      if (!items.contains(item)) return;
      final retryable = e.isOffline || (e.status ?? 0) >= 500;
      if (retryable && attempt < 1 && e.message != 'Upload canceled.') {
        return _run(item, attempt: attempt + 1);
      }
      item
        ..state = UploadState.failed
        ..error = e.message;
    } finally {
      notifyListeners();
      _pump();
    }
  }

  @override
  void dispose() {
    for (final item in items) {
      item.cancel?.cancel();
    }
    super.dispose();
  }
}

/// Square photo tile for grids.
class PhotoTile extends StatelessWidget {
  const PhotoTile({super.key, required this.url, this.onTap, this.badge});

  final String url;
  final VoidCallback? onTap;
  final Widget? badge;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(Radii.md),
        child: Stack(fit: StackFit.expand, children: [
          CachedNetworkImage(
            imageUrl: url,
            fit: BoxFit.cover,
            placeholder: (_, _) => Container(color: Theme.of(context).colorScheme.outline.withValues(alpha: 0.3)),
            errorWidget: (_, _, _) => const Icon(Icons.broken_image_outlined),
          ),
          if (badge != null) Positioned(top: 6, right: 6, child: badge!),
          Material(color: Colors.transparent, child: InkWell(onTap: onTap)),
        ]),
      );
}

/// Tile for a photo that is still uploading or failed.
class PendingTile extends StatelessWidget {
  const PendingTile({super.key, required this.item, required this.queue});

  final PendingUpload item;
  final UploadQueue queue;

  @override
  Widget build(BuildContext context) {
    final failed = item.state == UploadState.failed;
    return ClipRRect(
      borderRadius: BorderRadius.circular(Radii.md),
      child: Stack(fit: StackFit.expand, children: [
        Image(image: XFileImage(item.file), fit: BoxFit.cover),
        Container(color: Colors.black.withValues(alpha: 0.45)),
        Center(
          child: failed
              ? Column(mainAxisSize: MainAxisSize.min, children: [
                  const Text('Failed', style: TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
                  Row(mainAxisSize: MainAxisSize.min, children: [
                    IconButton(
                      tooltip: item.error ?? 'Retry upload',
                      onPressed: () => queue.retry(item),
                      icon: const Icon(Icons.refresh_rounded, color: Colors.white),
                    ),
                    IconButton(
                      tooltip: 'Remove',
                      onPressed: () => queue.remove(item),
                      icon: const Icon(Icons.close_rounded, color: Colors.white),
                    ),
                  ]),
                ])
              : Column(mainAxisSize: MainAxisSize.min, children: [
                  Text(
                    item.state == UploadState.queued ? 'Waiting' : '${(item.progress * 100).round()}%',
                    style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600),
                  ),
                  IconButton(
                    tooltip: 'Cancel upload',
                    onPressed: () => queue.remove(item),
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                  ),
                ]),
        ),
        if (!failed)
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: LinearProgressIndicator(value: item.state == UploadState.queued ? null : item.progress, minHeight: 3),
          ),
      ]),
    );
  }
}

/// Image provider for a picked file (no dart:io import in screens).
class XFileImage extends ImageProvider<XFileImage> {
  const XFileImage(this.file);

  final XFile file;

  @override
  Future<XFileImage> obtainKey(ImageConfiguration configuration) async => this;

  @override
  ImageStreamCompleter loadImage(XFileImage key, ImageDecoderCallback decode) => OneFrameImageStreamCompleter(
        () async {
          final bytes = await key.file.readAsBytes();
          final buffer = await ImmutableBuffer.fromUint8List(bytes);
          final codec = await decode(buffer);
          final frame = await codec.getNextFrame();
          return ImageInfo(image: frame.image);
        }(),
      );

  @override
  bool operator ==(Object other) => other is XFileImage && other.file.path == file.path;

  @override
  int get hashCode => file.path.hashCode;
}

/// SliverGrid of square tiles, 3 per row.
class PhotoGridSliver extends StatelessWidget {
  const PhotoGridSliver({super.key, required this.children, this.top = Space.md});

  final List<Widget> children;
  final double top;

  @override
  Widget build(BuildContext context) => SliverPadding(
        padding: EdgeInsets.fromLTRB(Space.page, top, Space.page, 0),
        sliver: SliverGrid.count(
          crossAxisCount: 3,
          mainAxisSpacing: Space.sm,
          crossAxisSpacing: Space.sm,
          children: children,
        ),
      );
}

/// Full-screen view of one photo.
Future<void> showPhotoViewer(BuildContext context, String url) => showDialog<void>(
      context: context,
      barrierColor: Colors.black87,
      builder: (dialogContext) => GestureDetector(
        onTap: () => Navigator.of(dialogContext).pop(),
        child: InteractiveViewer(child: Center(child: CachedNetworkImage(imageUrl: url, fit: BoxFit.contain))),
      ),
    );

/// Deletes a portfolio upload after confirming (DELETE /photographer/uploads/:id).
Future<bool> deleteUpload(BuildContext context, ApiClient api, String id, {String label = 'this image'}) async {
  final ok = await confirmSheet(
    context,
    title: 'Delete image?',
    message: "This will permanently remove $label. This action can't be undone.",
    confirmLabel: 'Delete image',
    destructive: true,
  );
  if (!ok || !context.mounted) return false;
  return runAction(context, () => api.delete('/photographer/uploads/$id'), success: 'Image deleted');
}
