import 'package:flutter/material.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'delivery_common.dart';

const _blockIcons = <String, IconData>{
  'heading': Icons.title_rounded,
  'link': Icons.link_rounded,
  'text': Icons.notes_rounded,
  'divider': Icons.horizontal_rule_rounded,
};

/// Slivers for the Blocks tab (the web's DeliveryBlocksEditor). Mutates
/// `blocks` in place and calls [onChanged] after each change.
List<Widget> deliveryBlockSlivers({
  required BuildContext context,
  required List<Json> blocks,
  required VoidCallback onChanged,
}) {
  final atLimit = blocks.length >= DeliveryText.maxBlocks;

  void insertAt(int index, String type) {
    blocks.insert(index, createBlock(type));
    onChanged();
  }

  return [
    if (blocks.isEmpty)
      const PageSliver(
        top: Space.sm,
        child: SectionCard(
          child: Text(
            'No blocks yet. Add a link to your first film or gallery.',
            textAlign: TextAlign.center,
          ),
        ),
      )
    else
      PageList(
        top: Space.sm,
        itemCount: blocks.length,
        itemBuilder: (context, i) => DeliveryBlockCard(
          key: ValueKey(blocks[i].str('id')),
          block: blocks[i],
          isFirst: i == 0,
          isLast: i == blocks.length - 1,
          onChanged: onChanged,
          onMove: (by) {
            final target = i + by;
            if (target < 0 || target >= blocks.length) return;
            final moving = blocks[i];
            blocks[i] = blocks[target];
            blocks[target] = moving;
            onChanged();
          },
          onDelete: () {
            blocks.removeAt(i);
            onChanged();
          },
          onAddBelow: atLimit ? null : (type) => insertAt(i + 1, type),
        ),
      ),
    PageSliver(
      top: Space.lg,
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        TileGrid(
          columns: 2,
          gap: Space.sm,
          children: [
            for (final type in DeliveryText.blockLabels.keys)
              OutlinedButton.icon(
                onPressed: atLimit ? null : () => insertAt(blocks.length, type),
                icon: Icon(_blockIcons[type], size: 18),
                label: Text(DeliveryText.blockLabels[type]!),
              ),
          ],
        ),
        if (atLimit) ...[
          const SizedBox(height: Space.sm),
          Text(
            "That's the maximum of ${DeliveryText.maxBlocks} blocks for one page.",
            style: Theme.of(context).textTheme.bodySmall,
          ),
        ],
      ]),
    ),
  ];
}

class DeliveryBlockCard extends StatefulWidget {
  const DeliveryBlockCard({
    super.key,
    required this.block,
    required this.isFirst,
    required this.isLast,
    required this.onChanged,
    required this.onMove,
    required this.onDelete,
    this.onAddBelow,
  });

  final Json block;
  final bool isFirst;
  final bool isLast;
  final VoidCallback onChanged;
  final ValueChanged<int> onMove;
  final VoidCallback onDelete;
  final ValueChanged<String>? onAddBelow;

  @override
  State<DeliveryBlockCard> createState() => _DeliveryBlockCardState();
}

class _DeliveryBlockCardState extends State<DeliveryBlockCard> {
  Json get b => widget.block;
  late final _text = TextEditingController(text: b.str('text'));
  late final _label = TextEditingController(text: b.str('label'));
  late final _url = TextEditingController(text: b.str('url'));
  late final _description = TextEditingController(text: b.str('description'));

  @override
  void dispose() {
    for (final c in [_text, _label, _url, _description]) {
      c.dispose();
    }
    super.dispose();
  }

  void _set(String key, Object? value) {
    b[key] = value;
    widget.onChanged();
  }

