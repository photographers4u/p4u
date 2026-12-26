import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../state/saved.dart';
import '../state/session.dart';
import 'kit.dart';
import 'sign_in_sheet.dart';

/// Saves a photographer. Signed-out users sign in first, then it saves.
class HeartButton extends ConsumerWidget {
  const HeartButton({
    super.key,
    required this.id,
    required this.name,
    this.size = 20,
    this.disc = true,
    this.activeColor = const Color(0xFFE11D48),
  });

  final String id;
  final String name;
  final double size;
  final bool disc;
  final Color activeColor;

  Future<void> _tap(BuildContext context, WidgetRef ref) async {
    HapticFeedback.selectionClick();
    final saved = ref.read(savedProvider.notifier);
    final bool ok;
    if (ref.read(userProvider) != null) {
      ok = await saved.toggle(id);
    } else {
      if (!await ensureSignedIn(context, ref, reason: 'Sign in to save ${titleCase(name)}')) return;
      ok = await saved.saveAfterSignIn(id);
    }
    if (!ok && context.mounted) toast(context, "Couldn't update saved. Check your connection and try again.");
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final saved = ref.watch(savedProvider.select((ids) => ids.contains(id)));
    return RoundIcon(
      saved ? Icons.favorite_rounded : Icons.favorite_border_rounded,
      label: saved ? 'Remove from saved' : 'Save ${titleCase(name)}',
      size: size,
      disc: disc,
      color: saved ? activeColor : C.heading,
      onTap: () => _tap(context, ref),
    );
  }
}
