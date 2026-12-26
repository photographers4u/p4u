import 'dart:async';

import 'package:flutter/gestures.dart';
import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/ui/format.dart';

import '../links.dart';
import '../state/session.dart';
import 'kit.dart';

/// Sign-in is a sheet over the current screen, opened when it's needed (save,
/// enquire, call). Returns true once signed in.
///
///     if (await ensureSignedIn(context, ref, reason: 'Sign in to save Asha')) …
Future<bool> ensureSignedIn(BuildContext context, WidgetRef ref, {String? reason}) async {
  if (ref.read(userProvider) != null) return true;
  final container = ProviderScope.containerOf(context, listen: false);
  // A saved login that couldn't load earlier (offline) gets another try first.
  await container.read(sessionProvider.notifier).restore();
  if (container.read(userProvider) != null) return true;
  if (!context.mounted) return false;
  await showAppSheet<void>(context, (_) => _SignInFlow(reason: reason));
  // Closing the sheet at the name step still leaves the user signed in.
  return container.read(userProvider) != null;
}

enum _Step { phone, code, name }

class _SignInFlow extends ConsumerStatefulWidget {
  const _SignInFlow({this.reason});

  final String? reason;

  @override
  ConsumerState<_SignInFlow> createState() => _SignInFlowState();
}

class _SignInFlowState extends ConsumerState<_SignInFlow> {
  final _phone = TextEditingController();
  final _code = TextEditingController();
  _Step _step = _Step.phone;
  bool _busy = false;
  String? _error;
  int _wait = 0;
  Timer? _timer;

  bool get _phoneValid => RegExp(r'^[6-9]\d{9}$').hasMatch(_phone.text);
  String get _e164 => '+91${_phone.text}';

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    _code.dispose();
    super.dispose();
  }

  void _countdown() {
    _timer?.cancel();
    _wait = 30;
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      setState(() => _wait--);
      if (_wait <= 0) timer.cancel();
    });
  }

  Future<void> _send() async {
    if (!_phoneValid || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionProvider.notifier).sendOtp(_e164);
      if (!mounted) return;
      _code.clear();
      _countdown();
      setState(() => _step = _Step.code);
    } on ApiException catch (e) {
      if (mounted) setState(() => _error = sendCodeError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _verify() async {
    if (_code.text.length != 6 || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final user = await ref.read(sessionProvider.notifier).verifyOtp(_e164, _code.text);
      unawaited(HapticFeedback.mediumImpact());
      if (!mounted) return;
      if (user.hasRealName) {
        Navigator.of(context).pop();
      } else {
        setState(() => _step = _Step.name);
      }
    } on ApiException catch (e) {
      if (!mounted) return;
      _code.clear();
      setState(() => _error = codeError(e));
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => switch (_step) {
        _Step.phone => _phoneStep(),
        _Step.code => _codeStep(),
        _Step.name => NameForm(signedIn: true, onDone: () => Navigator.of(context).pop()),
      };

  Widget _close() => RoundIcon(
        Icons.close_rounded,
        label: 'Close',
        disc: false,
        color: C.body,
        onTap: () => Navigator.of(context).pop(),
      );

  Widget _phoneStep() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          if (widget.reason case final reason?)
            Expanded(
              child: Align(
                alignment: Alignment.centerLeft,
                child: Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                  decoration: const BoxDecoration(color: C.brandSoft, borderRadius: R.pill),
                  child: Row(mainAxisSize: MainAxisSize.min, children: [
                    const Icon(Icons.lock_outline_rounded, size: 14, color: C.brand),
                    const SizedBox(width: 8),
                    Flexible(
                      child: Text(reason, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(13, C.brand, w500)),
                    ),
                  ]),
                ),
              ),
            )
          else
            const Spacer(),
          _close(),
        ]),
        const SizedBox(height: 6),
        Text('Continue with your number', style: ts(24, C.heading, w700, 30)),
        const SizedBox(height: 6),
        Text("We'll send a 6-digit code to your WhatsApp. No password to remember.", style: ts(14, C.body, FontWeight.w400, 21)),
        const SizedBox(height: 20),
        Text('Mobile number', style: ts(13, C.slate, w500)),
        const SizedBox(height: 6),
        TextField(
          key: const Key('phone'),
          controller: _phone,
          autofocus: true,
          keyboardType: TextInputType.phone,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.telephoneNumberNational],
          inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(10)],
          style: ts(16).copyWith(letterSpacing: 0.5),
          onChanged: (_) => setState(() {}),
          onSubmitted: (_) => _send(),
          decoration: field(
            '98765 43210',
            strong: true,
            prefix: Padding(
              padding: const EdgeInsets.only(left: 14, right: 12),
              child: Text('+91', style: ts(16, C.heading, w600)),
            ),
          ).copyWith(prefixIconConstraints: const BoxConstraints()),
        ),
        ErrorLine(_error),
        const SizedBox(height: 16),
        Btn('Send code on WhatsApp', onPressed: _phoneValid ? _send : null, busy: _busy),
        const SizedBox(height: 14),
        const _Legal(),
      ]);

  Widget _codeStep() => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
          RoundIcon(
            Icons.arrow_back_rounded,
            label: 'Back',
            disc: false,
            onTap: () => setState(() {
              _step = _Step.phone;
              _error = null;
            }),
          ),
          _close(),
        ]),
        const SizedBox(height: 4),
        Text('Enter the 6-digit code', style: ts(24, C.heading, w700, 30)),
        const SizedBox(height: 6),
        Text.rich(
          TextSpan(text: 'Sent on WhatsApp to ', children: [
            TextSpan(text: Fmt.phone(_e164), style: ts(14, C.heading, w600)),
          ]),
          style: ts(14, C.body, FontWeight.w400, 21),
        ),
        const SizedBox(height: 22),
        CodeField(controller: _code, onCompleted: _verify, onChanged: () => setState(() {})),
        const SizedBox(height: 10),
        Text(_busy ? 'Checking…' : 'Signs you in as soon as the last digit is in.', style: ts(12, C.subtle)),
        ErrorLine(_error),
        const SizedBox(height: 18),
        Btn(
          'Open WhatsApp',
          style: BtnStyle.outline,
          height: 48,
          fontSize: 15,
          icon: Icons.chat_rounded,
          iconColor: const Color(0xFF16A34A),
          onPressed: () => openLink(Uri.parse('whatsapp://'), context: context, failed: "WhatsApp isn't installed"),
        ),
        SizedBox(
          height: 44,
          child: Center(
            child: _wait > 0
                ? Text('Resend code in 0:${'$_wait'.padLeft(2, '0')}', style: ts(14, C.subtle))
                : TextButton(onPressed: _busy ? null : _send, child: const Text('Resend code')),
          ),
        ),
        Btn('Verify', onPressed: _code.text.length == 6 ? _verify : null, busy: _busy),
      ]);
}

