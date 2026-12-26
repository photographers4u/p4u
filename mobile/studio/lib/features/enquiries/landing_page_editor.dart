import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';

/// Edit the enquiry landing page (text, contact links, form fields).
Future<bool> showLandingEditor(BuildContext context, WidgetRef ref, Json data) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _LandingForm(page: data.obj('page')));
  return saved ?? false;
}

class _LandingForm extends ConsumerStatefulWidget {
  const _LandingForm({required this.page});

  final Json page;

  @override
  ConsumerState<_LandingForm> createState() => _LandingFormState();
}

class _LandingFormState extends ConsumerState<_LandingForm> {
  late final Json p = widget.page;
  late bool _enabled = p.flag('enabled', true);
  late final _slug = TextEditingController(text: p.str('slug'));
  late final _headline = TextEditingController(text: p.str('headline'));
  late final _subtext = TextEditingController(text: p.str('subtext'));
  late final _button = TextEditingController(text: p.str('buttonLabel', 'Check availability'));
  late final _thanks = TextEditingController(text: p.str('thankYou'));
  late final _instagram = TextEditingController(text: p.str('instagram'));
  late final _whatsapp = TextEditingController(text: p.str('whatsapp'));
  late final _phone = TextEditingController(text: p.str('phone'));
  late final Set<String> _fields = p.strings('fields').toSet();

  @override
  void dispose() {
    for (final c in [_slug, _headline, _subtext, _button, _thanks, _instagram, _whatsapp, _phone]) {
      c.dispose();
    }
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Landing page',
        submitLabel: 'Save page',
        onSubmit: () => ref.read(apiProvider).patch('/studio/landing-page', {
          'enabled': _enabled,
          'slug': _slug.text.trim().toLowerCase(),
          'headline': _headline.text.trim(),
          'subtext': textOrNull(_subtext),
          'buttonLabel': _button.text.trim(),
          'thankYou': textOrNull(_thanks),
          'coverUrl': p.strOrNull('coverUrl'),
          'fields': [for (final f in L.landingFieldLabels.keys) if (_fields.contains(f)) f],
          'instagram': textOrNull(_instagram),
          'whatsapp': textOrNull(_whatsapp),
          'phone': textOrNull(_phone),
        }),
        children: [
          SwitchListTile(
            contentPadding: EdgeInsets.zero,
            title: const Text('Page is live'),
            value: _enabled,
            onChanged: (v) => setState(() => _enabled = v),
          ),
          AppTextField(controller: _slug, label: 'Link name', prefix: '/book/', capitalization: TextCapitalization.none, required: true),
          const FieldGap(),
          AppTextField(controller: _headline, label: 'Headline', required: true),
          const FieldGap(),
          AppTextField(controller: _subtext, label: 'Short intro', maxLines: 2),
          const FieldGap(),
          AppTextField(controller: _button, label: 'Button label', required: true),
          const FieldGap(),
          AppTextField(controller: _thanks, label: 'Thank-you message', maxLines: 2),
          const SizedBox(height: 18),
          const SectionHeader('Contact links'),
          AppTextField(controller: _instagram, label: 'Instagram username', capitalization: TextCapitalization.none),
          const FieldGap(),
          AppTextField(controller: _whatsapp, label: 'WhatsApp number', keyboard: TextInputType.phone),
          const FieldGap(),
          AppTextField(controller: _phone, label: 'Phone number', keyboard: TextInputType.phone),
          const SizedBox(height: 18),
          const SectionHeader('Ask clients for'),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final e in L.landingFieldLabels.entries)
              FilterChip(
                label: Text(e.value),
                selected: _fields.contains(e.key),
                onSelected: (s) => setState(() => s ? _fields.add(e.key) : _fields.remove(e.key)),
              ),
          ]),
        ],
      );
}
