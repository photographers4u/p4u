import 'dart:async';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'contact_sheets_screen.dart';
import 'photo_viewer.dart';
import 'sheet_forms.dart';
import 'uploader.dart';
import 'uploads_screen.dart';

/// GET /mobile/contact-sheets/:id -> getSheetForStudio()
final contactSheetProvider = FutureProvider.autoDispose.family<Json, String>((ref, id) {
  return ref.watch(apiProvider).get('/mobile/contact-sheets/$id');
});

enum _Tab { all, selected, finals }

const _rose = Color(0xFFF43F5E);

/// One Contact Sheet (the web's /studio/contact-sheets/[id]).
class ContactSheetScreen extends ConsumerStatefulWidget {
  const ContactSheetScreen({super.key, required this.id, this.tab});

  final String id;

  /// "selected" or "finals"; anything else is All photos.
  final String? tab;

  @override
  ConsumerState<ContactSheetScreen> createState() => _ContactSheetScreenState();
}

class _ContactSheetScreenState extends ConsumerState<ContactSheetScreen> {
  late _Tab _tab = switch (widget.tab) {
    'selected' => _Tab.selected,
    'finals' => _Tab.finals,
    _ => _Tab.all,
  };
  final Set<String> _picked = {};
  final _setName = TextEditingController();
  bool _setNameTouched = false;
  bool _busy = false;
  bool _needsPoll = false;
  Timer? _poll;
  StreamSubscription<String>? _uploads;

  @override
  void initState() {
    super.initState();
    unawaited(SheetUploader.instance.init(ref.read(apiProvider)));
    _uploads = SheetUploader.instance.changes.listen((sheetId) {
      if (sheetId == widget.id && mounted) _reload();
    });
    _poll = Timer.periodic(const Duration(seconds: 5), (_) {
      if (_needsPoll && mounted) ref.invalidate(contactSheetProvider(widget.id));
    });
  }

  @override
  void dispose() {
    _poll?.cancel();
    _uploads?.cancel();
    _setName.dispose();
    super.dispose();
  }

  void _reload() {
    ref.invalidate(contactSheetProvider(widget.id));
    ref.invalidate(contactSheetsProvider);
  }

  ApiClient get _api => ref.read(apiProvider);
  String get _base => '/studio/contact-sheets/${widget.id}';

  Future<void> _act(Future<void> Function() action, String success) async {
    setState(() => _busy = true);
    final ok = await runAction(context, action, success: success);
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) _reload();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(contactSheetProvider(widget.id));
    final json = data.value;
    final sheet = json?.obj('sheet');
    final photos = json?.list('photos') ?? const <Json>[];
    final originals = photos.where((p) => p.str('kind') == 'original').toList();
    final loved = originals.where((p) => p.flag('loved')).length;
    final edits = photos.where((p) => p['edit'] != null).length;

    final zips = sheet?.obj('zips');
    _needsPoll = photos.any((p) =>
            p.str('status') == 'processing' || p.objOrNull('edit')?.str('status') == 'processing') ||
        zips?.objOrNull('selected')?.str('status') == 'building' ||
        zips?.objOrNull('finals')?.str('status') == 'building';

