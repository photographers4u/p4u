import 'dart:math';

import 'package:dio/dio.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:image_picker/image_picker.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/tokens.dart';

/// GET /api/mobile/settings
final settingsProvider = FutureProvider.autoDispose<Json>(
  (ref) => ref.watch(apiProvider).get('/mobile/settings'),
);

final _random = Random.secure();

/// Client-made ids for splits, packages, deliverables and custom services
/// (the server accepts `^[a-z0-9-]{6,40}$`).
String newLocalId() {
  const chars = 'abcdefghijklmnopqrstuvwxyz0123456789';
  return List.generate(18, (_) => chars[_random.nextInt(chars.length)]).join();
}

/// Deep copy of a JSON map/list so drafts never mutate the loaded data.
dynamic deepCopy(dynamic value) {
  if (value is Map) {
    return <String, dynamic>{for (final e in value.entries) e.key.toString(): deepCopy(e.value)};
  }
  if (value is List) return [for (final v in value) deepCopy(v)];
  return value;
}

List<Json> copyList(List<Json> list) => [for (final item in list) deepCopy(item) as Json];

/// Digits only, as an int (null when empty).
int? digitsOrNull(String text) {
  final digits = text.replaceAll(RegExp(r'\D'), '');
  return digits.isEmpty ? null : int.tryParse(digits);
}

/// A settings block (the web's collapsible Section): title, description and
/// content, in a card.
class SettingsBlock extends StatelessWidget {
  const SettingsBlock({
    super.key,
    required this.title,
    this.description,
    required this.children,
    this.trailing,
    this.borderColor,
  });

  final String title;
  final String? description;
  final List<Widget> children;
  final Widget? trailing;
  final Color? borderColor;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final scheme = theme.colorScheme;
    return Container(
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: Radii.card,
        border: Border.all(color: borderColor ?? scheme.outline.withValues(alpha: 0.7)),
      ),
      padding: const EdgeInsets.all(Space.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(title, style: theme.textTheme.titleMedium),
                    if (description != null) ...[
                      const SizedBox(height: 2),
                      Text(description!, style: theme.textTheme.bodySmall),
                    ],
                  ],
                ),
              ),
              if (trailing != null) ...[const SizedBox(width: Space.sm), trailing!],
            ],
          ),
          if (children.isNotEmpty) const SizedBox(height: Space.md),
          ...children,
        ],
      ),
    );
  }
}

/// Wrap of read-only chips.
class ChipWrap extends StatelessWidget {
  const ChipWrap(this.items, {super.key});

  final List<String> items;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Wrap(
      spacing: Space.sm,
      runSpacing: Space.sm,
      children: [
        for (final item in items)
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            decoration: BoxDecoration(
              color: scheme.surfaceContainerHighest.withValues(alpha: 0.5),
              borderRadius: BorderRadius.circular(Radii.pill),
              border: Border.all(color: scheme.outline.withValues(alpha: 0.7)),
            ),
            child: Text(item, style: Theme.of(context).textTheme.bodySmall?.copyWith(color: scheme.onSurface)),
          ),
      ],
    );
  }
}

/// A note line with an info icon.
class InfoNote extends StatelessWidget {
  const InfoNote(this.text, {super.key, this.icon = Icons.info_outline_rounded, this.tone});

  final String text;
  final IconData icon;
  final Tone? tone;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final color = tone?.fg ?? theme.colorScheme.onSurfaceVariant;
    final body = Row(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Padding(padding: const EdgeInsets.only(top: 2), child: Icon(icon, size: 15, color: color)),
        const SizedBox(width: 6),
        Expanded(child: Text(text, style: theme.textTheme.bodySmall?.copyWith(color: color))),
      ],
    );
    if (tone == null) return body;
    return Container(
      padding: const EdgeInsets.all(Space.md),
      decoration: BoxDecoration(color: tone!.bg, borderRadius: Radii.field),
      child: body,
    );
  }
}

