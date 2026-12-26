import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';

/// Client-side copies of src/lib/contact-sheet.ts.
abstract final class SheetText {
  static const statusLabels = <String, String>{
    'selecting': 'Client selecting',
    'submitted': 'Selection received',
    'delivered': 'Finals delivered',
    'closed': 'Closed',
  };

  static const rawExtensions = [
    'cr2', 'cr3', 'nef', 'nrw', 'arw', 'srf', 'sr2', 'raf', 'dng', 'orf', 'rw2', 'pef', 'srw', '3fr', 'iiq', //
  ];
  static const imageExtensions = ['jpg', 'jpeg', 'png', 'heic', 'heif', 'webp', 'tif', 'tiff'];

  static String ext(String name) {
    final dot = name.lastIndexOf('.');
    return dot > 0 ? name.substring(dot + 1).toLowerCase() : '';
  }

  static bool isRaw(String name) => rawExtensions.contains(ext(name));
  static bool isImage(String name) => imageExtensions.contains(ext(name));

  static String mimeOf(String name) => switch (ext(name)) {
        'jpg' || 'jpeg' => 'image/jpeg',
        'png' => 'image/png',
        'heic' => 'image/heic',
        'heif' => 'image/heif',
        'webp' => 'image/webp',
        'tif' || 'tiff' => 'image/tiff',
        _ => '',
      };

  /// Filename stem, lower-cased (fileStem in src/lib/contact-sheet.ts).
  static String stem(String name) {
    final base = name.split(RegExp(r'[\\/]')).last;
    final dot = base.lastIndexOf('.');
    return (dot > 0 ? base.substring(0, dot) : base).trim().toLowerCase();
  }

  /// Comma-separated stems for Lightroom's Library Filter.
  static String lightroomFilter(List<String> names) => names.map(stem).join(', ');

  /// 1.2 MB, like formatBytes.
  static String bytes(num value) {
    if (value < 1024) return '${value.toInt()} B';
    const units = ['KB', 'MB', 'GB', 'TB'];
    var v = value / 1024;
    var unit = 0;
    while (v >= 1024 && unit < units.length - 1) {
      v /= 1024;
      unit++;
    }
    return '${v.toStringAsFixed(v < 10 ? 1 : 0)} ${units[unit]}';
  }
}

Tone sheetTone(String status) => switch (status) {
      'selecting' => Tone.primary,
      'submitted' => Tone.danger,
      'delivered' => Tone.success,
      _ => Tone.neutral,
    };

/// FormSheet pops with `true`; the created sheet is read from here.
abstract final class NewSheetResult {
  static ({String id, bool existing})? last;
}

/// New Contact Sheet (the web's NewSheetButton dialog).
/// POST /studio/contact-sheets -> { id, existing }.
Future<({String id, bool existing})?> showNewSheetSheet(BuildContext context, {required List<Json> projects}) async {
  NewSheetResult.last = null;
  final saved = await showAppSheet<bool>(context, builder: (_) => _SheetForm(projects: projects));
  return saved == true ? NewSheetResult.last : null;
}

/// Contact Sheet settings (the web's SheetSettingsButton). PATCH /:id.
Future<bool> showSheetSettings(BuildContext context, {required Json sheet}) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _SheetForm(sheet: sheet));
  if (saved == true && context.mounted) toast(context, 'Saved');
  return saved == true;
}

class _SheetForm extends ConsumerStatefulWidget {
  const _SheetForm({this.sheet, this.projects = const []});

  final Json? sheet;
  final List<Json> projects;

  @override
  ConsumerState<_SheetForm> createState() => _SheetFormState();
}

class _SheetFormState extends ConsumerState<_SheetForm> {
  late final Json s = widget.sheet ?? {};
  late final _title = TextEditingController(text: s.str('title'));
  late final _client = TextEditingController(text: s.str('clientName'));
  final _phone = TextEditingController();
  late final _email = TextEditingController(text: s.str('clientEmail'));
  late final _limit = TextEditingController(text: s.numOrNull('selectionLimit')?.toString() ?? '');
  late final _pin = TextEditingController(text: s.str('pin'));
  late final _message = TextEditingController(text: s.str('message'));
  String? _projectId;
  late bool _watermark = widget.sheet == null ? true : s.flag('watermark', true);

  bool get _editing => widget.sheet != null;

