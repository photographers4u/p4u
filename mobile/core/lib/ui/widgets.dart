import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import 'format.dart';
import 'sheets.dart';
import 'tokens.dart';

/// White rounded card with a hairline border (the web's StudioCard).
class SectionCard extends StatelessWidget {
  const SectionCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.all(Space.lg),
    this.onTap,
    this.color,
    this.borderColor,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;
  final Color? color;
  final Color? borderColor;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    return Material(
      color: color ?? scheme.surface,
      shape: RoundedRectangleBorder(
        borderRadius: Radii.card,
        side: BorderSide(
          color: borderColor ?? scheme.outline,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: InkWell(
        onTap: onTap,
        child: Padding(padding: padding, child: child),
      ),
    );
  }
}

/// Small label/value tile for dashboards and stat rows.
class StatTile extends StatelessWidget {
  const StatTile({
    super.key,
    required this.label,
    required this.value,
    this.caption,
    this.icon,
    this.tone = Tone.neutral,
    this.onTap,
    this.selected = false,
  });

  final String label;
  final String value;
  final String? caption;
  final IconData? icon;
  final Tone tone;
  final VoidCallback? onTap;
  final bool selected;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SectionCard(
      onTap: onTap,
      padding: EdgeInsets.all(icon == null ? Space.md : Space.lg - 2),
      borderColor: selected ? tone.fg : null,
      color: selected ? tone.softOf(context) : null,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Container(
              width: 38,
              height: 38,
              decoration: BoxDecoration(color: tone.softOf(context), borderRadius: BorderRadius.circular(12)),
              child: Icon(icon, size: 20, color: tone.inkOf(context)),
            ),
            const SizedBox(height: Space.md),
          ],
          FittedBox(
            fit: BoxFit.scaleDown,
            alignment: Alignment.centerLeft,
            child: Text(
              value,
              style: theme.textTheme.titleLarge?.copyWith(
                fontSize: icon == null ? 20 : 24,
                // Only trouble gets a coloured number.
                color: tone == Tone.danger && value != '0' ? tone.fg : null,
              ),
            ),
          ),
          Text(
            label,
            maxLines: 2,
            overflow: TextOverflow.ellipsis,
            style: theme.textTheme.bodySmall?.copyWith(
              color: theme.colorScheme.onSurface,
              fontWeight: FontWeight.w500,
              letterSpacing: 0,
            ),
          ),
          if (caption != null)
            Text(
              caption!,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: theme.textTheme.bodySmall?.copyWith(fontSize: 12),
            ),
        ],
      ),
    );
  }
}

/// Lays children out in a fixed-column grid with no scrolling of its own.
class TileGrid extends StatelessWidget {
  const TileGrid({
    super.key,
    required this.children,
    this.columns = 2,
    this.gap = Space.md,
  });

  final List<Widget> children;
  final int columns;
  final double gap;

  @override
  Widget build(BuildContext context) {
    final rows = <Widget>[];
    for (var i = 0; i < children.length; i += columns) {
      final cells = <Widget>[];
      for (var j = 0; j < columns; j++) {
        if (j > 0) cells.add(SizedBox(width: gap));
        final index = i + j;
        cells.add(
          Expanded(
            child: index < children.length
                ? children[index]
                : const SizedBox.shrink(),
          ),
        );
      }
      if (rows.isNotEmpty) rows.add(SizedBox(height: gap));
      rows.add(IntrinsicHeight(
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: cells,
        ),
      ));
    }
    return Column(mainAxisSize: MainAxisSize.min, children: rows);
  }
}

class StatusPill extends StatelessWidget {
  const StatusPill(this.label, {super.key, this.tone = Tone.neutral, this.icon});

  final String label;
  final Tone tone;
  final IconData? icon;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 4),
        decoration: BoxDecoration(
          color: tone.softOf(context),
          borderRadius: BorderRadius.circular(Radii.pill),
        ),
        child: Row(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (icon != null) ...[
              Icon(icon, size: 12, color: tone.inkOf(context)),
              const SizedBox(width: 4),
            ],
            Text(
              label,
              style: TextStyle(
                fontSize: 11.5,
                fontWeight: FontWeight.w600,
                color: tone.inkOf(context),
                height: 1.3,
              ),
            ),
          ],
        ),
      );
}

