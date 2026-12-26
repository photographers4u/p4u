import 'dart:convert';
import 'dart:io';

import 'package:cached_network_image/cached_network_image.dart';
import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:image_picker/image_picker.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'deliveries_screen.dart';
import 'delivery_blocks.dart';
import 'delivery_common.dart';

/// GET /mobile/deliveries/:id -> { delivery, projectName }
final deliveryProvider = FutureProvider.autoDispose.family<Json, String>((ref, id) {
  return ref.watch(apiProvider).get('/mobile/deliveries/$id');
});

enum _Tab { blocks, design, settings }

Json _clone(Json value) => (jsonDecode(jsonEncode(value)) as Map).cast<String, dynamic>();

/// What the editor's Save button persists (deliveryContentInputSchema).
Json _toContent(Json delivery) {
  final design = delivery.obj('design');
  return _clone({
    'name': delivery.str('name'),
    'theme': delivery.str('theme', 'classic'),
    'design': {
      'avatarUrl': design.strOrNull('avatarUrl'),
      'coverUrl': design.strOrNull('coverUrl'),
      'font': design.str('font', 'sans'),
      'hue': design.integer('hue', 110),
    },
    'blocks': delivery['blocks'] is List ? delivery['blocks'] : const [],
  });
}

/// Edit a deliverables page (the web's DeliveryEditor).
class DeliveryEditorScreen extends ConsumerStatefulWidget {
  const DeliveryEditorScreen({super.key, required this.id});

  final String id;

  @override
  ConsumerState<DeliveryEditorScreen> createState() => _DeliveryEditorScreenState();
}

class _DeliveryEditorScreenState extends ConsumerState<DeliveryEditorScreen> {
  _Tab _tab = _Tab.blocks;
  Json? _content;
  String _saved = '';
  bool _saving = false;

  bool get _dirty => _content != null && jsonEncode(_content) != _saved;

  void _adopt(Json delivery) {
    final content = _toContent(delivery);
    _content = content;
    _saved = jsonEncode(content);
  }

  void _changed() => setState(() {});

  Future<void> _save() async {
    if (_saving || _content == null) return;
    final snapshot = _clone(_content!);
    // Trim the way the server does, so "saved" matches.
    snapshot['name'] = snapshot.str('name').trim();
    setState(() => _saving = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/deliveries/${widget.id}', snapshot),
      success: 'Page saved',
    );
    if (!mounted) return;
    setState(() {
      _saving = false;
      if (ok) _saved = jsonEncode(_content);
    });
    if (ok) ref.invalidate(deliveriesProvider);
  }

  void _reloadServer() {
    ref.invalidate(deliveryProvider(widget.id));
    ref.invalidate(deliveriesProvider);
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(deliveryProvider(widget.id));
    if (_content == null && data.hasValue) _adopt(data.requireValue.obj('delivery'));
    final delivery = data.value?.obj('delivery');
    final content = _content;
    final status = delivery?.str('status') ?? 'draft';

    return PopScope(
      canPop: !_dirty,
      onPopInvokedWithResult: (didPop, _) async {
        if (didPop) return;
        final leave = await confirmSheet(
          context,
          title: 'Discard changes?',
          message: "You have unsaved changes on this page.",
          confirmLabel: 'Discard',
          destructive: true,
        );
        if (leave && context.mounted) {
          setState(() => _content = null);
          Navigator.of(context).pop();
        }
      },
      child: AppPage(
        title: content == null ? 'Deliverables page' : (content.str('name').isEmpty ? 'Untitled page' : content.str('name')),
        actions: [
          if (delivery != null)
            IconButton(
              tooltip: 'View',
              icon: const Icon(Icons.open_in_new_rounded),
              onPressed: () => Contact.url(context, deliveryUrl(delivery.str('slug'))),
            ),
        ],
        header: PinnedBar(
          child: ChipsBar<_Tab>(
            options: const [
              ChipOption(_Tab.blocks, 'Blocks'),
              ChipOption(_Tab.design, 'Design'),
              ChipOption(_Tab.settings, 'Settings'),
            ],
            selected: _tab,
            onSelected: (t) {
              FocusScope.of(context).unfocus();
              setState(() => _tab = t);
            },
          ),
        ),
        onRefresh: _dirty ? null : () async {
          setState(() => _content = null);
          _reloadServer();
        },
        bottomBar: content == null ? null : _SaveBar(dirty: _dirty, saving: _saving, onSave: _save),
        slivers: [
          ...asyncSlivers(data, onRetry: _reloadServer, (json) {
            final d = json.obj('delivery');
            final c = content!;
            return [
              PageSliver(top: Space.xs, child: _Header(delivery: d, status: status, projectName: json.strOrNull('projectName'))),
              ...switch (_tab) {
                _Tab.blocks => deliveryBlockSlivers(
                    context: context,
                    blocks: (c['blocks'] as List).cast<Json>(),
                    onChanged: _changed,
                  ),
                _Tab.design => [PageSliver(top: Space.md, child: _DesignPanel(content: c, onChanged: _changed))],
                _Tab.settings => [
                    PageSliver(
                      top: Space.md,
                      child: _SettingsPanel(
                        delivery: d,
                        content: c,
                        onChanged: _changed,
                        onServerChanged: _reloadServer,
                      ),
                    ),
                  ],
              },
              if (_dirty)
                PageSliver(
                  top: Space.lg,
                  child: Text(
                    'Unsaved changes. Save to update the live page.',
                    textAlign: TextAlign.center,
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                ),
            ];
          }),
        ],
      ),
    );
  }
}

class _Header extends StatelessWidget {
  const _Header({required this.delivery, required this.status, this.projectName});

