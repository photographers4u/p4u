import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';

final _upiPattern = RegExp(r'^[a-zA-Z0-9._-]{2,256}@[a-zA-Z][a-zA-Z0-9.-]{1,64}$');

/// How clients pay this studio: UPI ID and/or bank details, printed on every
/// invoice (PUT /studio/payment-details). [defaults] has upiId, upiName,
/// upiQrUrl, bankDetails; when null they are read from /mobile/settings.
Future<bool> showPaymentDetailsSheet(BuildContext context, {Json? defaults, String submitLabel = 'Save payment details'}) async {
  final saved = await showAppSheet<bool>(
    context,
    builder: (_) => _PaymentDetailsForm(defaults: defaults, submitLabel: submitLabel),
  );
  return saved ?? false;
}

class _PaymentDetailsForm extends ConsumerStatefulWidget {
  const _PaymentDetailsForm({required this.defaults, required this.submitLabel});

  final Json? defaults;
  final String submitLabel;

  @override
  ConsumerState<_PaymentDetailsForm> createState() => _PaymentDetailsFormState();
}

class _PaymentDetailsFormState extends ConsumerState<_PaymentDetailsForm> {
  final _upiId = TextEditingController();
  final _upiName = TextEditingController();
  final _bank = TextEditingController();
  String? _qrUrl;
  bool _loading = false;

  @override
  void initState() {
    super.initState();
    final d = widget.defaults;
    if (d != null) {
      _fill(d);
    } else {
      _load();
    }
  }

  void _fill(Json d) {
    _upiId.text = d.str('upiId');
    _upiName.text = d.str('upiName');
    _bank.text = d.str('bankDetails');
    _qrUrl = d.strOrNull('upiQrUrl');
  }

  /// Current details live in Settings; owners/admins can read them.
  Future<void> _load() async {
    setState(() => _loading = true);
    try {
      final json = await ref.read(apiProvider).get('/mobile/settings');
      if (mounted) _fill(json.obj('invoice'));
    } catch (_) {
      // No settings access: start blank.
    }
    if (mounted) setState(() => _loading = false);
  }

  @override
  void dispose() {
    _upiId.dispose();
    _upiName.dispose();
    _bank.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'How should clients pay you?',
        subtitle: "Printed on every invoice with a QR your client can scan. Change it any time in Settings → Payment & invoice.",
        submitLabel: widget.submitLabel,
        onSubmit: () async {
          final upi = _upiId.text.trim();
          if (upi.isEmpty && (_qrUrl ?? '').isEmpty && _bank.text.trim().isEmpty) {
            throw ApiException('Add a UPI ID, a QR code or bank details so clients can pay you.');
          }
          await ref.read(apiProvider).put('/studio/payment-details', {
            'upiId': upi.isEmpty ? null : upi,
            'upiName': textOrNull(_upiName),
            'upiQrUrl': _qrUrl,
            'bankDetails': textOrNull(_bank),
          });
        },
        children: [
          if (_loading) const LinearProgressIndicator(minHeight: 2),
          AppTextField(
            controller: _upiId,
            label: 'UPI ID',
            hint: 'studio@okhdfcbank',
            keyboard: TextInputType.emailAddress,
            capitalization: TextCapitalization.none,
            validator: (v) {
              final value = (v ?? '').trim();
              if (value.isEmpty) return null;
              return _upiPattern.hasMatch(value) ? null : 'Enter a valid UPI ID, e.g. name@okhdfcbank';
            },
          ),
          const FieldGap(),
          AppTextField(controller: _upiName, label: 'Name on UPI (optional)', capitalization: TextCapitalization.words),
          const FieldGap(),
          AppTextField(
            controller: _bank,
            label: 'Bank details (optional)',
            maxLines: 4,
            hint: 'Account name, number, IFSC, bank',
          ),
          if (_qrUrl != null) ...[
            const SizedBox(height: Space.md),
            Row(children: [
              const Icon(Icons.qr_code_2_rounded, size: 20, color: AppColors.success),
              const SizedBox(width: Space.sm),
              const Expanded(child: Text('Your uploaded QR code is used on invoices.')),
              TextButton(onPressed: () => setState(() => _qrUrl = null), child: const Text('Remove')),
            ]),
          ],
        ],
      );
}
