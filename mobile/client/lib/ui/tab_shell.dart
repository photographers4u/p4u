import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/tab_bar.dart';

/// Space tab screens leave at the bottom so content clears the floating bar.
double tabBarSpace(BuildContext context) => 84 + MediaQuery.viewPaddingOf(context).bottom + 16;

/// The four tabs under a floating bar.
class TabShell extends StatelessWidget {
  const TabShell({super.key, required this.shell});

  final StatefulNavigationShell shell;

  static const _tabs = [
    TabItem(selectedIcon: Icons.home_rounded, icon: Icons.home_outlined, label: 'Home'),
    TabItem(selectedIcon: Icons.search_rounded, icon: Icons.search_rounded, label: 'Search'),
    TabItem(selectedIcon: Icons.favorite_rounded, icon: Icons.favorite_border_rounded, label: 'Saved'),
    TabItem(selectedIcon: Icons.account_circle_rounded, icon: Icons.account_circle_outlined, label: 'Account'),
  ];

  @override
  Widget build(BuildContext context) => Scaffold(
        // The keyboard covers the bar instead of pushing it up.
        resizeToAvoidBottomInset: false,
        body: Stack(children: [
          shell,
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: FloatingTabBar(
              items: _tabs,
              index: shell.currentIndex,
              onTap: (i) => shell.goBranch(i, initialLocation: i == shell.currentIndex),
            ),
          ),
        ]),
      );
}