  final Json delivery;
  final String status;
  final String? projectName;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final projectId = delivery.strOrNull('projectId');
    return Row(children: [
      StatusPill(DeliveryText.statusLabels[status] ?? status, tone: deliveryTone(status)),
      if (delivery['password'] != null) ...[
        const SizedBox(width: Space.sm),
        Icon(Icons.lock_rounded, size: 14, color: theme.colorScheme.onSurfaceVariant),
      ],
      const SizedBox(width: Space.sm),
      Flexible(
        child: Text('/d/${delivery.str('slug')}', style: theme.textTheme.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis),
      ),
      if (projectName != null && projectId != null) ...[
        Text(' · ', style: theme.textTheme.bodySmall),
        Flexible(
          child: GestureDetector(
            onTap: () => context.push('/projects/$projectId'),
            child: Text(
              projectName!,
              style: theme.textTheme.bodySmall?.copyWith(color: theme.colorScheme.primary),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ),
      ],
    ]);
  }
}

class _SaveBar extends StatelessWidget {
  const _SaveBar({required this.dirty, required this.saving, required this.onSave});

  final bool dirty;
  final bool saving;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Material(
      color: theme.colorScheme.surface,
      elevation: 8,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: const EdgeInsets.fromLTRB(Space.page, Space.sm, Space.page, Space.sm),
          child: Row(children: [
            Expanded(
              child: Text(
                dirty ? 'Unsaved changes' : 'All changes saved',
                style: theme.textTheme.bodySmall?.copyWith(color: dirty ? AppColors.warning : null),
              ),
            ),
            FilledButton.icon(
              onPressed: dirty && !saving ? onSave : null,
              icon: saving
                  ? const SizedBox.square(dimension: 16, child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white))
                  : Icon(dirty ? Icons.save_outlined : Icons.check_rounded, size: 18),
              label: Text(dirty ? 'Save' : 'Saved'),
            ),
          ]),
        ),
      ),
    );
  }
}

// ---------------------------------------------------------------------------
// Design
// ---------------------------------------------------------------------------

class _DesignPanel extends StatelessWidget {
  const _DesignPanel({required this.content, required this.onChanged});

  final Json content;
  final VoidCallback onChanged;

  Json get design => content['design'] as Json;