    if (!_setNameTouched && json != null && _setName.text.isEmpty && originals.isNotEmpty) {
      // Default to the latest set, like the web (after this frame: the
      // field may be listening).
      final last = originals.last.str('setName');
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted && !_setNameTouched && _setName.text.isEmpty) _setName.text = last;
      });
    }

    return AppPage(
      title: sheet?.str('title') ?? 'Contact Sheet',
      actions: [
        if (sheet != null) ...[
          IconButton(
            tooltip: 'Settings',
            icon: const Icon(Icons.tune_rounded),
            onPressed: () async {
              if (await showSheetSettings(context, sheet: sheet)) _reload();
            },
          ),
          IconButton(
            tooltip: 'More',
            icon: const Icon(Icons.more_vert_rounded),
            onPressed: () => showActionsSheet(context, actions: [
              SheetAction(Icons.cloud_upload_outlined, 'Uploads on this phone', () => context.push('/uploads')),
              SheetAction(Icons.delete_outline_rounded, 'Delete Contact Sheet', _deleteSheet, destructive: true),
            ]),
          ),
        ],
      ],
      header: json == null
          ? null
          : PinnedBar(
              child: ChipsBar<_Tab>(
                options: [
                  ChipOption(_Tab.all, 'All photos', count: originals.length),
                  ChipOption(_Tab.selected, 'Selected', count: loved),
                  ChipOption(_Tab.finals, 'Finals', count: edits),
                ],
                selected: _tab,
                onSelected: (t) => setState(() {
                  _tab = t;
                  _picked.clear();
                }),
              ),
            ),
      onRefresh: () async => _reload(),
      bottomBar: _picked.isEmpty ? null : _selectionBar(),
      slivers: asyncSlivers(data, onRetry: _reload, (json) {
        final sheet = json.obj('sheet');
        final entitlements = json.obj('entitlements');
        final pro = entitlements.flag('contactSheet');
        final canUpload = pro && sheet.str('status') != 'closed';
        return [
          PageSliver(top: Space.xs, child: _header(json, sheet)),
          PageSliver(top: Space.md, child: _shareCard(json, sheet, hasEdits: edits > 0)),
          ...switch (_tab) {
            _Tab.all => [
                PageSliver(
                  top: Space.lg,
                  child: _UploadPanel(
                    kind: 'original',
                    canUpload: canUpload,
                    disabledReason: pro ? 'Reopen this sheet to add photos.' : 'Renew Pro to add photos.',
                    setName: _setName,
                    sets: originals.map((p) => p.str('setName')).toSet().toList(),
                    onSetTouched: () => _setNameTouched = true,
                    onPick: () => _upload(sheet, 'original', entitlements.flag('rawUploads')),
                  ),
                ),
              ],
            _Tab.selected => [
                PageSliver(top: Space.lg, child: _selectedPanel(json, sheet, loved)),
              ],
            _Tab.finals => [
                PageSliver(
                  top: Space.lg,
                  child: _UploadPanel(
                    kind: 'edit',
                    canUpload: canUpload,
                    disabledReason: pro ? 'Reopen this sheet to add edits.' : 'Renew Pro to add edits.',
                    onPick: () => _upload(sheet, 'edit', false),
                  ),
                ),
                if (edits > 0)
                  PageSliver(
                    top: Space.md,
                    child: SectionCard(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
                        Text(
                          sheet.str('status') == 'delivered'
                              ? "Finals are live on the client's link."
                              : 'Press Deliver finals when every edit is in.',
                          style: Theme.of(context).textTheme.bodyMedium,
                        ),
                        const SizedBox(height: Space.sm),
                        _ZipButtons(
                          sheetId: widget.id,
                          which: 'finals',
                          zip: sheet.obj('zips').objOrNull('finals'),
                          label: 'Zip all edits',
                          onChanged: _reload,
                        ),
                      ]),
                    ),
                  ),
              ],
          },
          SliverToBoxAdapter(
            child: ListenableBuilder(
              listenable: SheetUploader.instance,
              builder: (context, _) {
                final kind = _tab == _Tab.finals ? 'edit' : 'original';
                final jobs = SheetUploader.instance
                    .jobsFor(widget.id)
                    .where((j) => j.kind == kind && (j.isActive || j.failed > 0 || j.rejected > 0))
                    .take(3)
                    .toList();
                if (_tab == _Tab.selected || jobs.isEmpty) return const SizedBox.shrink();
                return Padding(
                  padding: const EdgeInsets.fromLTRB(Space.page, Space.md, Space.page, 0),
                  child: Column(children: [
                    for (final job in jobs) ...[
                      UploadJobCard(job: job),
                      const SizedBox(height: Space.sm),
                    ],
                  ]),
                );
              },
            ),
          ),
          ..._gridSlivers(photos),
        ];
      }),
    );
  }

  // -------------------------------------------------------------------------
  // Header and share
  // -------------------------------------------------------------------------

  Widget _header(Json json, Json sheet) {
    final theme = Theme.of(context);
    final status = sheet.str('status');
    final round = sheet.integer('round', 1);
    final parts = [
      sheet.str('clientName'),
      Fmt.phone(sheet.str('clientPhone')),
      if (json.strOrNull('projectName') != null) json.str('projectName'),
      if (round > 1) 'Round $round',
    ];
    return Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
      Expanded(child: Text(parts.join(' · '), style: theme.textTheme.bodySmall)),
      const SizedBox(width: Space.sm),
      StatusPill(SheetText.statusLabels[status] ?? status, tone: sheetTone(status)),
    ]);
  }

  Widget _shareCard(Json json, Json sheet, {required bool hasEdits}) {
    final theme = Theme.of(context);
    final url = sheet.str('url');
    final pin = sheet.strOrNull('pin');
    final status = sheet.str('status');
    final studioName = json.obj('studio').str('name');
    final viewed = sheet.date('lastViewedAt');
    final submitted = sheet.date('submittedAt');
    final message = 'Hi ${sheet.str('clientName')}, your photos from $studioName are ready to pick. '
        'Tap the ❤️ on the ones you love, then press Submit:\n$url';
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Container(
          padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
          decoration: BoxDecoration(color: theme.colorScheme.surfaceContainerHighest, borderRadius: BorderRadius.circular(Radii.sm)),
          child: Text(url, maxLines: 1, overflow: TextOverflow.ellipsis, style: theme.textTheme.bodySmall?.copyWith(fontFamily: 'monospace')),
        ),
        const SizedBox(height: Space.sm),
        Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
          OutlinedButton.icon(
            onPressed: () => Contact.copy(context, url, 'Link copied'),
            icon: const Icon(Icons.copy_rounded, size: 18),
            label: const Text('Copy link'),
          ),
          FilledButton.icon(
            style: FilledButton.styleFrom(backgroundColor: AppColors.whatsapp),
            onPressed: () => Contact.whatsapp(context, sheet.str('clientPhone'), text: message),
            icon: const Icon(Icons.chat_rounded, size: 18),
            label: const Text('Send on WhatsApp'),
          ),
          if (pin != null)
            TextButton.icon(
              onPressed: () => Contact.copy(context, pin, 'PIN copied. Send it separately.'),
              icon: const Icon(Icons.pin_outlined, size: 18),
              label: Text('PIN $pin'),
            ),
        ]),
        const SizedBox(height: Space.sm),
        Text(
          '${viewed != null ? 'Client last opened ${Fmt.dateTime(viewed)}.' : "The client hasn't opened the link yet."}'
          '${submitted != null ? ' Selection received ${Fmt.dateTime(submitted)}.' : ''}',
          style: theme.textTheme.bodySmall,
        ),
        if (sheet.strOrNull('submitMessage') != null) ...[
          const SizedBox(height: Space.sm),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
            decoration: BoxDecoration(color: const Color(0xFFFFF1F2), borderRadius: BorderRadius.circular(Radii.sm)),
            child: Text(
              '${sheet.str('clientName')}: “${sheet.str('submitMessage')}”',
              style: const TextStyle(color: Color(0xFF9F1239)),
            ),
          ),
        ],
        const SizedBox(height: Space.md),
        Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
          if (status != 'selecting')
            OutlinedButton.icon(
              onPressed: _busy
                  ? null
                  : () => _act(
                        () => _api.post('$_base/reopen'),
                        status == 'closed' ? 'Reopened' : 'Reopened: the client can change their picks again.',
                      ),
              icon: const Icon(Icons.replay_rounded, size: 18),
              label: Text(status == 'closed' ? 'Reopen' : 'Reopen selection'),
            ),
          if (hasEdits && status != 'delivered' && status != 'closed')
            FilledButton.icon(
              onPressed: _busy ? null : () => _act(() => _api.post('$_base/deliver'), "Finals are live on the client's link."),
              icon: const Icon(Icons.inventory_2_outlined, size: 18),
              label: const Text('Deliver finals'),
            ),
          if (status != 'closed')
            TextButton.icon(
              onPressed: _busy ? null : () => _act(() => _api.post('$_base/close'), 'Closed'),
              icon: const Icon(Icons.archive_outlined, size: 18),
              label: const Text('Close'),
            ),
          TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: AppColors.danger),
            onPressed: _busy ? null : _deleteSheet,
            icon: const Icon(Icons.delete_outline_rounded, size: 18),
            label: const Text('Delete'),
          ),
        ]),
      ]),
    );
  }

  Future<void> _deleteSheet() async {
    final sure = await confirmSheet(
      context,
      title: 'Delete this Contact Sheet?',
      message: "Every original, edit and the client's picks are deleted for good. The link stops working.",
      confirmLabel: 'Delete everything',
      destructive: true,
    );
    if (!sure || !mounted) return;
    final ok = await runAction(context, () => _api.delete(_base), success: 'Deleted');
    if (!ok || !mounted) return;
    ref.invalidate(contactSheetsProvider);
    context.go('/contact-sheets');
  }

  Widget _selectedPanel(Json json, Json sheet, int loved) {
    final theme = Theme.of(context);
    final limit = sheet.numOrNull('selectionLimit');
    final filenames = json.strings('selectedFilenames');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        Row(children: [
          const Icon(Icons.favorite_rounded, size: 18, color: _rose),
          const SizedBox(width: 6),
          Expanded(
            child: Text.rich(TextSpan(children: [
              TextSpan(text: '$loved', style: const TextStyle(fontWeight: FontWeight.w600)),
              TextSpan(text: ' picked${limit != null ? ' of $limit' : ''}'),
              if (sheet.str('status') == 'selecting') const TextSpan(text: ' · client is still choosing'),
            ]), style: theme.textTheme.bodyMedium),
          ),
        ]),
        const SizedBox(height: Space.md),
        OutlinedButton.icon(
          onPressed: filenames.isEmpty
              ? null
              : () => Contact.copy(
                    context,
                    SheetText.lightroomFilter(filenames),
                    "Copied. Paste into Lightroom's Library Filter → Text → Filename.",
                  ),
          icon: const Icon(Icons.copy_rounded, size: 18),
          label: const Text('Copy filenames (Lightroom)'),
        ),
        const SizedBox(height: Space.sm),
        _ZipButtons(
          sheetId: widget.id,
          which: 'selected',
          zip: sheet.obj('zips').objOrNull('selected'),
          label: 'Download selected originals',
          onChanged: _reload,
        ),
      ]),
    );
  }

  Future<void> _upload(Json sheet, String kind, bool allowRaw) async {
    final setName = _setName.text.trim();
    await pickAndUpload(
      context,
      ref,
      sheetId: widget.id,
      sheetTitle: sheet.str('title'),
      kind: kind,
      setName: kind == 'original' && setName.isNotEmpty ? setName : null,
      allowRaw: allowRaw,
    );
    // Placeholders ("Not uploaded") appear once links are issued.
    Timer(const Duration(seconds: 2), () {
      if (mounted) _reload();
    });
  }

  // -------------------------------------------------------------------------
  // Grid
  // -------------------------------------------------------------------------

  List<Json> _shown(List<Json> photos) => photos.where((p) {
        return switch (_tab) {
          _Tab.all => p.str('kind') == 'original',
          _Tab.selected => p.str('kind') == 'original' && p.flag('loved'),
          _Tab.finals => p['edit'] != null,
        };
      }).toList();

  List<Widget> _gridSlivers(List<Json> photos) {
    final shown = _shown(photos);
    if (shown.isEmpty) {
      return [
        PageSliver(
          top: Space.lg,
          child: SectionCard(
            padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: 36),
            child: Text(
              switch (_tab) {
                _Tab.all => 'No photos yet. Upload some above.',
                _Tab.selected => "The client hasn't hearted any photos yet.",
                _Tab.finals => 'No edits yet. Upload them above.',
              },
              textAlign: TextAlign.center,
              style: Theme.of(context).textTheme.bodySmall,
            ),
          ),
        ),
      ];
    }
    final sets = <String, List<Json>>{};
    for (final p in shown) {
      (sets[p.str('setName')] ??= []).add(p);
    }
    final viewerPhotos = [for (final p in shown) _toViewer(p)];
    final indexOf = {for (final (i, p) in shown.indexed) p.str('id'): i};
    final finals = _tab == _Tab.finals;
    return [
      for (final entry in sets.entries) ...[
        PageSliver(
          top: Space.xl,
          child: SectionHeader(entry.key, trailing: '${entry.value.length}'),
        ),
        SliverPadding(
          padding: const EdgeInsets.symmetric(horizontal: Space.page),
          sliver: SliverGrid.builder(
            gridDelegate: const SliverGridDelegateWithMaxCrossAxisExtent(
              maxCrossAxisExtent: 140,
              mainAxisSpacing: 6,
              crossAxisSpacing: 6,
            ),
            itemCount: entry.value.length,
            itemBuilder: (context, i) {
              final photo = entry.value[i];
              final id = photo.str('id');
              return _PhotoTile(
                photo: photo,
                finals: finals,
                heroTag: _heroTag(photo),
                picked: _picked.contains(id),
                selecting: _picked.isNotEmpty,
                onTap: () {
                  if (_picked.isNotEmpty) {
                    _toggle(id);
                  } else {
                    _openViewer(viewerPhotos, indexOf[id] ?? 0);
                  }
                },
                onLongPress: () {
                  HapticFeedback.selectionClick();
                  _toggle(id);
                },
              );
            },
          ),
        ),
        if (_tab == _Tab.selected)
          for (final p in entry.value.where((p) => p.strOrNull('note') != null))
            PageSliver(
              top: Space.xs,
              child: Text('${p.str('filename')}: “${p.str('note')}”', style: const TextStyle(fontSize: 12, color: Color(0xFFBE123C))),
            ),
      ],
      PageSliver(
        top: Space.md,
        child: Text(
          _picked.isEmpty ? 'Long-press photos to select them.' : '',
          textAlign: TextAlign.center,
          style: Theme.of(context).textTheme.bodySmall,
        ),
      ),
    ];
  }

  String _heroTag(Json photo) => 'sheet-${photo.str('id')}-${_tab.name}';

  ViewerPhoto _toViewer(Json p) {
    final edit = p.objOrNull('edit');
    final finals = _tab == _Tab.finals;
    return ViewerPhoto(
      heroTag: _heroTag(p),
      filename: finals ? (edit?.str('filename') ?? p.str('filename')) : p.str('filename'),
      thumbUrl: finals ? edit?.strOrNull('thumbUrl') : p.strOrNull('thumbUrl'),
      fullUrl: finals ? edit?.strOrNull('thumbUrl') : p.strOrNull('previewUrl'),
      loved: !finals && p.flag('loved'),
      note: finals ? null : p.strOrNull('note'),
      isRaw: !finals && p.flag('isRaw'),
      source: p,
    );
  }

  void _openViewer(List<ViewerPhoto> photos, int index) {
    final finals = _tab == _Tab.finals;
    openPhotoViewer(context, photos: photos, initialIndex: index, actions: [
      if (!finals)
        ViewerAction(
          Icons.download_rounded,
          'Download original',
          (_, photo) => _downloadOriginal(photo.source!),
          visible: (photo) => photo.source?.str('kind') == 'original',
        ),
      ViewerAction(
        Icons.delete_outline_rounded,
        finals ? 'Remove edit' : 'Delete photo',
        (viewerContext, photo) async {
          final removed = await _remove([photo.source!.str('id')], from: viewerContext);
          if (removed && viewerContext.mounted) Navigator.of(viewerContext).pop();
        },
      ),
    ]);
  }

  Future<void> _downloadOriginal(Json photo) async {
    final filename = photo.str('filename');
    final messenger = ScaffoldMessenger.maybeOf(context);
    try {
      final url = await resolveSignedUrl(_api, '$_base/photos/${photo.str('id')}/original');
      messenger?.showSnackBar(SnackBar(content: Text('Downloading $filename…')));
      await downloadToDevice(url, filename);
      messenger?.showSnackBar(SnackBar(content: Text('$filename saved to Downloads')));
    } catch (error) {
      messenger?.showSnackBar(SnackBar(content: Text(ApiException.from(error).message)));
    }
  }

  void _toggle(String id) => setState(() {
        if (!_picked.remove(id)) _picked.add(id);
      });

  /// POST /:id/photos/delete or /:id/edits/delete (≤500 ids per call).
  Future<bool> _remove(List<String> ids, {BuildContext? from}) async {
    final finals = _tab == _Tab.finals;
    final sure = await confirmSheet(
      from ?? context,
      title: finals ? 'Remove ${Fmt.plural(ids.length, 'edit')}?' : 'Delete ${Fmt.plural(ids.length, 'photo')}?',
      message: finals
          ? 'The originals stay; only the edited files are removed.'
          : 'The originals, their edits and any client picks are deleted for good.',
      confirmLabel: finals ? 'Remove edits' : 'Delete',
      destructive: true,
    );
    if (!sure || !mounted) return false;
    final ok = await runAction(
      context,
      () async {
        for (var i = 0; i < ids.length; i += 500) {
          final chunk = ids.sublist(i, i + 500 > ids.length ? ids.length : i + 500);
          await _api.post('$_base/${finals ? 'edits' : 'photos'}/delete', {'photoIds': chunk});
        }
      },
      success: finals ? 'Edits removed' : 'Photos deleted',
    );
    if (ok && mounted) {
      setState(() => _picked.removeAll(ids));
      _reload();
    }
    return ok;
  }

  Widget _selectionBar() {
    final theme = Theme.of(context);
    final finals = _tab == _Tab.finals;
    return Material(
      color: theme.colorScheme.surface,
      elevation: 8,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(Space.page, Space.sm, Space.sm, Space.sm),
          child: Row(children: [
            Expanded(child: Text('${_picked.length} selected', style: theme.textTheme.titleSmall)),
            TextButton(onPressed: () => setState(_picked.clear), child: const Text('Clear')),
            const SizedBox(width: Space.xs),
            FilledButton.icon(
              style: FilledButton.styleFrom(backgroundColor: AppColors.danger),
              onPressed: () => _remove(_picked.toList()),
              icon: const Icon(Icons.delete_outline_rounded, size: 18),
              label: Text(finals ? 'Remove edits' : 'Delete'),
            ),
          ]),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------

class _UploadPanel extends StatelessWidget {
  const _UploadPanel({
    required this.kind,
    required this.canUpload,
    required this.disabledReason,
    required this.onPick,
    this.setName,
    this.sets = const [],
    this.onSetTouched,
  });

  final String kind;
  final bool canUpload;
  final String disabledReason;
  final VoidCallback onPick;
  final TextEditingController? setName;
  final List<String> sets;
  final VoidCallback? onSetTouched;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final original = kind == 'original';
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (original && setName != null) ...[
          TextField(
            controller: setName,
            maxLength: 60,
            enabled: canUpload,
            textCapitalization: TextCapitalization.words,
            onChanged: (_) => onSetTouched?.call(),
            decoration: const InputDecoration(labelText: 'Set (event)', hintText: 'e.g. Haldi, Wedding, Reception', counterText: ''),
          ),
          if (sets.isNotEmpty && canUpload) ...[
            const SizedBox(height: Space.sm),
            Wrap(spacing: Space.xs, runSpacing: Space.xs, children: [
              for (final s in sets)
                ActionChip(
                  label: Text(s),
                  onPressed: () {
                    onSetTouched?.call();
                    setName!.text = s;
                  },
                ),
            ]),
          ],
          const SizedBox(height: Space.md),
        ],
        Row(children: [
          Icon(Icons.cloud_upload_outlined, color: theme.colorScheme.onSurfaceVariant),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(original ? 'Add photos (RAW or JPEG)' : 'Add the edited photos', style: theme.textTheme.titleSmall),
              Text(
                !canUpload
                    ? disabledReason
                    : original
                        ? 'Files upload straight to secure storage, in the background.'
                        : 'Edits match their originals by filename (IMG_1234.CR3 → IMG_1234.jpg). Others go to Extras.',
                style: theme.textTheme.bodySmall,
              ),
            ]),
          ),
        ]),
        const SizedBox(height: Space.md),
        FilledButton.icon(
          onPressed: canUpload ? onPick : null,
          icon: const Icon(Icons.add_photo_alternate_outlined, size: 18),
          label: Text(original ? 'Choose photos' : 'Choose edits'),
        ),
      ]),
    );
  }
}

