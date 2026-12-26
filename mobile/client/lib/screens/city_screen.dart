import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/catalog.dart';
import '../state/prefs.dart';
import '../ui/kit.dart';

/// City switcher, opened from Home, Search and Account. Optional: "All India"
/// shows everyone.
class CityScreen extends ConsumerStatefulWidget {
  const CityScreen({super.key});

  @override
  ConsumerState<CityScreen> createState() => _CityScreenState();
}

class _CityScreenState extends ConsumerState<CityScreen> {
  late String? _city = ref.read(prefsProvider).city;
  String _q = '';

  @override
  Widget build(BuildContext context) {
    final q = _q.trim().toLowerCase();
    final list = cities.where((c) => c.toLowerCase().contains(q)).toList();
    return Scaffold(
      body: SafeArea(
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(12, 4, 12, 0),
            child: RoundIcon(Icons.arrow_back_rounded, label: 'Back', disc: false, onTap: () => Navigator.of(context).pop()),
          ),
          Expanded(
            child: CustomScrollView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              slivers: [
                SliverPadding(
                  padding: const EdgeInsets.symmetric(horizontal: 24),
                  sliver: SliverList.list(children: [
                    Semantics(header: true, child: Text('Where is your shoot?', style: ts(26, C.heading, w700, 32))),
                    const SizedBox(height: 6),
                    Text('Optional. Leave it on All India to see everyone.', style: ts(14, C.body)),
                    const SizedBox(height: 20),
                    TextField(
                      autocorrect: false,
                      style: ts(15),
                      onChanged: (v) => setState(() => _q = v),
                      decoration: field('Search a city', prefix: const Icon(Icons.search_rounded, size: 20, color: C.subtle)),
                    ),
                    if (q.isEmpty) ...[
                      const SizedBox(height: 18),
                      const Caps('Popular'),
                      const SizedBox(height: 10),
                      Wrap(spacing: 8, runSpacing: 8, children: [
                        PillChip('All India', selected: _city == null, onTap: () => setState(() => _city = null)),
                        for (final c in popularCities)
                          PillChip(c, selected: _city == c, onTap: () => setState(() => _city = c)),
                      ]),
                      const SizedBox(height: 22),
                      const Caps('All cities'),
                    ],
                    if (list.isEmpty)
                      Padding(
                        padding: const EdgeInsets.only(top: 16),
                        child: Text('No city matches “${_q.trim()}”.', style: ts(14, C.subtle)),
                      ),
                  ]),
                ),
                SliverPadding(
                  padding: const EdgeInsets.fromLTRB(24, 0, 24, 24),
                  sliver: SliverList.builder(
                    itemCount: list.length,
                    itemBuilder: (_, i) => CheckLine(
                      list[i],
                      selected: _city == list[i],
                      onTap: () => setState(() => _city = list[i]),
                    ),
                  ),
                ),
              ],
            ),
          ),
          Container(
            padding: const EdgeInsets.fromLTRB(24, 14, 24, 10),
            decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.line))),
            child: Btn(
              _city == null ? 'Show photographers across India' : 'Show photographers in $_city',
              onPressed: () {
                ref.read(prefsProvider.notifier).setCity(_city);
                Navigator.of(context).pop();
              },
            ),
          ),
        ]),
      ),
    );
  }
}

/// One choice in a list, ticked when selected.
class CheckLine extends StatelessWidget {
  const CheckLine(this.label, {super.key, required this.selected, required this.onTap});

  final String label;
  final bool selected;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) => Semantics(
        inMutuallyExclusiveGroup: true,
        checked: selected,
        child: InkWell(
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 50),
            decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.hairline))),
            child: Row(children: [
              Expanded(child: Text(label, style: ts(15, selected ? C.brand : C.heading, selected ? w600 : FontWeight.w400))),
              if (selected) const Icon(Icons.check_rounded, size: 20, color: C.brand),
            ]),
          ),
        ),
      );
}
