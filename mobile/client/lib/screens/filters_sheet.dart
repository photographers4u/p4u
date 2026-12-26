import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/ui/tokens.dart';

import '../data/catalog.dart';
import '../data/client_api.dart';
import '../ui/kit.dart';

/// Only what the explore API can filter on. Choices are a draft until "Show
/// results"; closing discards them.
class FiltersSheet extends ConsumerStatefulWidget {
  const FiltersSheet({super.key, required this.initial});

  final ExploreFilters initial;

  @override
  ConsumerState<FiltersSheet> createState() => _FiltersSheetState();
}

class _FiltersSheetState extends ConsumerState<FiltersSheet> {
  late ExploreFilters _draft = widget.initial;
  int _tab = 0;
  String _cityQuery = '';

  @override
  Widget build(BuildContext context) {
    final counts = [_draft.specialities.length, _draft.city == null ? 0 : 1, _draft.experience == null ? 0 : 1];
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: SizedBox(
        height: MediaQuery.sizeOf(context).height * 0.68,
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: 8),
            child: Row(children: [
              IconButton(tooltip: 'Close filters', onPressed: () => Navigator.of(context).pop(), icon: const Icon(Icons.close_rounded)),
              Expanded(child: Text('Filters', textAlign: TextAlign.center, style: ts(17, C.heading, w600))),
              TextButton(
                onPressed: () => setState(
                  () => _draft = _draft.copyWith(specialities: const [], city: () => null, experience: () => null),
                ),
                child: const Text('Clear all'),
              ),
            ]),
          ),
          const Divider(),
          Expanded(
            child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
              Container(
                width: 128,
                color: AppColors.surface,
                child: Column(children: [
                  for (final (i, name) in const ['Speciality', 'City', 'Experience'].indexed)
                    InkWell(
                      onTap: () => setState(() => _tab = i),
                      child: Container(
                        padding: const EdgeInsets.fromLTRB(15, 15, 8, 15),
                        decoration: BoxDecoration(
                          color: _tab == i ? Colors.white : null,
                          border: Border(left: BorderSide(width: 3, color: _tab == i ? C.brand : Colors.transparent)),
                        ),
                        child: Row(children: [
                          Expanded(
                            child: Text(name, style: ts(14, _tab == i ? C.heading : C.body, _tab == i ? w600 : FontWeight.w400)),
                          ),
                          if (counts[i] > 0) Badge(label: Text('${counts[i]}'), backgroundColor: C.brand),
                        ]),
                      ),
                    ),
                ]),
              ),
              Expanded(child: Material(color: Colors.white, child: _options())),
            ]),
          ),
          Container(
            padding: EdgeInsets.fromLTRB(16, 14, 16, MediaQuery.viewPaddingOf(context).bottom + 12),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.line))),
            child: Btn('Show results', onPressed: () => Navigator.of(context).pop(_draft)),
          ),
        ]),
      ),
    );
  }

  Widget _options() {
    const padding = EdgeInsets.fromLTRB(16, 8, 16, 24);
    switch (_tab) {
      case 0:
        return switch (ref.watch(specialitiesProvider)) {
          AsyncValue(:final value?) => ListView(padding: padding, children: [
              Text('Shows photographers offering any of these.', style: ts(12.5, C.muted)),
              for (final (name, slug) in value)
                _Option(
                  name,
                  multi: true,
                  selected: _draft.specialities.contains(slug),
                  onTap: () => setState(() {
                    final now = _draft.specialities;
                    _draft = _draft.copyWith(
                      specialities: now.contains(slug) ? now.where((s) => s != slug).toList() : [...now, slug],
                    );
                  }),
                ),
            ]),
          AsyncValue(isLoading: true) => const Center(child: CircularProgressIndicator()),
          _ => ListView(padding: padding, children: [
              Text("Couldn't load specialities.", style: ts(14, C.muted)),
              Align(
                alignment: Alignment.centerLeft,
                child: TextButton(onPressed: () => ref.invalidate(specialitiesProvider), child: const Text('Retry')),
              ),
            ]),
        };
      case 1:
        final q = _cityQuery.trim().toLowerCase();
        final list = cities.where((c) => c.toLowerCase().contains(q)).toList();
        return Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: TextField(
              key: const Key('filter-city'),
              autocorrect: false,
              style: ts(14.5),
              onChanged: (v) => setState(() => _cityQuery = v),
              decoration: field('Search city', prefix: const Icon(Icons.search_rounded, size: 18, color: C.muted)),
            ),
          ),
          Expanded(
            child: ListView(padding: padding, children: [
              if (q.isEmpty)
                _Option('Any city', selected: _draft.city == null, onTap: () => setState(() => _draft = _draft.copyWith(city: () => null))),
              for (final c in list)
                _Option(c, selected: _draft.city == c, onTap: () => setState(() => _draft = _draft.copyWith(city: () => c))),
              if (list.isEmpty) Text('No city matches.', style: ts(14, C.muted)),
            ]),
          ),
        ]);
      default:
        return ListView(padding: padding, children: [
          _Option('Any', selected: _draft.experience == null, onTap: () => setState(() => _draft = _draft.copyWith(experience: () => null))),
          for (final y in experienceYears)
            _Option(
              '$y ${y == '1' ? 'year' : 'years'}',
              selected: _draft.experience == y,
              onTap: () => setState(() => _draft = _draft.copyWith(experience: () => y)),
            ),
        ]);
    }
  }
}

class _Option extends StatelessWidget {
  const _Option(this.label, {required this.selected, required this.onTap, this.multi = false});

  final String label;
  final bool selected;
  final bool multi;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        checked: selected,
        inMutuallyExclusiveGroup: !multi,
        child: InkWell(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 11),
            child: Row(children: [
              Icon(
                multi
                    ? (selected ? Icons.check_box_rounded : Icons.check_box_outline_blank_rounded)
                    : (selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded),
                size: 22,
                color: selected ? C.brand : C.inputBorder,
              ),
              const SizedBox(width: 12),
              Expanded(child: Text(label, style: ts(14.5, selected ? C.heading : C.body, selected ? w500 : FontWeight.w400))),
            ]),
          ),
        ),
      );
}
