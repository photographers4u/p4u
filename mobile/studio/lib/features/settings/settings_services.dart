import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/config.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/labels.dart';
import 'settings_common.dart';

// ---------------------------------------------------------------------------
// Services (StudioServicesEditor)
// ---------------------------------------------------------------------------

class ServicesTab extends ConsumerStatefulWidget {
  const ServicesTab({super.key, required this.services});

  /// `services` from /mobile/settings: state, publicSlug, specialities,
  /// categories, customServices.
  final Json services;

  @override
  ConsumerState<ServicesTab> createState() => _ServicesTabState();
}

class _ServicesTabState extends ConsumerState<ServicesTab> {
  late final String _state = widget.services.str('state', 'no-listing');
  late final List<Json> _specialities = widget.services.list('specialities');
  late final Map<String, String> _names = {for (final s in _specialities) s.str('id'): s.str('name')};

  /// specialityId -> price text.
  late final List<({String id, String price})> _initialCategories = [
    for (final c in widget.services.list('categories'))
      (id: c.str('specialityId'), price: c.numOrNull('startingPrice')?.toInt().toString() ?? ''),
  ];
  late List<({String id, String price})> _categories = [..._initialCategories];
  late final List<Json> _initialServices = copyList(widget.services.list('customServices'));
  late List<Json> _customServices = copyList(_initialServices);
  String _filter = '';
  bool _saving = false;

  bool get _editable => _state == 'editable';

  bool get _dirty =>
      jsonEncode([for (final c in _categories) [c.id, c.price]]) !=
          jsonEncode([for (final c in _initialCategories) [c.id, c.price]]) ||
      jsonEncode(_customServices) != jsonEncode(_initialServices);

  /// Categories that visible custom services keep switched on.
  Map<String, int> get _requiredBy {
    final out = <String, int>{};
    for (final s in _customServices) {
      if (s.flag('showOnProfile')) out[s.str('specialityId')] = (out[s.str('specialityId')] ?? 0) + 1;
    }
    return out;
  }

  void _toggleCategory(String id) {
    if (!_editable) return;
    final selected = _categories.any((c) => c.id == id);
    if (selected) {
      final count = _requiredBy[id];
      if (count != null && count > 0) {
        toast(
          context,
          '$count custom service${count == 1 ? ' is' : 's are'} listed under ${_names[id]}. '
          'Move ${count == 1 ? 'it' : 'them'} to another category or hide ${count == 1 ? 'it' : 'them'} first.',
          error: true,
        );
        return;
      }
      setState(() => _categories = _categories.where((c) => c.id != id).toList());
    } else {
      setState(() => _categories = [..._categories, (id: id, price: '')]);
    }
  }

  void _putService(Json service) {
    setState(() {
      final index = _customServices.indexWhere((s) => s.str('id') == service.str('id'));
      if (index < 0) {
        _customServices = [..._customServices, service];
      } else {
        _customServices = [..._customServices]..[index] = service;
      }
      // A visible service always keeps its category offered (mirrors the server).
      final cat = service.str('specialityId');
      if (service.flag('showOnProfile') && _editable && !_categories.any((c) => c.id == cat)) {
        _categories = [..._categories, (id: cat, price: service.numOrNull('startingPrice')?.toString() ?? '')];
      }
    });
  }

  Future<void> _editService(Json? service) async {
    final fallback = _categories.isNotEmpty ? _categories.first.id : (_specialities.isEmpty ? '' : _specialities.first.str('id'));
    final draft = service ??
        <String, dynamic>{
          'id': newLocalId(),
          'name': '',
          'specialityId': fallback,
          'startingPrice': null,
          'showOnProfile': _editable,
        };
    await showAppSheet<bool>(
      context,
      builder: (_) => _CustomServiceSheet(
        service: draft,
        isNew: service == null,
        specialities: _specialities,
        editable: _editable,
        onSave: _putService,
        onDelete: () => setState(() => _customServices = _customServices.where((s) => s.str('id') != draft.str('id')).toList()),
      ),
    );
  }

