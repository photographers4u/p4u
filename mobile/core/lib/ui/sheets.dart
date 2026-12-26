import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../api/api_client.dart';
import 'tokens.dart';

void toast(BuildContext context, String message, {bool error = false}) {
  final messenger = ScaffoldMessenger.maybeOf(context);
  if (messenger == null) return;
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(
              error ? Icons.error_outline_rounded : Icons.check_circle_rounded,
              color: error ? const Color(0xFFFCA5A5) : const Color(0xFF6EE7B7),
              size: 20,
            ),
            const SizedBox(width: Space.md),
            Expanded(child: Text(message)),
          ],
        ),
      ),
    );
}

/// Runs a write, shows the server's error or a success toast. Returns
/// whether it worked.
Future<bool> runAction(
  BuildContext context,
  Future<void> Function() action, {
  String? success,
}) async {
  try {
    await action();
    if (context.mounted && success != null) {
      HapticFeedback.lightImpact();
      toast(context, success);
    }
    return true;
  } catch (error) {
    if (context.mounted) {
      toast(context, ApiException.from(error).message, error: true);
    }
    return false;
  }
}

/// A bottom sheet sized to its content (rule 4): it scrolls only when the
/// content is taller than the screen, and lifts above the keyboard.
Future<T?> showAppSheet<T>(
  BuildContext context, {
  required WidgetBuilder builder,
  bool dismissible = true,
}) {
  return showModalBottomSheet<T>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    isDismissible: dismissible,
    enableDrag: dismissible,
    builder: (sheetContext) => Padding(
      padding: EdgeInsets.only(
        bottom: MediaQuery.viewInsetsOf(sheetContext).bottom,
      ),
      child: builder(sheetContext),
    ),
  );
}

/// The app's form sheet (the web's FormSheet): title, fields, one primary
/// button that shows progress and surfaces server errors inline.
class FormSheet extends StatefulWidget {
  const FormSheet({
    super.key,
    required this.title,
    required this.children,
    required this.onSubmit,
    this.subtitle,
    this.submitLabel = 'Save',
    this.destructive = false,
    this.formKey,
  });

  final String title;
  final String? subtitle;
  final List<Widget> children;

  /// Return normally to close the sheet; throw to show the error.
  final Future<void> Function() onSubmit;
  final String submitLabel;
  final bool destructive;
  final GlobalKey<FormState>? formKey;

  @override
  State<FormSheet> createState() => _FormSheetState();
}

class _FormSheetState extends State<FormSheet> {
  late final _formKey = widget.formKey ?? GlobalKey<FormState>();
  bool _busy = false;
  String? _error;

  Future<void> _submit() async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    if (!(_formKey.currentState?.validate() ?? true)) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await widget.onSubmit();
      if (mounted) {
        HapticFeedback.lightImpact();
        Navigator.of(context).pop(true);
      }
    } catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = ApiException.from(error).message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return SingleChildScrollView(
      // Shrink-wraps: no scrolling unless taller than the screen.
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(widget.title, style: theme.textTheme.titleLarge),
            if (widget.subtitle != null) ...[
              const SizedBox(height: Space.xs),
              Text(widget.subtitle!, style: theme.textTheme.bodySmall),
            ],
            const SizedBox(height: Space.lg),
            ...widget.children,
            if (_error != null) ...[
              const SizedBox(height: Space.md),
              Container(
                padding: const EdgeInsets.all(Space.md),
                decoration: BoxDecoration(
                  color: AppColors.dangerSoft,
                  borderRadius: Radii.field,
                ),
                child: Text(
                  _error!,
                  style: const TextStyle(color: AppColors.danger),
                ),
              ),
            ],
            const SizedBox(height: Space.lg),
            FilledButton(
              style: widget.destructive
                  ? FilledButton.styleFrom(backgroundColor: AppColors.danger)
                  : null,
              onPressed: _busy ? null : _submit,
              child: _busy
                  ? const SizedBox.square(
                      dimension: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.4,
                        color: Colors.white,
                      ),
                    )
                  : Text(widget.submitLabel),
            ),
          ],
        ),
      ),
    );
  }
}

/// Field spacing inside forms.
class FieldGap extends StatelessWidget {
  const FieldGap({super.key});

  @override
  Widget build(BuildContext context) => const SizedBox(height: Space.md);
}

/// "Are you sure?" sheet (the web's ConfirmAction). Resolves true on confirm.
Future<bool> confirmSheet(
  BuildContext context, {
  required String title,
  String? message,
  String confirmLabel = 'Confirm',
  bool destructive = false,
}) async {
  final result = await showAppSheet<bool>(
    context,
    builder: (sheetContext) {
      final theme = Theme.of(sheetContext);
      return Padding(
        padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(title, style: theme.textTheme.titleLarge),
            if (message != null) ...[
              const SizedBox(height: Space.sm),
              Text(message, style: theme.textTheme.bodyMedium),
            ],
            const SizedBox(height: Space.xl),
            FilledButton(
              style: destructive
                  ? FilledButton.styleFrom(backgroundColor: AppColors.danger)
                  : null,
              onPressed: () => Navigator.of(sheetContext).pop(true),
              child: Text(confirmLabel),
            ),
            const SizedBox(height: Space.sm),
            OutlinedButton(
              onPressed: () => Navigator.of(sheetContext).pop(false),
              child: const Text('Cancel'),
            ),
          ],
        ),
      );
    },
  );
  return result ?? false;
}

class SheetAction {
  const SheetAction(this.icon, this.label, this.onTap, {this.destructive = false});

  final IconData icon;
  final String label;
  final VoidCallback onTap;
  final bool destructive;
}

/// A list of actions in a sheet ("…" menus).
Future<void> showActionsSheet(
  BuildContext context, {
  String? title,
  required List<SheetAction> actions,
}) {
  return showAppSheet<void>(
    context,
    builder: (sheetContext) => Padding(
      padding: const EdgeInsets.only(bottom: Space.lg),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (title != null)
            Padding(
              padding: const EdgeInsets.fromLTRB(
                Space.xl,
                0,
                Space.xl,
                Space.sm,
              ),
              child: Text(
                title,
                style: Theme.of(sheetContext).textTheme.titleMedium,
              ),
            ),
          for (final action in actions)
            ListTile(
              leading: Icon(
                action.icon,
                color: action.destructive ? AppColors.danger : null,
              ),
              title: Text(
                action.label,
                style: action.destructive
                    ? const TextStyle(color: AppColors.danger)
                    : null,
              ),
              onTap: () {
                Navigator.of(sheetContext).pop();
                action.onTap();
              },
            ),
        ],
      ),
    ),
  );
}