class ChipOption<T> {
  const ChipOption(this.value, this.label, {this.count});

  final T value;
  final String label;
  final int? count;
}

/// Pill choice: dark when selected, hairline when not.
class PillChoice extends StatelessWidget {
  const PillChoice(this.label, {super.key, required this.onTap, this.selected = false, this.count, this.icon, this.trailing});

  final String label;
  final VoidCallback onTap;
  final bool selected;
  final int? count;
  final IconData? icon;
  final IconData? trailing;

  @override
  Widget build(BuildContext context) {
    final scheme = Theme.of(context).colorScheme;
    final fg = selected ? scheme.surface : scheme.onSurface;
    return Semantics(
      button: true,
      selected: selected,
      child: Material(
        color: selected ? scheme.onSurface : scheme.surface,
        shape: StadiumBorder(side: BorderSide(color: selected ? scheme.onSurface : scheme.outline)),
        clipBehavior: Clip.antiAlias,
        child: InkWell(
          onTap: onTap,
          child: Container(
            constraints: const BoxConstraints(minHeight: 38),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
            child: Row(mainAxisSize: MainAxisSize.min, spacing: 6, children: [
              if (icon != null) Icon(icon, size: 17, color: fg),
              Flexible(
                child: Text(
                  label,
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 14, height: 1.3, letterSpacing: 0, fontWeight: FontWeight.w500, color: fg),
                ),
              ),
              if (count != null)
                Text(
                  '$count',
                  style: TextStyle(fontSize: 12.5, height: 1.3, letterSpacing: 0, fontWeight: FontWeight.w600, color: fg.withValues(alpha: 0.6)),
                ),
              if (trailing != null) Icon(trailing, size: 18, color: fg),
            ]),
          ),
        ),
      ),
    );
  }
}

/// Keeps the [ChipsBar] inside on one line: it shrinks a little, or becomes a
/// picker button when that isn't enough.
class OneLine extends InheritedWidget {
  const OneLine({super.key, required super.child});

  @override
  bool updateShouldNotify(OneLine oldWidget) => false;
}

/// Filter pills: wrap onto lines, never scroll sideways.
class ChipsBar<T> extends StatelessWidget {
  const ChipsBar({
    super.key,
    required this.options,
    required this.selected,
    required this.onSelected,
  });

  final List<ChipOption<T>> options;
  final T selected;
  final ValueChanged<T> onSelected;

  String _label(ChipOption<T> o) => o.count == null ? o.label : '${o.label}  ${o.count}';

  void _select(T value) {
    HapticFeedback.selectionClick();
    onSelected(value);
  }

  /// Up to 8 options wrap onto lines; more collapse into one picker button.
  /// Under [OneLine] they stay on one line.
  /// Nothing scrolls sideways.
  @override
  Widget build(BuildContext context) {
    const padding = EdgeInsets.symmetric(horizontal: Space.page);
    final oneLine = context.dependOnInheritedWidgetOfExactType<OneLine>() != null;
    if (options.length > 8 || (oneLine && _scaleToFit(context) < 0.85)) {
      final current = options.where((o) => o.value == selected).firstOrNull ?? options.first;
      return Padding(
        padding: padding,
        child: Align(
          alignment: Alignment.centerLeft,
          child: PillChoice(
            _label(current),
            icon: Icons.tune_rounded,
            trailing: Icons.expand_more_rounded,
            onTap: () => showActionsSheet(context, actions: [
              for (final o in options)
                SheetAction(
                  o.value == selected ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
                  _label(o),
                  () => _select(o.value),
                ),
            ]),
          ),
        ),
      );
    }
    final pills = [
      for (final option in options)
        PillChoice(
          option.label,
          count: option.count,
          selected: option.value == selected,
          onTap: () => _select(option.value),
        ),
    ];
    return Padding(
      padding: padding,
      child: oneLine
          ? FittedBox(
              fit: BoxFit.scaleDown,
              alignment: Alignment.centerLeft,
              child: Row(mainAxisSize: MainAxisSize.min, spacing: Space.sm, children: pills),
            )
          : Wrap(spacing: Space.sm, runSpacing: Space.sm, children: pills),
    );
  }