  Future<void> _save() async {
    if (_editable) {
      for (final c in _categories) {
        if (digitsOrNull(c.price) == null) {
          toast(context, 'Add a starting price for ${_names[c.id] ?? 'each category'}.', error: true);
          return;
        }
      }
    }
    if (_customServices.any((s) => s.str('name').trim().isEmpty)) {
      toast(context, 'Give every custom service a name.', error: true);
      return;
    }
    setState(() => _saving = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/services', {
        'categories': _editable
            ? [for (final c in _categories) {'specialityId': c.id, 'startingPrice': digitsOrNull(c.price) ?? 0}]
            : <Json>[],
        'customServices': [
          for (final s in _customServices)
            {
              'id': s.str('id'),
              'name': s.str('name').trim(),
              'specialityId': s.str('specialityId'),
              'startingPrice': s.numOrNull('startingPrice')?.toInt(),
              'showOnProfile': s.flag('showOnProfile'),
            },
        ],
      }),
      success: _editable ? 'Services saved. Your profile and search listing are updated.' : 'Services saved',
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) ref.invalidate(settingsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final slug = widget.services.strOrNull('publicSlug');
    final selectedIds = {for (final c in _categories) c.id};
    final required = _requiredBy;
    final q = _filter.trim().toLowerCase();
    final visible = q.isEmpty ? _specialities : _specialities.where((s) => s.str('name').toLowerCase().contains(q)).toList();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        if (!_editable) ...[
          Container(
            padding: const EdgeInsets.all(Space.md),
            decoration: BoxDecoration(color: AppColors.warningSoft, borderRadius: Radii.field, border: Border.all(color: const Color(0xFFFDE68A))),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Icon(Icons.lock_rounded, size: 16, color: AppColors.warning),
                const SizedBox(width: Space.sm),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(
                        _state == 'no-listing'
                            ? "You don't have a Photographers4U listing yet, so categories can't be set and custom services stay private to your studio."
                            : "Your listing is still in onboarding or under review. Categories unlock once it's approved; until then they're the ones from your application.",
                        style: theme.textTheme.bodySmall?.copyWith(color: const Color(0xFF92400E)),
                      ),
                      if (_state == 'no-listing')
                        TextButton(
                          style: TextButton.styleFrom(padding: EdgeInsets.zero, visualDensity: VisualDensity.compact),
                          onPressed: () => context.push('/profile/setup'),
                          child: const Text('List your studio'),
                        ),
                    ],
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: Space.md),
        ],
        SettingsBlock(
          title: 'Photographers4U categories',
          description: 'The categories clients filter by on Photographers4U. Pick every kind of shoot you take and set your starting price for each.',
          trailing: slug == null
              ? null
              : OutlinedButton.icon(
                  style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                  onPressed: () => Contact.url(context, '${AppConfig.siteBase}/p/$slug'),
                  icon: const Icon(Icons.open_in_new_rounded, size: 16),
                  label: const Text('View profile'),
                ),
          children: [
            SearchField(hint: 'Filter categories…', onChanged: (v) => setState(() => _filter = v)),
            const SizedBox(height: Space.md),
            Wrap(
              spacing: Space.sm,
              runSpacing: Space.sm,
              children: [
                for (final s in visible)
                  FilterChip(
                    label: Row(mainAxisSize: MainAxisSize.min, children: [
                      Text(s.str('name')),
                      if (selectedIds.contains(s.str('id')) && required.containsKey(s.str('id'))) ...[
                        const SizedBox(width: 4),
                        const Icon(Icons.lock_rounded, size: 12),
                      ],
                    ]),
                    selected: selectedIds.contains(s.str('id')),
                    onSelected: _editable ? (_) => _toggleCategory(s.str('id')) : null,
                  ),
              ],
            ),
            if (_categories.isNotEmpty) ...[
              const SizedBox(height: Space.lg),
              const SectionHeader('Starting prices'),
              for (final c in _categories)
                Padding(
                  padding: const EdgeInsets.only(bottom: Space.sm),
                  child: Row(children: [
                    Expanded(
                      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text(_names[c.id] ?? 'Unknown', style: theme.textTheme.titleSmall, maxLines: 1, overflow: TextOverflow.ellipsis),
                        if ((required[c.id] ?? 0) > 0) Text(Fmt.plural(required[c.id]!, 'custom service'), style: theme.textTheme.bodySmall),
                      ]),
                    ),
                    const SizedBox(width: Space.md),
                    SizedBox(
                      width: 140,
                      child: DraftField(
                        key: ValueKey('price-${c.id}'),
                        initial: c.price,
                        numeric: true,
                        maxLength: 9,
                        prefix: '₹ ',
                        hint: '0',
                        dense: true,
                        enabled: _editable,
                        onChanged: (v) => setState(() {
                          _categories = [for (final x in _categories) x.id == c.id ? (id: x.id, price: v) : x];
                        }),
                      ),
                    ),
                  ]),
                ),
            ],
          ],
        ),
        const SizedBox(height: Space.md),
        SettingsBlock(
          title: 'Your custom services',
          description: 'Name your own packages, like “Pre-wedding film” or “Jewellery catalogue”. Each one is listed under a category, so clients still find you through that filter.',
          children: [
            if (_customServices.isEmpty)
              Container(
                padding: const EdgeInsets.symmetric(vertical: Space.xl),
                decoration: BoxDecoration(borderRadius: Radii.field, border: Border.all(color: theme.colorScheme.outline)),
                child: Text('No custom services yet.', textAlign: TextAlign.center, style: theme.textTheme.bodySmall),
              )
            else
              for (final s in _customServices)
                Padding(
                  padding: const EdgeInsets.only(bottom: Space.sm),
                  child: SectionCard(
                    padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.md),
                    onTap: () => _editService(s),
                    child: Row(children: [
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(s.str('name').isEmpty ? 'Untitled service' : s.str('name'), style: theme.textTheme.titleSmall),
                          Text(
                            '${_names[s.str('specialityId')] ?? 'Unknown'} · ${s.numOrNull('startingPrice') == null ? 'No price' : Fmt.inr(s.numOrNull('startingPrice'))}',
                            style: theme.textTheme.bodySmall,
                          ),
                        ]),
                      ),
                      StatusPill(s.flag('showOnProfile') ? 'Shown' : 'Hidden', tone: s.flag('showOnProfile') ? Tone.success : Tone.neutral),
                      IconButton(
                        tooltip: 'Delete',
                        icon: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                        onPressed: () => setState(() => _customServices = _customServices.where((x) => x.str('id') != s.str('id')).toList()),
                      ),
                    ]),
                  ),
                ),
            Align(
              alignment: Alignment.centerLeft,
              child: OutlinedButton.icon(
                onPressed: _specialities.isEmpty ? null : () => _editService(null),
                icon: const Icon(Icons.add_rounded),
                label: const Text('Add custom service'),
              ),
            ),
            const SizedBox(height: Space.md),
            const InfoNote('Showing a service on your profile also turns on its category, priced at your cheapest service in it, so you appear in that search filter.'),
          ],
        ),
        const SizedBox(height: Space.md),
        _SaveRow(dirty: _dirty, saving: _saving, label: 'Save services', onSave: _save),
        const SizedBox(height: Space.xl),
        Text('USED INSIDE PROJECTS', style: theme.textTheme.labelSmall?.copyWith(color: theme.colorScheme.onSurfaceVariant)),
        const SizedBox(height: Space.sm),
        SettingsBlock(
          title: 'Crew roles',
          description: "Appear as crew sizes on every event in a project's schedule.",
          children: [ChipWrap(L.crewSlotLabels.values.toList())],
        ),
        const SizedBox(height: Space.md),
        SettingsBlock(
          title: 'Other services',
          description: 'Additional services you can add to an event in the project schedule.',
          children: [ChipWrap(L.eventServiceLabels.values.toList())],
        ),
        const SizedBox(height: Space.md),
        SettingsBlock(
          title: 'Deliverables',
          description: "Your studio's list of deliverables, used to build packages and fill in new projects.",
          children: [ChipWrap(L.deliverableTypeLabels.values.toList())],
        ),
        const SizedBox(height: Space.sm),
        Text(
          'These are the standard lists for now. Adding, renaming and reordering your own is coming next.',
          style: theme.textTheme.bodySmall,
        ),
      ],
    );
  }
}