class _PhotoTile extends StatelessWidget {
  const _PhotoTile({
    required this.photo,
    required this.finals,
    required this.heroTag,
    required this.picked,
    required this.selecting,
    required this.onTap,
    required this.onLongPress,
  });

  final Json photo;
  final bool finals;
  final String heroTag;
  final bool picked;
  final bool selecting;
  final VoidCallback onTap;
  final VoidCallback onLongPress;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final edit = photo.objOrNull('edit');
    final thumb = finals ? edit?.strOrNull('thumbUrl') : photo.strOrNull('thumbUrl');
    final status = finals ? edit?.str('status') : photo.str('status');
    final name = finals ? edit?.str('filename') : photo.str('filename');
    final Widget image = thumb != null
        ? Hero(
            tag: heroTag,
            child: CachedNetworkImage(
              imageUrl: thumb,
              fit: BoxFit.cover,
              fadeInDuration: const Duration(milliseconds: 220),
              placeholder: (_, _) => ColoredBox(color: scheme.surfaceContainerHighest),
              errorWidget: (_, _, _) => const Center(child: Icon(Icons.broken_image_outlined)),
            ),
          )
        : Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            if (status == 'failed')
              const Icon(Icons.warning_amber_rounded, color: AppColors.warning)
            else if (status == 'uploading')
              Icon(Icons.image_outlined, color: scheme.onSurfaceVariant)
            else
              const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2)),
            const SizedBox(height: 4),
            Text(
              status == 'failed' ? 'No preview' : (status == 'uploading' ? 'Not uploaded' : 'Processing'),
              style: TextStyle(fontSize: 11, color: scheme.onSurfaceVariant),
            ),
          ]);
    return Semantics(
      label: name,
      selected: picked,
      child: GestureDetector(
        onTap: onTap,
        onLongPress: onLongPress,
        child: AnimatedScale(
          scale: picked ? 0.92 : 1,
          duration: const Duration(milliseconds: 140),
          child: ClipRRect(
            borderRadius: BorderRadius.circular(Radii.sm),
            child: Stack(fit: StackFit.expand, children: [
              ColoredBox(color: scheme.surfaceContainerHighest, child: image),
              if (!finals && photo.flag('loved'))
                Positioned(
                  top: 5,
                  right: 5,
                  child: Container(
                    padding: const EdgeInsets.all(4),
                    decoration: BoxDecoration(color: Colors.white.withValues(alpha: 0.92), shape: BoxShape.circle),
                    child: const Icon(Icons.favorite_rounded, size: 13, color: _rose),
                  ),
                ),
              if (!finals && photo.flag('isRaw'))
                Positioned(
                  left: 5,
                  bottom: 5,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                    decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(3)),
                    child: const Text('RAW', style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w600)),
                  ),
                ),
              if (finals && photo.str('kind') == 'extra')
                Positioned(
                  left: 5,
                  bottom: 5,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 4, vertical: 1),
                    decoration: BoxDecoration(color: Colors.black.withValues(alpha: 0.6), borderRadius: BorderRadius.circular(3)),
                    child: const Text('EXTRA', style: TextStyle(color: Colors.white, fontSize: 10, fontWeight: FontWeight.w600)),
                  ),
                ),
              if (selecting)
                Positioned(
                  top: 5,
                  left: 5,
                  child: Icon(
                    picked ? Icons.check_circle_rounded : Icons.radio_button_unchecked_rounded,
                    color: picked ? AppColors.primary : Colors.white,
                    shadows: const [Shadow(color: Colors.black45, blurRadius: 4)],
                  ),
                ),
              if (picked)
                DecoratedBox(
                  decoration: BoxDecoration(
                    border: Border.all(color: AppColors.primary, width: 3),
                    borderRadius: BorderRadius.circular(Radii.sm),
                  ),
                ),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Builds a zip on the worker, polls (the screen refreshes while it builds),
/// then downloads it to the phone (the web's ZipButton).
class _ZipButtons extends ConsumerStatefulWidget {
  const _ZipButtons({
    required this.sheetId,
    required this.which,
    required this.zip,
    required this.label,
    required this.onChanged,
  });

  final String sheetId;
  final String which;
  final Json? zip;
  final String label;
  final VoidCallback onChanged;

  @override
  ConsumerState<_ZipButtons> createState() => _ZipButtonsState();
}

class _ZipButtonsState extends ConsumerState<_ZipButtons> {
  bool _busy = false;
  bool _downloading = false;

  String get _base => '/studio/contact-sheets/${widget.sheetId}';

  Future<void> _build() async {
    setState(() => _busy = true);
    final ok = await runAction(context, () => ref.read(apiProvider).post('$_base/zip', {'which': widget.which}));
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) widget.onChanged();
  }

  Future<void> _download() async {
    setState(() => _downloading = true);
    final name = '${widget.which == 'selected' ? 'selected-originals' : 'finals'}-${widget.sheetId}.zip';
    try {
      final url = await resolveSignedUrl(ref.read(apiProvider), '$_base/zip/${widget.which}');
      if (mounted) toast(context, 'Downloading the zip. Follow it in your notifications.');
      await downloadToDevice(url, name);
      if (mounted) toast(context, 'Zip saved to Downloads/Photographers4U');
    } catch (error) {
      if (mounted) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted) setState(() => _downloading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final zip = widget.zip;
    final status = zip?.str('status');
    if (status == 'building') {
      return OutlinedButton.icon(
        onPressed: null,
        icon: const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2)),
        label: Text('Zipping ${zip!.integer('files')} files…'),
      );
    }
    final ready = status == 'ready';
    final bytes = zip?.numOrNull('bytes');
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      if (ready)
        FilledButton.icon(
          onPressed: _downloading ? null : _download,
          icon: _downloading
              ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : const Icon(Icons.download_rounded, size: 18),
          label: Text('Download zip (${zip!.integer('files')}${bytes != null ? ' · ${SheetText.bytes(bytes)}' : ''})'),
        ),
      if (ready) const SizedBox(height: Space.xs),
      if (ready)
        TextButton.icon(
          onPressed: _busy ? null : _build,
          icon: _busy
              ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2))
              : const Icon(Icons.refresh_rounded, size: 18),
          label: const Text('Rebuild'),
        )
      else
        FilledButton.icon(
          onPressed: _busy ? null : _build,
          icon: _busy
              ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
              : const Icon(Icons.download_rounded, size: 18),
          label: Text(widget.label),
        ),
      if (status == 'failed') ...[
        const SizedBox(height: Space.xs),
        Text(
          '${zip!.strOrNull('error') ?? 'Zip failed.'} Try again.',
          style: const TextStyle(fontSize: 12, color: AppColors.danger),
        ),
      ],
    ]);
  }
}