String sendCodeError(ApiException e) => e.status == 429
    ? 'Too many attempts. Please wait a minute and try again.'
    : e.isOffline
        ? e.message
        : 'Could not send the code. Check the number and try again.';

String codeError(ApiException e) => e.status == 429
    ? 'Too many attempts. Please wait a minute and try again.'
    : e.isOffline
        ? e.message
        : 'That code is incorrect or expired. Try again.';

/// Six boxes over one real text field, so paste and code autofill work.
class CodeField extends StatefulWidget {
  const CodeField({super.key, required this.controller, required this.onCompleted, required this.onChanged});

  final TextEditingController controller;
  final VoidCallback onCompleted;
  final VoidCallback onChanged;

  @override
  State<CodeField> createState() => _CodeFieldState();
}

class _CodeFieldState extends State<CodeField> {
  @override
  Widget build(BuildContext context) => SizedBox(
        height: 56,
        child: Stack(children: [
          ValueListenableBuilder(
            valueListenable: widget.controller,
            builder: (_, value, _) => ExcludeSemantics(
              child: Row(children: [
                for (var i = 0; i < 6; i++) ...[
                  if (i > 0) const SizedBox(width: 8),
                  Expanded(
                    child: Container(
                      alignment: Alignment.center,
                      decoration: BoxDecoration(
                        borderRadius: R.lg,
                        border: Border.all(
                          width: 1.5,
                          color: i == value.text.length ? C.brand : (i < value.text.length ? C.inputBorder : C.line),
                        ),
                      ),
                      child: Text(i < value.text.length ? value.text[i] : '', style: ts(22, C.heading, w600)),
                    ),
                  ),
                ],
              ]),
            ),
          ),
          Positioned.fill(
            child: TextField(
              key: const Key('code'),
              controller: widget.controller,
              autofocus: true,
              showCursor: false,
              enableInteractiveSelection: true,
              keyboardType: TextInputType.number,
              autofillHints: const [AutofillHints.oneTimeCode],
              inputFormatters: [FilteringTextInputFormatter.digitsOnly, LengthLimitingTextInputFormatter(6)],
              style: const TextStyle(color: Colors.transparent),
              decoration: const InputDecoration(
                filled: false,
                border: InputBorder.none,
                enabledBorder: InputBorder.none,
                focusedBorder: InputBorder.none,
              ),
              onChanged: (v) {
                widget.onChanged();
                if (v.length == 6) widget.onCompleted();
              },
            ),
          ),
        ]),
      );
}