/// Text field that owns its controller (for rows in a draft list).
class DraftField extends StatefulWidget {
  const DraftField({
    super.key,
    required this.initial,
    required this.onChanged,
    this.label,
    this.hint,
    this.prefix,
    this.suffix,
    this.numeric = false,
    this.decimal = false,
    this.maxLength,
    this.maxLines = 1,
    this.enabled = true,
    this.dense = false,
  });

  final String initial;
  final ValueChanged<String> onChanged;
  final String? label;
  final String? hint;
  final String? prefix;
  final String? suffix;
  final bool numeric;
  final bool decimal;
  final int? maxLength;
  final int maxLines;
  final bool enabled;
  final bool dense;

  @override
  State<DraftField> createState() => _DraftFieldState();
}

class _DraftFieldState extends State<DraftField> {
  late final _controller = TextEditingController(text: widget.initial);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => TextField(
        controller: _controller,
        enabled: widget.enabled,
        maxLines: widget.maxLines,
        minLines: widget.maxLines > 1 ? 2 : 1,
        keyboardType: widget.numeric
            ? (widget.decimal ? const TextInputType.numberWithOptions(decimal: true) : TextInputType.number)
            : (widget.maxLines > 1 ? TextInputType.multiline : TextInputType.text),
        textCapitalization: widget.numeric ? TextCapitalization.none : TextCapitalization.sentences,
        inputFormatters: [
          if (widget.numeric && !widget.decimal) FilteringTextInputFormatter.digitsOnly,
          if (widget.decimal) FilteringTextInputFormatter.allow(RegExp(r'[\d.]')),
          if (widget.maxLength != null) LengthLimitingTextInputFormatter(widget.maxLength),
        ],
        onChanged: widget.onChanged,
        decoration: InputDecoration(
          labelText: widget.label,
          hintText: widget.hint,
          prefixText: widget.prefix,
          suffixText: widget.suffix,
          isDense: widget.dense,
        ),
      );
}

/// Toggle row (the web's switches and checkboxes).
class SwitchRow extends StatelessWidget {
  const SwitchRow({
    super.key,
    required this.title,
    required this.value,
    required this.onChanged,
    this.subtitle,
  });

  final String title;
  final String? subtitle;
  final bool value;
  final ValueChanged<bool>? onChanged;

  @override
  Widget build(BuildContext context) => SwitchListTile.adaptive(
        contentPadding: EdgeInsets.zero,
        value: value,
        onChanged: onChanged,
        title: Text(title, style: Theme.of(context).textTheme.bodyLarge),
        subtitle: subtitle == null ? null : Text(subtitle!, style: Theme.of(context).textTheme.bodySmall),
      );
}

/// Picks an image and uploads it through POST /api/uploads/images; returns
/// the hosted URL.
Future<String?> pickAndUploadImage(WidgetRef ref, {required String uploadKind}) async {
  final picked = await ImagePicker().pickImage(source: ImageSource.gallery, maxWidth: 2000, imageQuality: 90);
  if (picked == null) return null;
  final size = await picked.length();
  if (size > 8 * 1024 * 1024) throw ApiException('Please choose an image under 8 MB.');
  final name = picked.name.toLowerCase();
  final subtype = name.endsWith('.png')
      ? 'png'
      : name.endsWith('.webp')
          ? 'webp'
          : name.endsWith('.gif')
              ? 'gif'
              : 'jpeg';
  final form = FormData.fromMap({
    'uploadKind': uploadKind,
    'file': await MultipartFile.fromFile(picked.path, filename: picked.name, contentType: DioMediaType('image', subtype)),
  });
  try {
    final response = await ref.read(apiProvider).dio.post('/uploads/images', data: form);
    final data = response.data;
    final url = data is Map ? data['url'] : null;
    if (url is! String || url.isEmpty) throw ApiException('Upload failed.');
    return url;
  } catch (error) {
    throw ApiException.from(error);
  }
}
