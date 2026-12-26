import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/format.dart';

import '../data/catalog.dart';
import '../data/client_api.dart';
import '../data/photographer.dart';
import '../state/prefs.dart';
import '../ui/kit.dart';
import '../ui/photographer_card.dart';
import 'city_screen.dart';
import 'filters_sheet.dart';

enum _Status { loading, ready, error }

/// Full list for a category, a text search or everything, with filters + sort.
class ResultsScreen extends ConsumerStatefulWidget {
  const ResultsScreen({super.key, this.category, this.q});

  final String? category;
  final String? q;

  @override
  ConsumerState<ResultsScreen> createState() => _ResultsScreenState();
}

class _ResultsScreenState extends ConsumerState<ResultsScreen> {
  late ExploreFilters _filters = ExploreFilters(
    q: widget.q,
    specialities: [?widget.category],
    city: ref.read(prefsProvider).city,
  );
  final _items = <Photographer>[];
  int _total = 0;
  int _page = 1;
  bool _hasMore = false;
  bool _loadingMore = false;
  _Status _status = _Status.loading;
  int _request = 0;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    final id = ++_request;
    try {
      final page = await ref.read(clientApiProvider).explore(_filters);
      if (!mounted || id != _request) return;
      setState(() {
        _items
          ..clear()
          ..addAll(page.photographers);
        _total = page.total;
        _hasMore = page.hasMore;
        _page = 1;
        _loadingMore = false;
        _status = _Status.ready;
      });
    } catch (_) {
      if (!mounted || id != _request) return;
      // A failed refresh keeps the list on screen.
      if (_status == _Status.ready) {
        toast(context, "Couldn't refresh. Check your connection.");
      } else {
        setState(() => _status = _Status.error);
      }
    }
  }

  void _reload() {
    setState(() => _status = _Status.loading);
    _load();
  }

  void _apply(ExploreFilters filters) {
    _filters = filters;
    _reload();
  }

  Future<void> _more() async {
    if (!_hasMore || _loadingMore || _status != _Status.ready) return;
    final id = _request;
    setState(() => _loadingMore = true);
    try {
      final page = await ref.read(clientApiProvider).explore(_filters, page: _page + 1);
      if (!mounted || id != _request) return;
      final have = {for (final p in _items) p.id};
      _items.addAll(page.photographers.where((p) => !have.contains(p.id)));
      _hasMore = page.hasMore;
      _page++;
    } catch (_) {
      // Scrolling to the end again retries.
    } finally {
      if (mounted && id == _request) setState(() => _loadingMore = false);
    }
  }

  /// Under a category, name the matching speciality, not the first one.
  String? _specialityFor(Photographer p) {
    for (final s in p.specialities) {
      if (_filters.specialities.contains(slugify(s.name))) return s.name;
    }
    return p.speciality;
  }

  Future<void> _openFilters() async {
    final next = await showModalBottomSheet<ExploreFilters>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => FiltersSheet(initial: _filters),
    );
    if (next != null && mounted) _apply(next);
  }

  Future<void> _openSort() async {
    final next = await showAppSheet<Sort>(
      context,
      (context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Text('Sort by', style: ts(18, C.heading, w600)),
        const SizedBox(height: 6),
        for (final s in Sort.values)
          CheckLine(s.label, selected: s == _filters.sort, onTap: () => Navigator.of(context).pop(s)),
      ]),
    );
    if (next != null && next != _filters.sort && mounted) _apply(_filters.copyWith(sort: next));
  }

  @override
  Widget build(BuildContext context) {
    // Picking a city elsewhere (Home, Search) applies here too.
    ref.listen(prefsProvider.select((p) => p.city), (_, city) {
      if (city != _filters.city) _apply(_filters.copyWith(city: () => city));
    });

    final specs = _filters.specialities;
    final chip = categories.where((c) => specs.isEmpty ? c.$2 == null : specs.length == 1 && c.$2 == specs.first).firstOrNull;
    // The badge counts what the chip row doesn't already show.
    final badge = (chip == null ? specs.length : 0) + (_filters.city == null ? 0 : 1) + (_filters.experience == null ? 0 : 1);
    final label = chip?.$2 == null ? null : chip!.$1;
    final title = _filters.q != null
        ? '“${_filters.q}”'
        : '${chip == null ? 'Selected' : chip.$1} photographers';
    final where = _filters.city ?? 'All India';
    final noun = label != null
        ? '${label.toLowerCase()} photographer${_total == 1 ? '' : 's'}'
        : 'photographer${_total == 1 ? '' : 's'}';

    return Scaffold(
      body: SafeArea(
        bottom: false,
        child: Column(children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(8, 6, 16, 0),
            child: Row(children: [
              RoundIcon(Icons.arrow_back_rounded, label: 'Back', disc: false, onTap: () => context.canPop() ? context.pop() : context.go('/')),
              const SizedBox(width: 4),
              Expanded(
                child: Material(
                  shape: const StadiumBorder(side: BorderSide(color: C.line)),
                  color: Colors.white,
                  clipBehavior: Clip.antiAlias,
                  child: InkWell(
                    onTap: () => context.go('/search?focus=${DateTime.now().millisecondsSinceEpoch}'),
                    child: Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 7),
                      child: Row(children: [
                        const Icon(Icons.search_rounded, size: 18, color: C.heading),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                            Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(14, C.heading, w600, 18)),
                            Text('$where · ${_filters.sort.label}', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(12, C.subtle, FontWeight.w400, 16)),
                          ]),
                        ),
                      ]),
                    ),
                  ),
                ),
              ),
            ]),
          ),
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
            child: Row(spacing: 8, children: [
              OutlinedButton.icon(
                onPressed: _openFilters,
                style: OutlinedButton.styleFrom(
                  minimumSize: const Size(0, 40),
                  tapTargetSize: MaterialTapTargetSize.shrinkWrap,
                  padding: const EdgeInsets.symmetric(horizontal: 12),
                  shape: const StadiumBorder(),
                  side: BorderSide(color: badge > 0 ? C.heading : C.line),
                  textStyle: ts(14, C.heading, w500).copyWith(fontFamily: 'Poppins'),
                ),
                icon: const Icon(Icons.tune_rounded, size: 18),
                label: Row(mainAxisSize: MainAxisSize.min, spacing: 6, children: [
                  const Text('Filters'),
                  if (badge > 0) Badge(label: Text('$badge'), backgroundColor: C.brand),
                ]),
              ),
              for (final c in categories)
                PillChip(c.$1, selected: c == chip, onTap: () => _apply(_filters.copyWith(specialities: [?c.$2]))),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 4, 8, 0),
            child: Row(children: [
              Expanded(
                child: _status != _Status.ready
                    ? const SizedBox.shrink()
                    : Text.rich(
                        TextSpan(children: [
                          TextSpan(text: Fmt.count(_total), style: ts(13, C.heading, w600)),
                          TextSpan(text: ' $noun${_filters.city == null ? '' : ' in ${_filters.city}'}'),
                        ]),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: ts(13, C.body),
                      ),
              ),
              TextButton(
                onPressed: _openSort,
                style: TextButton.styleFrom(foregroundColor: C.body),
                child: Row(mainAxisSize: MainAxisSize.min, children: [
                  Text(_filters.sort.label, style: ts(13, C.body), semanticsLabel: 'Sort: ${_filters.sort.label}'),
                  const Icon(Icons.expand_more_rounded, size: 16),
                ]),
              ),
            ]),
          ),
          Expanded(child: _list()),
        ]),
      ),
    );
  }

  Widget _list() {
    final padding = EdgeInsets.fromLTRB(16, 4, 16, MediaQuery.viewPaddingOf(context).bottom + 24);
    switch (_status) {
      case _Status.loading:
        return ListView(padding: padding, children: const [SkeletonCard(), SizedBox(height: 14), SkeletonCard()]);
      case _Status.error:
        return ListView(padding: padding, children: [
          Notice(
            icon: Icons.wifi_off_rounded,
            title: "Couldn't load",
            body: 'Check your connection and try again.',
            action: 'Retry',
            onAction: _reload,
          ),
        ]);
      case _Status.ready:
        return RefreshIndicator(
          onRefresh: _load,
          child: NotificationListener<ScrollNotification>(
            onNotification: (n) {
              if (n.metrics.axis == Axis.vertical && n.metrics.extentAfter < 600) _more();
              return false;
            },
            child: ListView.separated(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: padding,
              itemCount: _items.isEmpty ? 1 : _items.length + (_loadingMore ? 1 : 0),
              separatorBuilder: (_, _) => const SizedBox(height: 14),
              itemBuilder: (context, i) {
                if (_items.isEmpty) {
                  return Notice(
                    icon: Icons.search_rounded,
                    title: 'No matches',
                    body: _filters.city == null ? 'Try removing a filter or two.' : 'Try All India, or remove a filter.',
                    action: 'Clear',
                    onAction: () => _apply(const ExploreFilters()),
                  );
                }
                if (i == _items.length) return const SkeletonCard();
                final p = _items[i];
                return PhotographerCard(p, speciality: _specialityFor(p), onTap: () => context.push('/p/${p.slug}'));
              },
            ),
          ),
        );
    }
  }
}