  void _set(String key, Object? value) {
    design[key] = value;
    onChanged();
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final current = content.str('theme', 'classic');
    final info = deliveryThemes[current] ?? deliveryThemes['classic']!;
    final hue = design.integer('hue', 110);
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SectionHeader('Theme'),
      SectionCard(
        padding: const EdgeInsets.all(Space.md),
        child: Row(children: [
          _ThemeSwatch(background: info.background, hue: hue),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(info.label, style: theme.textTheme.titleSmall),
              Text(info.description, style: theme.textTheme.bodySmall, maxLines: 2, overflow: TextOverflow.ellipsis),
            ]),
          ),
          const SizedBox(width: Space.sm),
          OutlinedButton(
            onPressed: () => _pickTheme(context, current),
            child: const Text('Change'),
          ),
        ]),
      ),
      const SizedBox(height: Space.xl),
      const SectionHeader('Logo or profile photo'),
      _ImagePicker(url: design.strOrNull('avatarUrl'), circle: true, onChanged: (url) => _set('avatarUrl', url)),
      const SizedBox(height: Space.xl),
      const SectionHeader('Cover photo'),
      _ImagePicker(url: design.strOrNull('coverUrl'), circle: false, onChanged: (url) => _set('coverUrl', url)),
      const SizedBox(height: Space.xl),
      const SectionHeader('Font'),
      Row(children: [
        for (final (i, e) in DeliveryText.fontLabels.entries.indexed) ...[
          if (i > 0) const SizedBox(width: Space.sm),
          Expanded(
            child: ChoiceChip(
              label: SizedBox(
                width: double.infinity,
                child: Text(
                  e.value,
                  textAlign: TextAlign.center,
                  style: TextStyle(fontFamily: e.key == 'serif' ? 'serif' : null),
                ),
              ),
              selected: design.str('font') == e.key,
              showCheckmark: false,
              onSelected: (_) => _set('font', e.key),
            ),
          ),
        ],
      ]),
      const SizedBox(height: Space.xl),
      const SectionHeader('Accent colour'),
      Container(
        height: 10,
        margin: const EdgeInsets.symmetric(horizontal: Space.lg),
        decoration: BoxDecoration(
          borderRadius: BorderRadius.circular(Radii.pill),
          gradient: LinearGradient(colors: [for (var h = 0; h <= 360; h += 60) hueColor(h, s: 0.6, l: 0.75)]),
        ),
      ),
      Slider(
        value: hue.toDouble().clamp(0, 360),
        min: 0,
        max: 360,
        activeColor: hueColor(hue, s: 0.5, l: 0.55),
        onChanged: (v) => _set('hue', v.round()),
      ),
      Text('Tints link cards and highlights.', style: theme.textTheme.bodySmall),
    ]);
  }

  Future<void> _pickTheme(BuildContext context, String current) async {
    final picked = await showAppSheet<String>(context, builder: (sheetContext) {
      final theme = Theme.of(sheetContext);
      return Padding(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Choose a theme', style: theme.textTheme.titleLarge),
          const SizedBox(height: Space.xs),
          Text('Switching resets the font and accent colour to the theme defaults.', style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.lg),
          for (final e in deliveryThemes.entries) ...[
            SectionCard(
              padding: const EdgeInsets.all(Space.md),
              borderColor: e.key == current ? AppColors.primary : null,
              onTap: () => Navigator.of(sheetContext).pop(e.key),
              child: Row(children: [
                _ThemeSwatch(background: e.value.background, hue: e.value.hue),
                const SizedBox(width: Space.md),
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(e.value.label, style: theme.textTheme.titleSmall),
                    Text(e.value.description, style: theme.textTheme.bodySmall),
                  ]),
                ),
                if (e.key == current) const Icon(Icons.check_circle_rounded, color: AppColors.primary),
              ]),
            ),
            const SizedBox(height: Space.sm),
          ],
        ]),
      );
    });
    if (picked == null || picked == current) return;
    final info = deliveryThemes[picked]!;
    content['theme'] = picked;
    design['font'] = info.font;
    design['hue'] = info.hue;
    onChanged();
  }
}

class _ThemeSwatch extends StatelessWidget {
  const _ThemeSwatch({required this.background, required this.hue});

  final Color background;
  final num hue;

  @override
  Widget build(BuildContext context) => Container(
        width: 48,
        height: 48,
        decoration: BoxDecoration(
          color: background,
          borderRadius: BorderRadius.circular(Radii.sm),
          border: Border.all(color: Colors.black.withValues(alpha: 0.06)),
        ),
        alignment: Alignment.topCenter,
        padding: const EdgeInsets.all(8),
        child: Container(
          height: 12,
          decoration: BoxDecoration(color: hueColor(hue), borderRadius: BorderRadius.circular(3)),
        ),
      );
}

const _maxImageBytes = 8 * 1024 * 1024;

/// Picks a photo and uploads it via POST /api/uploads/images
/// (uploadKind=studioCover), like the web editor. Returns the hosted URL.
Future<String?> _pickAndUpload(ApiClient api) async {
  final file = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2400, imageQuality: 88);
  if (file == null) return null;
  final size = await File(file.path).length();
  if (size > _maxImageBytes) throw ApiException('Please choose an image under 8 MB.');
  final ext = file.name.split('.').last.toLowerCase();
  final mime = switch (ext) {
    'png' => 'image/png',
    'webp' => 'image/webp',
    'gif' => 'image/gif',
    'jpg' || 'jpeg' => 'image/jpeg',
    _ => file.mimeType ?? 'image/jpeg',
  };
  final form = FormData.fromMap({
    'uploadKind': 'studioCover',
    'file': await MultipartFile.fromFile(file.path, filename: file.name, contentType: DioMediaType.parse(mime)),
  });
  final res = await api.post('/uploads/images', form);
  final url = res.strOrNull('url');
  if (url == null) throw ApiException('Upload failed.');
  return url;
}