  Future<void> _pickEmoji() async {
    await showAppSheet<void>(context, builder: (sheetContext) {
      return Padding(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Text('Pick an icon', style: Theme.of(sheetContext).textTheme.titleLarge),
          const SizedBox(height: Space.md),
          Wrap(spacing: Space.xs, runSpacing: Space.xs, children: [
            for (final emoji in DeliveryText.emojis)
              InkWell(
                borderRadius: BorderRadius.circular(Radii.sm),
                onTap: () {
                  Navigator.of(sheetContext).pop();
                  _set('emoji', emoji);
                },
                child: Padding(padding: const EdgeInsets.all(8), child: Text(emoji, style: const TextStyle(fontSize: 26))),
              ),
          ]),
          if (b.strOrNull('emoji') != null) ...[
            const SizedBox(height: Space.md),
            OutlinedButton(
              onPressed: () {
                Navigator.of(sheetContext).pop();
                _set('emoji', null);
              },
              child: const Text('Use default icon'),
            ),
          ],
        ]),
      );
    });
    if (mounted) setState(() {});
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final type = b.str('type');
    final enabled = b.flag('enabled', true);
    final incomplete = blockIncomplete(b);
    return Opacity(
      opacity: enabled ? 1 : 0.6,
      child: SectionCard(
        padding: const EdgeInsets.fromLTRB(Space.md, Space.xs, Space.xs, Space.md),
        child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Row(children: [
            Icon(_blockIcons[type], size: 16, color: theme.colorScheme.onSurfaceVariant),
            const SizedBox(width: 6),
            Flexible(
              child: Text.rich(
                TextSpan(children: [
                  TextSpan(text: DeliveryText.blockLabels[type] ?? type, style: const TextStyle(fontWeight: FontWeight.w600)),
                  if (!enabled) const TextSpan(text: ' · Hidden'),
                  if (incomplete) const TextSpan(text: ' · Not shown until filled in', style: TextStyle(color: AppColors.warning)),
                ]),
                style: theme.textTheme.bodySmall,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
            ),
            const Spacer(),
            _Icon(Icons.arrow_upward_rounded, 'Move up', widget.isFirst ? null : () => widget.onMove(-1)),
            _Icon(Icons.arrow_downward_rounded, 'Move down', widget.isLast ? null : () => widget.onMove(1)),
            _Icon(
              enabled ? Icons.visibility_outlined : Icons.visibility_off_outlined,
              enabled ? 'Hide block' : 'Show block',
              () => _set('enabled', !enabled),
            ),
            if (widget.onAddBelow != null)
              _Icon(Icons.add_rounded, 'Add block below', () {
                showActionsSheet(context, title: 'Add below', actions: [
                  for (final e in DeliveryText.blockLabels.entries)
                    SheetAction(_blockIcons[e.key]!, 'Add ${e.value.toLowerCase()} below', () => widget.onAddBelow!(e.key)),
                ]);
              }),
            _Icon(Icons.delete_outline_rounded, 'Delete block', widget.onDelete, color: AppColors.danger),
          ]),
          if (type != 'divider') const SizedBox(height: Space.xs),
          ..._fields(type),
        ]),
      ),
    );
  }

  List<Widget> _fields(String type) {
    const gap = SizedBox(height: Space.sm);
    final padRight = const EdgeInsets.only(right: Space.sm);
    switch (type) {
      case 'heading':
        return [
          Padding(
            padding: padRight,
            child: Row(children: [
              SizedBox(
                width: 116,
                child: DropdownButtonFormField<int>(
                  initialValue: b.integer('level', 2),
                  decoration: const InputDecoration(labelText: 'Size', isDense: true),
                  items: const [
                    DropdownMenuItem(value: 1, child: Text('Large')),
                    DropdownMenuItem(value: 2, child: Text('Medium')),
                    DropdownMenuItem(value: 3, child: Text('Small')),
                  ],
                  onChanged: (v) => _set('level', v ?? 2),
                ),
              ),
              const SizedBox(width: Space.sm),
              Expanded(
                child: TextField(
                  controller: _text,
                  maxLength: 120,
                  decoration: const InputDecoration(hintText: 'e.g. Haldi', counterText: '', isDense: true),
                  onChanged: (v) => _set('text', v),
                ),
              ),
            ]),
          ),
        ];
      case 'text':
        return [
          Padding(
            padding: padRight,
            child: TextField(
              controller: _text,
              maxLength: 1000,
              minLines: 2,
              maxLines: 5,
              decoration: const InputDecoration(hintText: 'A note for your client', counterText: ''),
              onChanged: (v) => _set('text', v),
            ),
          ),
        ];
      case 'link':
        return [
          Padding(
            padding: padRight,
            child: Row(children: [
              SizedBox(
                width: 52,
                height: 48,
                child: OutlinedButton(
                  style: OutlinedButton.styleFrom(padding: EdgeInsets.zero),
                  onPressed: _pickEmoji,
                  child: Text(b.strOrNull('emoji') ?? '🔗', style: const TextStyle(fontSize: 20)),
                ),
              ),
              const SizedBox(width: Space.sm),
              Expanded(
                child: TextField(
                  controller: _label,
                  maxLength: 80,
                  textCapitalization: TextCapitalization.sentences,
                  decoration: const InputDecoration(hintText: 'Label, e.g. Highlight film', counterText: '', isDense: true),
                  onChanged: (v) => _set('label', v),
                ),
              ),
            ]),
          ),
          gap,
          Padding(
            padding: padRight,
            child: TextField(
              controller: _url,
              maxLength: 1000,
              keyboardType: TextInputType.url,
              autocorrect: false,
              decoration: const InputDecoration(hintText: 'https://drive.google.com/…', counterText: '', isDense: true),
              onChanged: (v) => _set('url', v.trim()),
            ),
          ),
          gap,
          Padding(
            padding: padRight,
            child: TextField(
              controller: _description,
              maxLength: 160,
              decoration: const InputDecoration(hintText: 'Description (optional)', counterText: '', isDense: true),
              onChanged: (v) => _set('description', v.isEmpty ? null : v),
            ),
          ),
        ];
      default:
        return const [];
    }
  }
}

class _Icon extends StatelessWidget {
  const _Icon(this.icon, this.tooltip, this.onPressed, {this.color});

  final IconData icon;
  final String tooltip;
  final VoidCallback? onPressed;
  final Color? color;

  @override
  Widget build(BuildContext context) => IconButton(
        tooltip: tooltip,
        visualDensity: VisualDensity.compact,
        iconSize: 19,
        color: color,
        onPressed: onPressed,
        icon: Icon(icon),
      );
}
