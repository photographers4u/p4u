import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:p4u_core/api/json.dart';

/// One photo in the viewer.
class ViewerPhoto {
  const ViewerPhoto({
    required this.heroTag,
    required this.filename,
    required this.thumbUrl,
    this.fullUrl,
    this.loved = false,
    this.note,
    this.isRaw = false,
    this.source,
  });

  final String heroTag;
  final String filename;
  final String? thumbUrl;
  final String? fullUrl;
  final bool loved;
  final String? note;
  final bool isRaw;

  /// The sheet photo this came from (for actions).
  final Json? source;
}

class ViewerAction {
  const ViewerAction(this.icon, this.label, this.onTap, {this.visible});

  final IconData icon;
  final String label;
  /// Gets the viewer's context (sheets opened from it must sit above it).
  final Future<void> Function(BuildContext viewerContext, ViewerPhoto photo) onTap;
  final bool Function(ViewerPhoto photo)? visible;
}

/// Full-screen swipeable viewer with pinch-zoom; the tapped tile flies in
/// via a Hero.
Future<void> openPhotoViewer(
  BuildContext context, {
  required List<ViewerPhoto> photos,
  required int initialIndex,
  List<ViewerAction> actions = const [],
}) {
  // Same navigator as the grid so the Hero can fly between them.
  return Navigator.of(context).push(
    PageRouteBuilder<void>(
      opaque: false,
      barrierColor: Colors.black,
      transitionDuration: const Duration(milliseconds: 260),
      reverseTransitionDuration: const Duration(milliseconds: 220),
      pageBuilder: (_, _, _) => PhotoViewer(photos: photos, initialIndex: initialIndex, actions: actions),
      transitionsBuilder: (_, animation, _, child) => FadeTransition(opacity: animation, child: child),
    ),
  );
}

class PhotoViewer extends StatefulWidget {
  const PhotoViewer({super.key, required this.photos, required this.initialIndex, this.actions = const []});

  final List<ViewerPhoto> photos;
  final int initialIndex;
  final List<ViewerAction> actions;

  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  late final _controller = PageController(initialPage: widget.initialIndex);
  late int _index = widget.initialIndex;
  bool _chrome = true;
  bool _zoomed = false;
  bool _busy = false;

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final photo = widget.photos[_index];
    final actions = widget.actions.where((a) => a.visible?.call(photo) ?? true).toList();
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: SystemUiOverlayStyle.light,
      child: Scaffold(
        backgroundColor: Colors.black,
        body: Stack(children: [
          PageView.builder(
            controller: _controller,
            physics: _zoomed ? const NeverScrollableScrollPhysics() : const PageScrollPhysics(),
            itemCount: widget.photos.length,
            onPageChanged: (i) => setState(() => _index = i),
            itemBuilder: (context, i) => _ZoomablePhoto(
              photo: widget.photos[i],
              onTap: () => setState(() => _chrome = !_chrome),
              onZoomChanged: (z) {
                if (z != _zoomed) setState(() => _zoomed = z);
              },
            ),
          ),
          AnimatedOpacity(
            opacity: _chrome ? 1 : 0,
            duration: const Duration(milliseconds: 180),
            child: IgnorePointer(
              ignoring: !_chrome,
              child: Column(children: [
                _Bar(
                  top: true,
                  child: Row(children: [
                    IconButton(
                      color: Colors.white,
                      icon: const Icon(Icons.close_rounded),
                      onPressed: () => Navigator.of(context).pop(),
                    ),
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(photo.filename, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(color: Colors.white, fontWeight: FontWeight.w600)),
                        Text('${_index + 1} of ${widget.photos.length}', style: const TextStyle(color: Colors.white70, fontSize: 12)),
                      ]),
                    ),
                    if (photo.isRaw)
                      Container(
                        margin: const EdgeInsets.only(right: 12),
                        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 2),
                        decoration: BoxDecoration(color: Colors.white24, borderRadius: BorderRadius.circular(4)),
                        child: const Text('RAW', style: TextStyle(color: Colors.white, fontSize: 11, fontWeight: FontWeight.w600)),
                      ),
                  ]),
                ),
                const Spacer(),
                _Bar(
                  top: false,
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 8, 8, 8),
                    child: Row(children: [
                      if (photo.loved) ...[
                        const Icon(Icons.favorite_rounded, color: Color(0xFFF43F5E), size: 20),
                        const SizedBox(width: 6),
                      ],
                      Expanded(
                        child: Text(
                          photo.note != null ? '“${photo.note}”' : (photo.loved ? 'Client picked this' : ''),
                          maxLines: 2,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(color: Colors.white),
                        ),
                      ),
                      for (final action in actions)
                        IconButton(
                          tooltip: action.label,
                          color: Colors.white,
                          icon: Icon(action.icon),
                          onPressed: _busy
                              ? null
                              : () async {
                                  setState(() => _busy = true);
                                  try {
                                    await action.onTap(context, photo);
                                  } finally {
                                    if (mounted) setState(() => _busy = false);
                                  }
                                },
                        ),
                    ]),
                  ),
                ),
              ]),
            ),
          ),
        ]),
      ),
    );
  }
}