  @override
  void dispose() {
    for (final c in [_title, _client, _phone, _email, _limit, _pin, _message]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final digits = [FilteringTextInputFormatter.digitsOnly];
    return FormSheet(
      title: _editing ? 'Contact Sheet settings' : 'New Contact Sheet',
      subtitle: _editing ? null : 'One private link per client. They heart the photos they want; you get the originals in one zip.',
      submitLabel: _editing ? 'Save' : 'Create',
      onSubmit: () async {
        final api = ref.read(apiProvider);
        final limit = intOrNull(_limit);
        if (_editing) {
          await api.patch('/studio/contact-sheets/${s.str('id')}', {
            'title': _title.text.trim(),
            'clientName': _client.text.trim(),
            'clientEmail': _email.text.trim().isEmpty ? null : _email.text.trim(),
            'watermark': _watermark,
            'selectionLimit': limit,
            'pin': textOrNull(_pin),
            'message': textOrNull(_message),
          });
        } else {
          final res = await api.post('/studio/contact-sheets', {
            'title': _title.text.trim(),
            'clientName': _client.text.trim(),
            'clientPhone': _phone.text.trim(),
            'clientEmail': _email.text.trim().isEmpty ? null : _email.text.trim(),
            'projectId': _projectId,
            'watermark': _watermark,
            'selectionLimit': limit,
            'pin': textOrNull(_pin),
          });
          NewSheetResult.last = (id: res.str('id'), existing: res.flag('existing'));
        }
      },
      children: [
        AppTextField(controller: _title, label: 'Title', required: true, hint: 'Priya & Arjun wedding', capitalization: TextCapitalization.words),
        const FieldGap(),
        AppTextField(controller: _client, label: 'Client name', required: true, capitalization: TextCapitalization.words),
        if (!_editing) ...[
          const FieldGap(),
          AppTextField(
            controller: _phone,
            label: 'Client WhatsApp',
            required: true,
            keyboard: TextInputType.phone,
            hint: '98765 43210',
            validator: (v) {
              final value = (v ?? '').trim();
              if (value.isEmpty) return 'Client WhatsApp number is required';
              return null;
            },
          ),
        ],
        const FieldGap(),
        AppTextField(
          controller: _email,
          label: 'Client email',
          keyboard: TextInputType.emailAddress,
          capitalization: TextCapitalization.none,
          hint: _editing ? null : 'We email them when finals are ready.',
        ),
        if (!_editing && widget.projects.isNotEmpty) ...[
          const FieldGap(),
          LabelDropdown(
            label: 'Project',
            labels: {for (final p in widget.projects) p.str('id'): '${p.str('name')} · ${p.str('clientName')}'},
            value: _projectId,
            allowEmpty: true,
            emptyLabel: 'No project',
            onChanged: (v) => setState(() => _projectId = v),
          ),
        ],
        const FieldGap(),
        Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Expanded(
            child: AppTextField(
              controller: _limit,
              label: 'Selection limit',
              hint: 'Blank = no limit',
              keyboard: TextInputType.number,
              formatters: digits,
              validator: (v) {
                final n = int.tryParse((v ?? '').trim());
                if ((v ?? '').trim().isEmpty) return null;
                if (n == null || n < 1) return 'At least 1';
                if (n > 10000) return 'At most 10,000';
                return null;
              },
            ),
          ),
          const SizedBox(width: Space.md),
          Expanded(
            child: AppTextField(
              controller: _pin,
              label: 'PIN',
              hint: _editing ? 'Changing it signs the client out' : 'Optional 4 digits',
              keyboard: TextInputType.number,
              formatters: [...digits, LengthLimitingTextInputFormatter(4)],
              validator: (v) {
                final value = (v ?? '').trim();
                if (value.isEmpty || RegExp(r'^\d{4}$').hasMatch(value)) return null;
                return 'PIN must be 4 digits';
              },
            ),
          ),
        ]),
        if (_editing) ...[
          const FieldGap(),
          AppTextField(
            controller: _message,
            label: 'Note to the client',
            maxLines: 3,
            hint: 'Pick up to 200 favourites for the album by Sunday.',
            formatters: [LengthLimitingTextInputFormatter(600)],
          ),
        ],
        const FieldGap(),
        SwitchListTile.adaptive(
          contentPadding: EdgeInsets.zero,
          value: _watermark,
          onChanged: (v) => setState(() => _watermark = v),
          title: Text(_editing ? 'Watermark previews' : 'Watermark previews with my studio name'),
          subtitle: _editing ? const Text('Applies to photos uploaded from now on.') : null,
        ),
      ],
    );
  }
}
