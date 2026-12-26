import 'package:flutter/material.dart';

import 'tokens.dart';
import 'widgets.dart';

class TabItem {
  const TabItem({required this.icon, required this.selectedIcon, required this.label, this.badge = 0});

  final IconData icon;
  final IconData selectedIcon;
  final String label;
  final int badge;
}

/// Floating pill tab bar shared by both apps.
class FloatingTabBar extends StatelessWidget {
  const FloatingTabBar({super.key, required this.items, required this.index, required this.onTap});

  final List<TabItem> items;
  final int index;
  final ValueChanged<int> onTap;

  static const height = 68.0;

  /// Gap under the bar: tucked slightly into the home-indicator area.
  static double bottomGap(BuildContext context) {
    final inset = MediaQuery.viewPaddingOf(context).bottom;
    return inset > 22 ? inset - 6 : 16;
  }

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final dark = scheme.brightness == Brightness.dark;
    return Container(
      height: height,
      margin: EdgeInsets.fromLTRB(16, 0, 16, bottomGap(context)),
      padding: const EdgeInsets.all(6),
      decoration: BoxDecoration(
        color: scheme.surface,
        borderRadius: BorderRadius.circular(Radii.pill),
        border: Border.all(color: dark ? scheme.outline : const Color(0xFFEEF0F3)),
        boxShadow: const [BoxShadow(color: Color(0x1F0F172A), blurRadius: 24, offset: Offset(0, 12))],
      ),
      child: Row(children: [
        for (final (i, item) in items.indexed) Expanded(child: _tab(scheme, i, item)),
      ]),
    );
  }

  Widget _tab(ColorScheme scheme, int i, TabItem item) {
    final selected = i == index;
    final color = selected ? scheme.primary : (scheme.brightness == Brightness.dark ? scheme.onSurfaceVariant : AppColors.inkSoft);
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? scheme.onSurface.withValues(alpha: 0.07) : Colors.transparent,
        borderRadius: BorderRadius.circular(Radii.pill),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: () => onTap(i),
          child: Column(mainAxisAlignment: MainAxisAlignment.center, children: [
            CountBadge(count: item.badge, child: Icon(selected ? item.selectedIcon : item.icon, size: 23, color: color)),
            Text(
              item.label,
              maxLines: 1,
              softWrap: false,
              overflow: TextOverflow.fade,
              textScaler: TextScaler.noScaling,
              style: TextStyle(
                fontSize: 11,
                height: 15 / 11,
                letterSpacing: 0,
                color: color,
                fontWeight: selected ? FontWeight.w600 : FontWeight.w500,
              ),
            ),
          ]),
        ),
      ),
    );
  }
}