class _ImagePicker extends ConsumerStatefulWidget {
  const _ImagePicker({required this.url, required this.circle, required this.onChanged});

  final String? url;
  final bool circle;
  final ValueChanged<String?> onChanged;

  @override
  ConsumerState<_ImagePicker> createState() => _ImagePickerState();
}

class _ImagePickerState extends ConsumerState<_ImagePicker> {
  bool _uploading = false;

  Future<void> _upload() async {
    setState(() => _uploading = true);
    try {
      final url = await _pickAndUpload(ref.read(apiProvider));
      if (url != null) widget.onChanged(url);
    } catch (error) {
      if (mounted) toast(context, ApiException.from(error).message, error: true);
    } finally {
      if (mounted) setState(() => _uploading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final url = widget.url;
    final Widget image = _uploading
        ? const Center(child: SizedBox.square(dimension: 22, child: CircularProgressIndicator(strokeWidth: 2)))
        : url != null
            ? CachedNetworkImage(
                imageUrl: url,
                fit: BoxFit.cover,
                fadeInDuration: const Duration(milliseconds: 200),
                errorWidget: (_, _, _) => const Icon(Icons.broken_image_outlined),
              )
            : Icon(Icons.add_photo_alternate_outlined, color: scheme.onSurfaceVariant);
    final buttons = Wrap(spacing: Space.sm, children: [
      FilledButton.tonal(onPressed: _uploading ? null : _upload, child: Text(url != null ? 'Replace' : 'Upload')),
      if (url != null)
        OutlinedButton.icon(
          onPressed: _uploading ? null : () => widget.onChanged(null),
          icon: const Icon(Icons.delete_outline_rounded, size: 18),
          label: const Text('Remove'),
        ),
    ]);
    if (widget.circle) {
      return Row(children: [
        ClipOval(
          child: Container(width: 64, height: 64, color: scheme.surfaceContainerHighest, child: image),
        ),
        const SizedBox(width: Space.lg),
        Expanded(child: buttons),
      ]);
    }
    return Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
      ClipRRect(
        borderRadius: Radii.card,
        child: AspectRatio(
          aspectRatio: 16 / 9,
          child: Container(color: scheme.surfaceContainerHighest, child: image),
        ),
      ),
      const SizedBox(height: Space.sm),
      buttons,
    ]);
  }
}

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

class _SettingsPanel extends ConsumerStatefulWidget {
  const _SettingsPanel({
    required this.delivery,
    required this.content,
    required this.onChanged,
    required this.onServerChanged,
  });

  final Json delivery;
  final Json content;
  final VoidCallback onChanged;
  final VoidCallback onServerChanged;

  @override
  ConsumerState<_SettingsPanel> createState() => _SettingsPanelState();
}

class _SettingsPanelState extends ConsumerState<_SettingsPanel> {
  late final _name = TextEditingController(text: widget.content.str('name'));
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  late final _hint = TextEditingController(text: widget.delivery.objOrNull('password')?.str('hint') ?? '');
  bool _busy = false;

  @override
  void dispose() {
    for (final c in [_name, _password, _confirm, _hint]) {
      c.dispose();
    }
    super.dispose();
  }

  String get _id => widget.delivery.str('id');

  Future<void> _run(Future<void> Function() action, String success) async {
    setState(() => _busy = true);
    final ok = await runAction(context, action, success: success);
    if (!mounted) return;
    setState(() => _busy = false);
    if (ok) widget.onServerChanged();
  }