class _CustomServiceSheet extends StatefulWidget {
  const _CustomServiceSheet({
    required this.service,
    required this.isNew,
    required this.specialities,
    required this.editable,
    required this.onSave,
    required this.onDelete,
  });

  final Json service;
  final bool isNew;
  final List<Json> specialities;
  final bool editable;
  final ValueChanged<Json> onSave;
  final VoidCallback onDelete;

  @override
  State<_CustomServiceSheet> createState() => _CustomServiceSheetState();
}

class _CustomServiceSheetState extends State<_CustomServiceSheet> {
  late final _name = TextEditingController(text: widget.service.str('name'));
  late final _price = TextEditingController(text: widget.service.numOrNull('startingPrice')?.toInt().toString() ?? '');
  late String _speciality = widget.service.str('specialityId');
  late bool _show = widget.service.flag('showOnProfile');

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: widget.isNew ? 'Add custom service' : 'Edit custom service',
        subtitle: 'Changes are saved when you tap “Save services”.',
        submitLabel: 'Done',
        onSubmit: () async {
          widget.onSave({
            'id': widget.service.str('id'),
            'name': _name.text.trim(),
            'specialityId': _speciality,
            'startingPrice': digitsOrNull(_price.text),
            'showOnProfile': _show,
          });
        },
        children: [
          AppTextField(controller: _name, label: 'Service name', required: true, hint: 'e.g. Pre-wedding film', formatters: [LengthLimitingTextInputFormatter(80)]),
          const FieldGap(),
          LabelDropdown(
            label: 'Listed under',
            labels: {for (final s in widget.specialities) s.str('id'): s.str('name')},
            value: _speciality,
            onChanged: (v) => setState(() => _speciality = v ?? _speciality),
          ),
          const FieldGap(),
          AppTextField.money(_price, 'Starting price'),
          const FieldGap(),
          SwitchRow(
            title: 'Show on my profile',
            subtitle: widget.editable ? null : 'Available once your listing is approved.',
            value: _show,
            onChanged: widget.editable ? (v) => setState(() => _show = v) : null,
          ),
          if (!widget.isNew)
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: AppColors.danger),
              onPressed: () {
                widget.onDelete();
                Navigator.of(context).pop();
              },
              icon: const Icon(Icons.delete_outline_rounded),
              label: const Text('Delete service'),
            ),
        ],
      );
}