class _Bar extends StatelessWidget {
  const _Bar({required this.top, required this.child});

  final bool top;
  final Widget child;

  @override
  Widget build(BuildContext context) => DecoratedBox(
        decoration: BoxDecoration(
          gradient: LinearGradient(
            begin: top ? Alignment.topCenter : Alignment.bottomCenter,
            end: top ? Alignment.bottomCenter : Alignment.topCenter,
            colors: const [Color(0xB3000000), Color(0x00000000)],
          ),
        ),
        child: SafeArea(top: top, bottom: !top, child: child),
      );
}

class _ZoomablePhoto extends StatefulWidget {
  const _ZoomablePhoto({required this.photo, required this.onTap, required this.onZoomChanged});

  final ViewerPhoto photo;
  final VoidCallback onTap;
  final ValueChanged<bool> onZoomChanged;

  @override
  State<_ZoomablePhoto> createState() => _ZoomablePhotoState();
}

class _ZoomablePhotoState extends State<_ZoomablePhoto> {
  final _transform = TransformationController();
  TapDownDetails? _doubleTap;

  @override
  void initState() {
    super.initState();
    _transform.addListener(() => widget.onZoomChanged(_transform.value.getMaxScaleOnAxis() > 1.01));
  }

  @override
  void dispose() {
    _transform.dispose();
    super.dispose();
  }

  void _toggleZoom() {
    if (_transform.value.getMaxScaleOnAxis() > 1.01) {
      _transform.value = Matrix4.identity();
      return;
    }
    final p = _doubleTap?.localPosition ?? Offset.zero;
    _transform.value = Matrix4.identity()
      ..translateByDouble(-p.dx * 1.5, -p.dy * 1.5, 0, 1)
      ..scaleByDouble(2.5, 2.5, 1, 1);
  }

  @override
  Widget build(BuildContext context) {
    final photo = widget.photo;
    final thumb = photo.thumbUrl;
    final full = photo.fullUrl ?? thumb;
    Widget placeholder() => thumb != null
        ? CachedNetworkImage(imageUrl: thumb, fit: BoxFit.contain, fadeInDuration: Duration.zero)
        : const Center(child: CircularProgressIndicator(color: Colors.white54, strokeWidth: 2));
    return GestureDetector(
      onTap: widget.onTap,
      onDoubleTapDown: (d) => _doubleTap = d,
      onDoubleTap: _toggleZoom,
      child: InteractiveViewer(
        transformationController: _transform,
        minScale: 1,
        maxScale: 5,
        child: Center(
          child: Hero(
            tag: photo.heroTag,
            child: full == null
                ? const Icon(Icons.image_not_supported_outlined, color: Colors.white38, size: 48)
                : CachedNetworkImage(
                    imageUrl: full,
                    fit: BoxFit.contain,
                    fadeInDuration: const Duration(milliseconds: 180),
                    placeholder: (_, _) => placeholder(),
                    errorWidget: (_, _, _) => placeholder(),
                  ),
          ),
        ),
      ),
    );
  }
}