  /// How far one line of pills must shrink to fit the screen (1 = not at all).
  double _scaleToFit(BuildContext context) {
    final scaler = MediaQuery.textScalerOf(context);
    final family = DefaultTextStyle.of(context).style.fontFamily;
    var width = (options.length - 1) * Space.sm;
    for (final option in options) {
      final painter = TextPainter(
        text: TextSpan(
          text: option.count == null ? option.label : '${option.label} ${option.count}',
          style: TextStyle(fontFamily: family, fontSize: 14, fontWeight: FontWeight.w500),
        ),
        textDirection: TextDirection.ltr,
        textScaler: scaler,
      )..layout();
      width += painter.width + 28;
      painter.dispose();
    }
    return (MediaQuery.sizeOf(context).width - 2 * Space.page) / width;
  }
}

/// Search box that reports after the user pauses typing.
class SearchField extends StatefulWidget {
  const SearchField({
    super.key,
    required this.onChanged,
    this.hint = 'Search',
    this.initial = '',
  });

  final ValueChanged<String> onChanged;
  final String hint;
  final String initial;

  @override
  State<SearchField> createState() => _SearchFieldState();
}

class _SearchFieldState extends State<SearchField> {
  late final _controller = TextEditingController(text: widget.initial);
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    _controller.dispose();
    super.dispose();
  }

  void _changed(String value) {
    _debounce?.cancel();
    _debounce = Timer(
      const Duration(milliseconds: 350),
      () => widget.onChanged(value.trim()),
    );
    setState(() {});
  }

  @override
  Widget build(BuildContext context) => TextField(
        controller: _controller,
        onChanged: _changed,
        textInputAction: TextInputAction.search,
        decoration: InputDecoration(
          hintText: widget.hint,
          prefixIcon: const Icon(Icons.search_rounded),
          isDense: true,
          contentPadding: const EdgeInsets.symmetric(vertical: 14),
          enabledBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(Radii.pill),
            borderSide: BorderSide(color: Theme.of(context).colorScheme.outline, width: 1.5),
          ),
          focusedBorder: OutlineInputBorder(
            borderRadius: BorderRadius.circular(Radii.pill),
            borderSide: BorderSide(color: Theme.of(context).colorScheme.primary, width: 1.5),
          ),
          suffixIcon: _controller.text.isEmpty
              ? null
              : IconButton(
                  icon: const Icon(Icons.close_rounded),
                  onPressed: () {
                    _controller.clear();
                    _changed('');
                  },
                ),
        ),
      );
}

class EmptyState extends StatelessWidget {
  const EmptyState({
    super.key,
    required this.icon,
    required this.title,
    this.message,
    this.action,
  });

  final IconData icon;
  final String title;
  final String? message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: Space.xxl, vertical: 40),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: [
          Container(
            padding: const EdgeInsets.all(22),
            decoration: BoxDecoration(
              color: theme.colorScheme.primary.withValues(alpha: 0.09),
              shape: BoxShape.circle,
            ),
            child: Icon(icon, size: 34, color: theme.colorScheme.primary),
          ),
          const SizedBox(height: Space.lg),
          Text(
            title,
            textAlign: TextAlign.center,
            style: theme.textTheme.titleLarge,
          ),
          if (message != null) ...[
            const SizedBox(height: 6),
            Text(
              message!,
              textAlign: TextAlign.center,
              style: theme.textTheme.bodyLarge?.copyWith(color: theme.colorScheme.onSurfaceVariant, height: 1.45),
            ),
          ],
          if (action != null) ...[const SizedBox(height: Space.lg), action!],
        ],
      ),
    );
  }
}