class _SaveRow extends StatelessWidget {
  const _SaveRow({required this.dirty, required this.saving, required this.label, required this.onSave});

  final bool dirty;
  final bool saving;
  final String label;
  final VoidCallback onSave;

  @override
  Widget build(BuildContext context) => Row(
        mainAxisAlignment: MainAxisAlignment.end,
        children: [
          if (dirty) ...[
            const StatusPill('Unsaved changes', tone: Tone.warning, icon: Icons.error_outline_rounded),
            const SizedBox(width: Space.md),
          ],
          FilledButton(
            onPressed: !dirty || saving ? null : onSave,
            child: saving
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white))
                : Text(dirty ? label : 'Saved'),
          ),
        ],
      );
}

// ---------------------------------------------------------------------------
// Packages (StudioPackagesEditor)
// ---------------------------------------------------------------------------

const _quantities = [1, 2, 3, 4, 5, 10, 15, 20, 25, 50, 75, 100, 150, 200, 250, 300, 400, 500, 750, 1000];

class PackagesTab extends ConsumerStatefulWidget {
  const PackagesTab({super.key, required this.packages});

  final List<Json> packages;

  @override
  ConsumerState<PackagesTab> createState() => _PackagesTabState();
}

class _PackagesTabState extends ConsumerState<PackagesTab> {
  late final List<Json> _initial = copyList(widget.packages);
  late List<Json> _packages = copyList(widget.packages);
  bool _saving = false;

  bool get _dirty => jsonEncode(_packages) != jsonEncode(_initial);

  Future<void> _edit(Json? pkg) async {
    final draft = pkg != null
        ? deepCopy(pkg) as Json
        : <String, dynamic>{
            'id': newLocalId(),
            'name': 'Package ${_packages.length + 1}',
            'deliverables': [
              {'id': newLocalId(), 'type': 'candid_photos', 'quantity': null, 'edit': 'edited'},
            ],
            'services': <String>[],
          };
    await showAppSheet<bool>(
      context,
      builder: (_) => _PackageSheet(
        pkg: draft,
        isNew: pkg == null,
        onDone: (updated) => setState(() {
          final index = _packages.indexWhere((p) => p.str('id') == updated.str('id'));
          _packages = index < 0 ? [..._packages, updated] : ([..._packages]..[index] = updated);
        }),
        onDelete: () => _remove(draft.str('id')),
      ),
    );
  }

  void _remove(String id) => setState(() => _packages = _packages.where((p) => p.str('id') != id).toList());

