import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:url_launcher/url_launcher.dart';

import 'format.dart';
import 'sheets.dart';

/// Dropdown over a label map (value -> label).
class LabelDropdown extends StatelessWidget {
  const LabelDropdown({
    super.key,
    required this.label,
    required this.labels,
    required this.value,
    required this.onChanged,
    this.allowEmpty = false,
    this.emptyLabel = 'Not set',
  });

  final String label;
  final Map<String, String> labels;
  final String? value;
  final ValueChanged<String?> onChanged;
  final bool allowEmpty;
  final String emptyLabel;

  @override
  Widget build(BuildContext context) => DropdownButtonFormField<String?>(
        initialValue: labels.containsKey(value) ? value : null,
        isExpanded: true,
        decoration: InputDecoration(labelText: label),
        borderRadius: BorderRadius.circular(14),
        items: [
          if (allowEmpty) DropdownMenuItem(value: null, child: Text(emptyLabel)),
          for (final entry in labels.entries)
            DropdownMenuItem(value: entry.key, child: Text(entry.value)),
        ],
        onChanged: onChanged,
      );
}

/// A calendar day as `YYYY-MM-DD`, picked with the date picker.
class DayField extends StatelessWidget {
  const DayField({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
    this.clearable = true,
    this.firstDate,
  });

  final String label;
  final String? value;
  final ValueChanged<String?> onChanged;
  final bool clearable;
  final DateTime? firstDate;

  @override
  Widget build(BuildContext context) => InkWell(
        borderRadius: BorderRadius.circular(14),
        onTap: () async {
          final now = DateTime.now();
          final picked = await showDatePicker(
            context: context,
            initialDate: value != null ? Fmt.dateOfKey(value!) : now,
            firstDate: firstDate ?? DateTime(now.year - 5),
            lastDate: DateTime(now.year + 5),
          );
          if (picked != null) onChanged(Fmt.keyOf(picked));
        },
        child: InputDecorator(
          decoration: InputDecoration(
            labelText: label,
            suffixIcon: value != null && clearable
                ? IconButton(
                    icon: const Icon(Icons.close_rounded),
                    onPressed: () => onChanged(null),
                  )
                : const Icon(Icons.calendar_today_rounded, size: 18),
          ),
          child: Text(value == null ? 'Pick a date' : Fmt.day(value)),
        ),
      );
}

/// HH:mm picked with the time picker.
class TimeField extends StatelessWidget {
  const TimeField({
    super.key,
    required this.label,
    required this.value,
    required this.onChanged,
  });

  final String label;
  final String? value;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) {
    TimeOfDay? current;
    if (value != null && RegExp(r'^\d{2}:\d{2}$').hasMatch(value!)) {
      current = TimeOfDay(
        hour: int.parse(value!.substring(0, 2)),
        minute: int.parse(value!.substring(3)),
      );
    }
    return InkWell(
      borderRadius: BorderRadius.circular(14),
      onTap: () async {
        final picked = await showTimePicker(
          context: context,
          initialTime: current ?? const TimeOfDay(hour: 10, minute: 0),
        );
        if (picked != null) {
          onChanged(
            '${picked.hour.toString().padLeft(2, '0')}:${picked.minute.toString().padLeft(2, '0')}',
          );
        }
      },
      child: InputDecorator(
        decoration: InputDecoration(
          labelText: label,
          suffixIcon: value != null
              ? IconButton(
                  icon: const Icon(Icons.close_rounded),
                  onPressed: () => onChanged(null),
                )
              : const Icon(Icons.schedule_rounded, size: 18),
        ),
        child: Text(current == null ? 'Pick a time' : current.format(context)),
      ),
    );
  }
}

/// Text field helpers with consistent behaviour.
class AppTextField extends StatelessWidget {
  const AppTextField({
    super.key,
    required this.controller,
    required this.label,
    this.required = false,
    this.keyboard,
    this.maxLines = 1,
    this.hint,
    this.prefix,
    this.capitalization = TextCapitalization.sentences,
    this.validator,
    this.formatters,
  });

  final TextEditingController controller;
  final String label;
  final bool required;
  final TextInputType? keyboard;
  final int maxLines;
  final String? hint;
  final String? prefix;
  final TextCapitalization capitalization;
  final String? Function(String?)? validator;
  final List<TextInputFormatter>? formatters;

  /// Whole rupees.
  factory AppTextField.money(TextEditingController controller, String label, {bool required = false}) =>
      AppTextField(
        controller: controller,
        label: label,
        required: required,
        keyboard: TextInputType.number,
        prefix: '₹ ',
        formatters: [FilteringTextInputFormatter.digitsOnly],
      );

  @override
  Widget build(BuildContext context) => TextFormField(
        controller: controller,
        keyboardType: keyboard ?? (maxLines > 1 ? TextInputType.multiline : TextInputType.text),
        maxLines: maxLines,
        minLines: maxLines > 1 ? 2 : 1,
        textCapitalization: capitalization,
        inputFormatters: formatters,
        decoration: InputDecoration(labelText: label, hintText: hint, prefixText: prefix),
        validator: validator ??
            (required ? (v) => (v ?? '').trim().isEmpty ? 'Enter ${label.toLowerCase()}' : null : null),
      );
}

String? textOrNull(TextEditingController c) {
  final value = c.text.trim();
  return value.isEmpty ? null : value;
}

int? intOrNull(TextEditingController c) => int.tryParse(c.text.trim());

/// Call / WhatsApp / email / open a link.
abstract final class Contact {
  static String _digits(String phone) {
    final normalized = PhoneNumber.normalize(phone);
    return (normalized ?? phone).replaceAll(RegExp(r'[^\d]'), '');
  }

  static Future<void> call(BuildContext context, String phone) =>
      _open(context, Uri(scheme: 'tel', path: PhoneNumber.normalize(phone) ?? phone));

  static Future<void> whatsapp(BuildContext context, String phone, {String? text}) => _open(
        context,
        Uri.parse('https://wa.me/${_digits(phone)}${text == null ? '' : '?text=${Uri.encodeComponent(text)}'}'),
      );

  static Future<void> email(BuildContext context, String address) =>
      _open(context, Uri(scheme: 'mailto', path: address));

  static Future<void> url(BuildContext context, String url) => _open(context, Uri.parse(url));

  static Future<void> _open(BuildContext context, Uri uri) async {
    final ok = await launchUrl(uri, mode: LaunchMode.externalApplication);
    if (!ok && context.mounted) toast(context, "Couldn't open that", error: true);
  }

  /// Copy text and confirm.
  static Future<void> copy(BuildContext context, String text, [String done = 'Copied']) async {
    await Clipboard.setData(ClipboardData(text: text));
    if (context.mounted) toast(context, done);
  }
}
