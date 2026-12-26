import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../data/catalog.dart';
import '../data/client_api.dart';
import '../state/prefs.dart';
import '../ui/kit.dart';
import '../ui/tab_shell.dart';

/// Search tab: type a name or studio for live matches; submit (or "See all")
/// for the full list. Empty, it offers recent searches and categories.
class SearchScreen extends ConsumerStatefulWidget {
  const SearchScreen({super.key, this.focusToken});

  /// Changes each time another screen opens this tab ready to type.
  final String? focusToken;

  @override
  ConsumerState<SearchScreen> createState() => _SearchScreenState();
}

class _SearchScreenState extends ConsumerState<SearchScreen> {
  final _controller = TextEditingController();
  final _focus = FocusNode();
  Timer? _debounce;
  int _request = 0;
  List<Suggestion> _items = const [];
  bool _loading = false;
  bool _failed = false;

  String get _term => _controller.text.trim();

  @override
  void initState() {
    super.initState();
    if (widget.focusToken != null) _focusSoon();
  }

  @override
  void didUpdateWidget(SearchScreen old) {
    super.didUpdateWidget(old);
    if (widget.focusToken != null && widget.focusToken != old.focusToken) _focusSoon();
  }

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    _focus.dispose();
    super.dispose();
  }

  void _focusSoon() => WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) _focus.requestFocus();
      });

  void _changed() {
    _debounce?.cancel();
    final id = ++_request;
    final term = _term;
    if (term.length < 2) {
      setState(() {
        _items = const [];
        _loading = false;
      });
      return;
    }
    setState(() => _loading = true);
    _debounce = Timer(const Duration(milliseconds: 250), () async {
      var items = const <Suggestion>[];
      var failed = false;
      try {
        items = await ref.read(clientApiProvider).suggest(term, city: ref.read(prefsProvider).city);
      } catch (_) {
        failed = true;
      }
      if (!mounted || id != _request) return;
      setState(() {
        _items = items;
        _failed = failed;
        _loading = false;
      });
    });
  }

  void _clear() {
    _controller.clear();
    _changed();
  }

  void _run(String query) {
    final q = query.trim();
    if (q.isEmpty) return;
    ref.read(prefsProvider.notifier).addRecent(q);
    _focus.unfocus();
    context.push(Uri(path: '/results', queryParameters: {'q': q}).toString());
  }

  @override
  Widget build(BuildContext context) {
    final prefs = ref.watch(prefsProvider);
    ref.listen(prefsProvider.select((p) => p.city), (_, _) => _changed());
    final term = _term;
    return Scaffold(
      resizeToAvoidBottomInset: false,
      body: SafeArea(
        bottom: false,
        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 10, 20, 0),
            child: Row(children: [
              Expanded(
                child: TextField(
                  key: const Key('search'),
                  controller: _controller,
                  focusNode: _focus,
                  textInputAction: TextInputAction.search,
                  autocorrect: false,
                  style: ts(16),
                  onChanged: (_) => _changed(),
                  onSubmitted: _run,
                  decoration: InputDecoration(
                    hintText: 'Name, studio or style',
                    hintStyle: ts(16, C.muted),
                    contentPadding: const EdgeInsets.symmetric(vertical: 12),
                    prefixIcon: const Icon(Icons.search_rounded, color: C.heading),
                    suffixIcon: _controller.text.isEmpty
                        ? null
                        : IconButton(tooltip: 'Clear', onPressed: _clear, icon: const Icon(Icons.cancel_rounded, color: C.muted)),
                    enabledBorder: OutlineInputBorder(
                      borderRadius: R.pill,
                      borderSide: BorderSide(color: term.isEmpty ? C.line : C.brand, width: 1.5),
                    ),
                    focusedBorder: const OutlineInputBorder(
                      borderRadius: R.pill,
                      borderSide: BorderSide(color: C.brand, width: 1.5),
                    ),
                  ),
                ),
              ),
              if (term.isNotEmpty)
                TextButton(
                  onPressed: () {
                    _clear();
                    _focus.unfocus();
                  },
                  style: TextButton.styleFrom(foregroundColor: C.slate),
                  child: const Text('Cancel'),
                ),
            ]),
          ),
          TextButton(
            onPressed: () => context.push('/city'),
            style: TextButton.styleFrom(padding: const EdgeInsets.symmetric(horizontal: 20)),
            child: Row(mainAxisSize: MainAxisSize.min, spacing: 6, children: [
              const Icon(Icons.location_on_outlined, size: 14, color: C.subtle),
              Flexible(
                child: Text.rich(
                  TextSpan(text: 'Searching in ${prefs.place} · ', children: [
                    TextSpan(text: 'Change', style: ts(13, C.brand, w600)),
                  ]),
                  style: ts(13, C.subtle),
                ),
              ),
            ]),
          ),
          Expanded(
            child: ListView(
              keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
              padding: EdgeInsets.fromLTRB(20, 8, 20, tabBarSpace(context) + MediaQuery.viewInsetsOf(context).bottom),
              children: term.length >= 2 ? _suggestions(term) : _browse(prefs.recents),
            ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _suggestions(String term) => [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          const Caps('Photographers'),
          SizedBox.square(dimension: 16, child: _loading ? const CircularProgressIndicator(strokeWidth: 2) : null),
        ]),
        for (final s in _items)
          _Line(
            onTap: () {
              ref.read(prefsProvider.notifier).addRecent(term);
              context.push('/p/${s.slug}');
            },
            leading: NetImage(s.avatar, width: 44, height: 44, radius: R.xl, background: C.line),
            title: _highlight(titleCase(s.name), term),
            subtitle: s.city,
          ),
        if (!_loading && _items.isEmpty)
          Padding(
            padding: const EdgeInsets.symmetric(vertical: 14),
            child: Text(
              _failed
                  ? "Couldn't load matches. Check your connection."
                  : 'No names match “$term”. Try the full search below.',
              style: ts(14, C.subtle),
            ),
          ),
        InkWell(
          onTap: () => _run(term),
          child: Padding(
            padding: const EdgeInsets.symmetric(vertical: 8),
            child: Row(children: [
              Container(
                width: 44,
                height: 44,
                decoration: const BoxDecoration(color: C.brandSoft, borderRadius: R.xl),
                child: const Icon(Icons.search_rounded, size: 20, color: C.brand),
              ),
              const SizedBox(width: 12),
              Expanded(
                child: Text('See all results for “$term”', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(15, C.brand, w600)),
              ),
            ]),
          ),
        ),
      ];

  /// Bolds the part of the name that matches.
  static TextSpan _highlight(String name, String q) {
    final i = name.toLowerCase().indexOf(q.toLowerCase());
    if (i < 0) return TextSpan(text: name);
    return TextSpan(children: [
      TextSpan(text: name.substring(0, i)),
      TextSpan(text: name.substring(i, i + q.length), style: const TextStyle(fontWeight: w700)),
      TextSpan(text: name.substring(i + q.length)),
    ]);
  }

  List<Widget> _browse(List<String> recents) => [
        if (recents.isNotEmpty) ...[
          Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
            const Caps('Recent'),
            TextButton(
              onPressed: ref.read(prefsProvider.notifier).clearRecents,
              style: TextButton.styleFrom(foregroundColor: C.body),
              child: const Text('Clear'),
            ),
          ]),
          Wrap(spacing: 8, runSpacing: 8, children: [
            for (final r in recents)
              Material(
                color: C.hairline,
                borderRadius: R.pill,
                clipBehavior: Clip.antiAlias,
                child: InkWell(
                  onTap: () => _run(r),
                  child: Padding(
                    padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
                    child: Row(mainAxisSize: MainAxisSize.min, spacing: 6, children: [
                      const Icon(Icons.history_rounded, size: 14, color: C.slate),
                      Flexible(child: Text(r, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(14, C.slate))),
                    ]),
                  ),
                ),
              ),
          ]),
          const SizedBox(height: 22),
        ],
        const Caps('Browse by category'),
        for (final (label, slug) in categories)
          if (slug != null)
            _Line(onTap: () => context.push('/results?category=$slug'), title: TextSpan(text: label)),
      ];
}

class _Line extends StatelessWidget {
  const _Line({required this.onTap, required this.title, this.leading, this.subtitle});

  final VoidCallback onTap;
  final TextSpan title;
  final Widget? leading;
  final String? subtitle;

  @override
  Widget build(BuildContext context) => InkWell(
        onTap: onTap,
        child: Container(
          constraints: BoxConstraints(minHeight: leading == null ? 52 : 64),
          decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.hairline))),
          child: Row(children: [
            if (leading != null) ...[leading!, const SizedBox(width: 12)],
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text.rich(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(15, C.heading, leading == null ? FontWeight.w400 : w500)),
                  if (subtitle != null) Text(subtitle!, style: ts(13, C.subtle)),
                ],
              ),
            ),
            const Icon(Icons.chevron_right_rounded, size: 20, color: C.muted),
          ]),
        ),
      );
}