/// Name step of sign-in, reused by Account's "Edit".
class NameForm extends ConsumerStatefulWidget {
  const NameForm({super.key, required this.onDone, this.signedIn = false, this.initial = ''});

  final VoidCallback onDone;
  final bool signedIn;
  final String initial;

  @override
  ConsumerState<NameForm> createState() => _NameFormState();
}

class _NameFormState extends ConsumerState<NameForm> {
  late final _name = TextEditingController(text: widget.initial);
  bool _busy = false;
  String? _error;

  bool get _valid => _name.text.trim().length >= 2;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (!_valid || _busy) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(sessionProvider.notifier).updateName(_name.text);
      if (mounted) widget.onDone();
    } on ApiException {
      if (mounted) setState(() => _error = 'Could not save your name. Please try again.');
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) => Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (widget.signedIn) ...[
          Row(children: [
            const CircleAvatar(
              radius: 14,
              backgroundColor: C.successSoft,
              child: Icon(Icons.check_rounded, size: 16, color: C.success),
            ),
            const SizedBox(width: 10),
            Text("You're signed in", style: ts(14, C.success, w600)),
          ]),
          const SizedBox(height: 14),
        ],
        Text('What should photographers call you?', style: ts(24, C.heading, w700, 30)),
        const SizedBox(height: 6),
        Text(
          'Your name goes with your enquiries, so photographers know who is asking.',
          style: ts(14, C.body, FontWeight.w400, 21),
        ),
        const SizedBox(height: 20),
        Text('Full name', style: ts(13, C.slate, w500)),
        const SizedBox(height: 6),
        TextField(
          key: const Key('name'),
          controller: _name,
          autofocus: true,
          maxLength: 80,
          textCapitalization: TextCapitalization.words,
          textInputAction: TextInputAction.done,
          autofillHints: const [AutofillHints.name],
          style: ts(16),
          decoration: field('e.g. Priya Sharma', strong: true),
          onChanged: (_) => setState(() {}),
          onSubmitted: (_) => _save(),
        ),
        ErrorLine(_error),
        const SizedBox(height: 16),
        Btn('Save and continue', onPressed: _valid ? _save : null, busy: _busy),
        const SizedBox(height: 4),
        Btn(
          widget.signedIn ? 'Skip for now' : 'Cancel',
          style: BtnStyle.ghost,
          height: 44,
          fontSize: 14,
          onPressed: widget.onDone,
        ),
      ]);
}

class _Legal extends StatefulWidget {
  const _Legal();

  @override
  State<_Legal> createState() => _LegalState();
}

class _LegalState extends State<_Legal> {
  late final _terms = TapGestureRecognizer()..onTap = () => openLink(Links.terms, context: context);
  late final _privacy = TapGestureRecognizer()..onTap = () => openLink(Links.privacy, context: context);

  @override
  void dispose() {
    _terms.dispose();
    _privacy.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final link = ts(12, C.slate).copyWith(decoration: TextDecoration.underline);
    return Center(
      child: Text.rich(
        TextSpan(text: 'By continuing you agree to our ', children: [
          TextSpan(text: 'Terms', style: link, recognizer: _terms),
          const TextSpan(text: ' and '),
          TextSpan(text: 'Privacy Policy', style: link, recognizer: _privacy),
          const TextSpan(text: '.'),
        ]),
        textAlign: TextAlign.center,
        style: ts(12, C.subtle, FontWeight.w400, 18),
      ),
    );
  }
}