  Future<void> _save() async {
    if (_packages.any((p) => p.str('name').trim().isEmpty)) {
      toast(context, 'Give every package a name.', error: true);
      return;
    }
    setState(() => _saving = true);
    final ok = await runAction(
      context,
      () => ref.read(apiProvider).put('/studio/packages', {'packages': _packages}),
      success: 'Packages saved',
    );
    if (!mounted) return;
    setState(() => _saving = false);
    if (ok) ref.invalidate(settingsProvider);
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Text(
          "Group a set of deliverables and other services into a named package. Apply it in one click from a project's Deliverables tab instead of adding each item every time.",
          style: theme.textTheme.bodySmall,
        ),
        const SizedBox(height: Space.md),
        if (_packages.isEmpty)
          const SectionCard(
            child: EmptyState(
              icon: Icons.inventory_2_outlined,
              title: 'No packages yet',
              message: 'Create the packages you usually sell, like “Wedding essentials” or “2 candid photographer setup”.',
            ),
          ),
        for (final p in _packages)
          Padding(
            padding: const EdgeInsets.only(bottom: Space.sm),
            child: SectionCard(
              onTap: () => _edit(p),
              child: Row(children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Wrap(spacing: Space.sm, crossAxisAlignment: WrapCrossAlignment.center, children: [
                      Text(p.str('name').isEmpty ? 'Untitled package' : p.str('name'), style: theme.textTheme.titleSmall),
                      if (p.flag('isPublic')) const StatusPill('On profile', tone: Tone.success, icon: Icons.public_rounded),
                    ]),
                    const SizedBox(height: 2),
                    Text(_summary(p), style: theme.textTheme.bodySmall, maxLines: 2, overflow: TextOverflow.ellipsis),
                  ]),
                ),
                IconButton(tooltip: 'Edit', icon: const Icon(Icons.edit_outlined), onPressed: () => _edit(p)),
                IconButton(
                  tooltip: 'Delete',
                  icon: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                  onPressed: () => _remove(p.str('id')),
                ),
              ]),
            ),
          ),
        const SizedBox(height: Space.sm),
        Row(children: [
          OutlinedButton.icon(onPressed: () => _edit(null), icon: const Icon(Icons.add_rounded), label: const Text('New package')),
          const Spacer(),
          FilledButton(
            onPressed: !_dirty || _saving ? null : _save,
            child: _saving
                ? const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: Colors.white))
                : Text(_dirty ? 'Save packages' : 'Saved'),
          ),
        ]),
        if (_dirty) ...[
          const SizedBox(height: Space.sm),
          const Align(alignment: Alignment.centerRight, child: StatusPill('Unsaved changes', tone: Tone.warning, icon: Icons.error_outline_rounded)),
        ],
      ],
    );
  }

  String _summary(Json p) {
    final price = p.numOrNull('price');
    final count = p.list('deliverables').length;
    final services = p.strings('services');
    return [
      if (price != null) Fmt.inr(price),
      Fmt.plural(count, 'deliverable'),
      if (services.isNotEmpty) services.map((s) => L.of(L.eventServiceLabels, s)).join(', '),
    ].join(' · ');
  }
}

class _PackageSheet extends StatefulWidget {
  const _PackageSheet({required this.pkg, required this.isNew, required this.onDone, required this.onDelete});

  final Json pkg;
  final bool isNew;
  final ValueChanged<Json> onDone;
  final VoidCallback onDelete;

  @override
  State<_PackageSheet> createState() => _PackageSheetState();
}

class _PackageSheetState extends State<_PackageSheet> {
  late final _name = TextEditingController(text: widget.pkg.str('name'));
  late final _price = TextEditingController(text: widget.pkg.numOrNull('price')?.toInt().toString() ?? '');
  late final _description = TextEditingController(text: widget.pkg.str('description'));
  late bool _public = widget.pkg.flag('isPublic');
  late List<Json> _items = copyList(widget.pkg.list('deliverables'));
  late List<String> _services = [...widget.pkg.strings('services')];

  @override
  void dispose() {
    _name.dispose();
    _price.dispose();
    _description.dispose();
    super.dispose();
  }

  void _move(int from, int to) {
    if (to < 0 || to >= _items.length) return;
    setState(() {
      final next = [..._items];
      final moved = next.removeAt(from);
      next.insert(to, moved);
      _items = next;
    });
  }