class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.message, this.onRetry});

  final String message;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) => EmptyState(
        icon: Icons.cloud_off_rounded,
        title: "Couldn't load this",
        message: message,
        action: onRetry == null
            ? null
            : FilledButton.tonal(onPressed: onRetry, child: const Text('Try again')),
      );
}

class SectionHeader extends StatelessWidget {
  const SectionHeader(this.title, {super.key, this.action, this.trailing});

  final String title;
  final Widget? action;
  final String? trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.md),
      child: Row(
        children: [
          Expanded(
            child: Semantics(header: true, child: Text(title, style: theme.textTheme.titleMedium)),
          ),
          if (trailing != null)
            Text(trailing!, style: theme.textTheme.bodySmall),
          ?action,
        ],
      ),
    );
  }
}

class Avatar extends StatelessWidget {
  const Avatar({super.key, required this.name, this.imageUrl, this.size = 40});

  final String name;
  final String? imageUrl;
  final double size;

  static const _palette = [
    Color(0xFF1447E6),
    Color(0xFF059669),
    Color(0xFF7C3AED),
    Color(0xFFDB2777),
    Color(0xFFD97706),
    Color(0xFF0891B2),
  ];

  @override
  Widget build(BuildContext context) {
    final base = _palette[name.hashCode.abs() % _palette.length];
    final dark = Theme.of(context).brightness == Brightness.dark;
    final color = dark ? Color.lerp(base, Colors.white, 0.4)! : base;
    final initials = Center(
      child: Text(
        Fmt.initials(name),
        textScaler: TextScaler.noScaling,
        style: TextStyle(color: color, fontWeight: FontWeight.w600, fontSize: size * 0.36, letterSpacing: 0),
      ),
    );
    return Container(
      width: size,
      height: size,
      clipBehavior: Clip.antiAlias,
      decoration: BoxDecoration(
        color: color.withValues(alpha: 0.12),
        borderRadius: BorderRadius.circular(size * 0.32),
      ),
      child: imageUrl == null
          ? initials
          : Image.network(
              imageUrl!,
              fit: BoxFit.cover,
              frameBuilder: (_, image, frame, _) => frame == null ? initials : image,
              errorBuilder: (_, _, _) => initials,
            ),
    );
  }
}

/// Icon + label + value line inside cards.
class InfoRow extends StatelessWidget {
  const InfoRow({
    super.key,
    required this.icon,
    required this.text,
    this.trailing,
  });

  final IconData icon;
  final String text;
  final Widget? trailing;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 3),
      child: Row(
        children: [
          Icon(icon, size: 16, color: theme.colorScheme.onSurfaceVariant),
          const SizedBox(width: Space.sm),
          Expanded(
            child: Text(
              text,
              style: theme.textTheme.bodyMedium?.copyWith(
                color: theme.colorScheme.onSurfaceVariant,
              ),
              maxLines: 2,
              overflow: TextOverflow.ellipsis,
            ),
          ),
          ?trailing,
        ],
      ),
    );
  }
}

/// Count bubble for nav items.
class CountBadge extends StatelessWidget {
  const CountBadge({super.key, required this.count, required this.child});

  final int count;
  final Widget child;

  @override
  Widget build(BuildContext context) => count <= 0
      ? child
      : Badge(label: Text(count > 99 ? '99+' : '$count'), child: child);
}

/// Thin progress bar (pipeline, setup, uploads).
class ProgressLine extends StatelessWidget {
  const ProgressLine({super.key, required this.value, this.color});

  final double value;
  final Color? color;

  @override
  Widget build(BuildContext context) => ClipRRect(
        borderRadius: BorderRadius.circular(Radii.pill),
        child: LinearProgressIndicator(
          value: value.clamp(0, 1),
          minHeight: 6,
          color: color ?? AppColors.success,
          backgroundColor: Theme.of(context).colorScheme.outline.withValues(alpha: 0.5),
        ),
      );
}
