import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import 'kit.dart';

/// Space tab screens leave at the bottom so content clears the floating bar.
double tabBarSpace(BuildContext context) => 84 + MediaQuery.viewPaddingOf(context).bottom + 16;

/// Floating white pill tab bar over the four tabs.
class TabShell extends StatelessWidget {
  const TabShell({super.key, required this.shell});

  final StatefulNavigationShell shell;

  static const _tabs = [
    (Icons.home_rounded, Icons.home_outlined, 'Home'),
    (Icons.search_rounded, Icons.search_rounded, 'Search'),
    (Icons.favorite_rounded, Icons.favorite_border_rounded, 'Saved'),
    (Icons.account_circle_rounded, Icons.account_circle_outlined, 'Account'),
  ];

  @override
  Widget build(BuildContext context) {
    final inset = MediaQuery.viewPaddingOf(context).bottom;
    return Scaffold(
      // The keyboard covers the bar instead of pushing it up.
      resizeToAvoidBottomInset: false,
      body: Stack(children: [
        shell,
        Positioned(
          left: 16,
          right: 16,
          bottom: inset > 22 ? inset - 6 : 16,
          child: Container(
            height: 68,
            padding: const EdgeInsets.all(6),
            decoration: BoxDecoration(
              color: Colors.white,
              borderRadius: R.pill,
              border: Border.all(color: const Color(0xFFEEF0F3)),
              boxShadow: const [BoxShadow(color: Color(0x1F0F172A), blurRadius: 24, offset: Offset(0, 12))],
            ),
            child: Row(children: [
              for (final (i, (on, off, label)) in _tabs.indexed)
                Expanded(child: _tab(i, on, off, label)),
            ]),
          ),
        ),
      ]),
    );
  }

  Widget _tab(int i, IconData on, IconData off, String label) {
    final selected = shell.currentIndex == i;
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? const Color(0xFFEEF1F5) : Colors.transparent,
        borderRadius: R.pill,
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => shell.goBranch(i, initialLocation: selected),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            Icon(selected ? on : off, size: 23, color: selected ? C.brand : C.slate),
            Text(
              label,
              maxLines: 1,
              textScaler: TextScaler.noScaling,
              style: ts(11, selected ? C.brand : C.slate, selected ? w600 : w500, 15),
            ),
          ]),
        ),
      ),
    );
  }
}