  void _update(int index, String key, dynamic value) => setState(() {
        _items = [..._items]..[index] = {..._items[index], key: value};
      });

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return FormSheet(
      title: widget.isNew ? 'New package' : 'Edit package',
      subtitle: 'Changes are saved when you tap “Save packages”.',
      submitLabel: 'Done',
      onSubmit: () async {
        final price = digitsOrNull(_price.text);
        final description = _description.text.trim();
        widget.onDone({
          'id': widget.pkg.str('id'),
          'name': _name.text.trim(),
          'deliverables': _items,
          'services': _services,
          'price': price,
          'description': description.isEmpty ? null : description,
          'isPublic': _public,
        });
      },
      children: [
        AppTextField(controller: _name, label: 'Package name', required: true, formatters: [LengthLimitingTextInputFormatter(80)]),
        const FieldGap(),
        AppTextField(controller: _price, label: 'Price (₹)', keyboard: TextInputType.number, hint: 'e.g. 85000', formatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(9)]),
        const FieldGap(),
        AppTextField(controller: _description, label: 'Short description', hint: "Who it's for, hours of coverage, travel…", formatters: [LengthLimitingTextInputFormatter(300)]),
        const FieldGap(),
        SwitchRow(
          title: 'Show on my Photographers4U profile',
          subtitle: "Clients see the name, price and what's included.${_price.text.trim().isEmpty ? ' Without a price it shows “Ask for price”.' : ''}",
          value: _public,
          onChanged: (v) => setState(() => _public = v),
        ),
        const SizedBox(height: Space.md),
        const SectionHeader('Deliverables'),
        for (var i = 0; i < _items.length; i++)
          Container(
            key: ValueKey(_items[i].str('id')),
            margin: const EdgeInsets.only(bottom: Space.sm),
            padding: const EdgeInsets.all(Space.sm),
            decoration: BoxDecoration(borderRadius: Radii.field, border: Border.all(color: theme.colorScheme.outline)),
            child: Column(children: [
              Row(children: [
                Expanded(
                  child: LabelDropdown(
                    label: 'Deliverable',
                    labels: L.deliverableTypeLabels,
                    value: _items[i].str('type'),
                    onChanged: (v) => _update(i, 'type', v ?? _items[i].str('type')),
                  ),
                ),
                IconButton(tooltip: 'Move up', onPressed: i == 0 ? null : () => _move(i, i - 1), icon: const Icon(Icons.arrow_upward_rounded)),
                IconButton(tooltip: 'Move down', onPressed: i == _items.length - 1 ? null : () => _move(i, i + 1), icon: const Icon(Icons.arrow_downward_rounded)),
              ]),
              const SizedBox(height: Space.sm),
              Row(children: [
                Expanded(
                  child: LabelDropdown(
                    label: 'Quantity',
                    labels: {for (final q in _quantities) '$q': '$q'},
                    value: _items[i].numOrNull('quantity')?.toInt().toString(),
                    allowEmpty: true,
                    emptyLabel: 'Unlimited',
                    onChanged: (v) => _update(i, 'quantity', v == null ? null : int.parse(v)),
                  ),
                ),
                const SizedBox(width: Space.sm),
                Expanded(
                  child: LabelDropdown(
                    label: 'Editing',
                    labels: L.deliverableEditLabels,
                    value: _items[i].str('edit'),
                    onChanged: (v) => _update(i, 'edit', v ?? 'edited'),
                  ),
                ),
                IconButton(
                  tooltip: 'Remove',
                  icon: const Icon(Icons.delete_outline_rounded, color: AppColors.danger),
                  onPressed: () => setState(() => _items = [..._items]..removeAt(i)),
                ),
              ]),
            ]),
          ),
        Align(
          alignment: Alignment.centerLeft,
          child: OutlinedButton.icon(
            onPressed: _items.length >= 30
                ? null
                : () => setState(() {
                      final used = _items.map((x) => x.str('type')).toSet();
                      final type = L.deliverableTypeLabels.keys.firstWhere((t) => !used.contains(t), orElse: () => 'candid_photos');
                      _items = [..._items, {'id': newLocalId(), 'type': type, 'quantity': null, 'edit': 'edited'}];
                    }),
            icon: const Icon(Icons.add_rounded),
            label: const Text('Add deliverable'),
          ),
        ),
        const SizedBox(height: Space.md),
        const SectionHeader('Other services included'),
        Wrap(
          spacing: Space.sm,
          runSpacing: Space.sm,
          children: [
            for (final e in L.eventServiceLabels.entries)
              FilterChip(
                label: Text(e.value),
                selected: _services.contains(e.key),
                onSelected: (on) => setState(() => _services = on ? [..._services, e.key] : _services.where((s) => s != e.key).toList()),
              ),
          ],
        ),
        if (!widget.isNew) ...[
          const SizedBox(height: Space.md),
          TextButton.icon(
            style: TextButton.styleFrom(foregroundColor: AppColors.danger),
            onPressed: () {
              widget.onDelete();
              Navigator.of(context).pop();
            },
            icon: const Icon(Icons.delete_outline_rounded),
            label: const Text('Delete package'),
          ),
        ],
      ],
    );
  }
}