  Future<void> _status(String status, String success) =>
      _run(() => ref.read(apiProvider).patch('/studio/deliveries/$_id/status', {'status': status}), success);

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final status = widget.delivery.str('status');
    final isLive = status == 'live';
    final isArchived = status == 'archived';
    final password = widget.delivery.objOrNull('password');
    final url = deliveryUrl(widget.delivery.str('slug'));
    final mismatch = _confirm.text.isNotEmpty && _password.text != _confirm.text;
    final canSetPassword = !_busy && _password.text.length >= 4 && _password.text == _confirm.text;

    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      const SectionHeader('Page title'),
      TextField(
        controller: _name,
        maxLength: 80,
        textCapitalization: TextCapitalization.words,
        decoration: const InputDecoration(hintText: 'e.g. Amit & Anagha', counterText: ''),
        onChanged: (v) {
          widget.content['name'] = v;
          widget.onChanged();
        },
      ),
      const SizedBox(height: Space.xs),
      Text('Shown at the top of the page. Save to apply.', style: theme.textTheme.bodySmall),
      const SizedBox(height: Space.xl),
      const SectionHeader('Public link'),
      SectionCard(
        padding: const EdgeInsets.fromLTRB(Space.lg, Space.xs, Space.xs, Space.xs),
        child: Row(children: [
          Expanded(child: Text(url, style: theme.textTheme.bodySmall, maxLines: 1, overflow: TextOverflow.ellipsis)),
          TextButton.icon(
            onPressed: () => Contact.copy(context, url, 'Link copied'),
            icon: const Icon(Icons.copy_rounded, size: 18),
            label: const Text('Copy'),
          ),
        ]),
      ),
      const SizedBox(height: Space.xl),
      SectionCard(
        padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.xs),
        child: SwitchListTile.adaptive(
          contentPadding: EdgeInsets.zero,
          title: const Text('Make page live'),
          subtitle: Text(isLive ? 'Anyone with the link can open it.' : 'Only you can see drafts, as a preview.'),
          value: isLive,
          onChanged: _busy || isArchived
              ? null
              : (_) => _status(isLive ? 'draft' : 'live', isLive ? 'Page moved back to draft' : 'Page is live'),
        ),
      ),
      const SizedBox(height: Space.xl),
      const SectionHeader('Password protection'),
      SectionCard(
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          if (password != null)
            Row(children: [
              const Icon(Icons.lock_rounded, size: 16),
              const SizedBox(width: 6),
              Expanded(
                child: Text.rich(TextSpan(children: [
                  const TextSpan(text: 'Protected'),
                  if (password.strOrNull('hint') != null)
                    TextSpan(text: ' · Hint: ${password.str('hint')}', style: TextStyle(color: theme.colorScheme.onSurfaceVariant)),
                ])),
              ),
            ])
          else
            Text('No password: anyone with the link can view.', style: theme.textTheme.bodySmall),
          const SizedBox(height: Space.md),
          TextField(
            controller: _password,
            obscureText: true,
            autofillHints: const [AutofillHints.newPassword],
            decoration: InputDecoration(labelText: password != null ? 'New password' : 'Password'),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: Space.md),
          TextField(
            controller: _confirm,
            obscureText: true,
            decoration: InputDecoration(labelText: 'Confirm password', errorText: mismatch ? "Passwords don't match." : null),
            onChanged: (_) => setState(() {}),
          ),
          const SizedBox(height: Space.md),
          TextField(
            controller: _hint,
            maxLength: 80,
            decoration: const InputDecoration(labelText: 'Hint for your client (optional)', hintText: 'e.g. Your wedding date', counterText: ''),
          ),
          const SizedBox(height: Space.md),
          Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
            FilledButton(
              onPressed: canSetPassword
                  ? () async {
                      final hint = _hint.text.trim();
                      await _run(
                        () => ref.read(apiProvider).put('/studio/deliveries/$_id/password', {
                          'password': _password.text,
                          'hint': hint.isEmpty ? null : hint,
                        }),
                        'Password saved',
                      );
                      if (mounted) {
                        _password.clear();
                        _confirm.clear();
                        setState(() {});
                      }
                    }
                  : null,
              child: Text(password != null ? 'Update password' : 'Set password'),
            ),
            if (password != null)
              OutlinedButton(
                onPressed: _busy
                    ? null
                    : () => _run(() => ref.read(apiProvider).delete('/studio/deliveries/$_id/password'), 'Password removed'),
                child: const Text('Remove password'),
              ),
          ]),
          const SizedBox(height: Space.sm),
          Text(
            'Passwords are stored encrypted, so share it with your client yourself. Changing it signs out anyone who already unlocked the page.',
            style: theme.textTheme.bodySmall,
          ),
        ]),
      ),
      const SizedBox(height: Space.xl),
      SectionCard(
        child: Row(children: [
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(isArchived ? 'Restore page' : 'Archive page', style: theme.textTheme.titleSmall),
              Text(
                isArchived ? 'Brings it back as a draft.' : 'Takes the page offline and moves it to Archived.',
                style: theme.textTheme.bodySmall,
              ),
            ]),
          ),
          const SizedBox(width: Space.sm),
          OutlinedButton.icon(
            onPressed: _busy
                ? null
                : () => isArchived ? _status('draft', 'Page restored as a draft') : _status('archived', 'Page archived'),
            icon: Icon(isArchived ? Icons.unarchive_outlined : Icons.archive_outlined, size: 18),
            label: Text(isArchived ? 'Restore' : 'Archive'),
          ),
        ]),
      ),
    ]);
  }
}
