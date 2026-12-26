import 'dart:async';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/session.dart';

enum _Method { whatsapp, email }

enum _Step { enter, code }

/// Sign in: WhatsApp code (default), email code, or email + password.
/// Magic links can't return into a native app, so they're not offered.
class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key, this.reason});

  final String? reason;

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  _Method _method = _Method.whatsapp;
  _Step _step = _Step.enter;
  bool _usePassword = false;
  bool _showPassword = false;
  bool _busy = false;
  String? _error;
  String _target = '';
  int _cooldown = 0;
  Timer? _timer;

  final _phone = TextEditingController();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _code = TextEditingController();
  final _codeFocus = FocusNode();

  ApiClient get _api => ref.read(apiProvider);

  @override
  void dispose() {
    _timer?.cancel();
    _phone.dispose();
    _email.dispose();
    _password.dispose();
    _code.dispose();
    _codeFocus.dispose();
    super.dispose();
  }

  void _startCooldown() {
    _timer?.cancel();
    setState(() => _cooldown = 30);
    _timer = Timer.periodic(const Duration(seconds: 1), (timer) {
      if (!mounted) return timer.cancel();
      setState(() => _cooldown--);
      if (_cooldown <= 0) timer.cancel();
    });
  }

  Future<void> _guard(Future<void> Function() body) async {
    if (_busy) return;
    FocusScope.of(context).unfocus();
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await body();
    } catch (error) {
      if (mounted) setState(() => _error = ApiException.from(error).message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _sendCode() => _guard(() async {
        if (_method == _Method.whatsapp) {
          final phone = PhoneNumber.normalize(_phone.text);
          if (phone == null) {
            throw ApiException('Enter a valid 10-digit mobile number');
          }
          await _api.post('/auth/phone-number/send-otp', {'phoneNumber': phone});
          _target = phone;
        } else {
          final email = _email.text.trim().toLowerCase();
          if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(email)) {
            throw ApiException('Enter a valid email address');
          }
          await _api.post('/auth/email-otp/send-verification-otp', {
            'email': email,
            'type': 'sign-in',
          });
          _target = email;
        }
        _code.clear();
        setState(() => _step = _Step.code);
        _startCooldown();
        WidgetsBinding.instance.addPostFrameCallback((_) => _codeFocus.requestFocus());
      });

  Future<void> _verify() => _guard(() async {
        final code = _code.text.trim();
        if (code.length != 6) throw ApiException('Enter the 6-digit code');
        final (body, headers) = _method == _Method.whatsapp
            ? await _api.postWithHeaders('/auth/phone-number/verify', {
                'phoneNumber': _target,
                'code': code,
              })
            : await _api.postWithHeaders('/auth/sign-in/email-otp', {
                'email': _target,
                'otp': code,
              });
        await _finish(body, headers.value('set-auth-token'));
      });

  Future<void> _passwordSignIn() => _guard(() async {
        final email = _email.text.trim().toLowerCase();
        if (email.isEmpty || _password.text.isEmpty) {
          throw ApiException('Enter your email and password');
        }
        final (body, headers) = await _api.postWithHeaders('/auth/sign-in/email', {
          'email': email,
          'password': _password.text,
        });
        await _finish(body, headers.value('set-auth-token'));
      });

  Future<void> _finish(Map<String, dynamic> body, String? header) async {
    final token = tokenFrom(body, header);
    if (token == null) throw ApiException("Couldn't sign you in. Please try again.");
    HapticFeedback.mediumImpact();
    await ref.read(sessionProvider.notifier).signedIn(token);
  }

  void _switchMethod(_Method method) {
    setState(() {
      _method = method;
      _step = _Step.enter;
      _error = null;
      _usePassword = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final reason = widget.reason;
    return Scaffold(
      body: SingleChildScrollView(
        child: Column(children: [
          const _Photo(),
          Padding(
            padding: EdgeInsets.fromLTRB(24, 4, 24, MediaQuery.paddingOf(context).bottom + 24),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: AutofillGroup(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const _Brand(),
                    const SizedBox(height: 20),
                    Text(
                      _step == _Step.code ? 'Enter your code' : 'Sign in to your studio',
                      style: theme.textTheme.headlineSmall,
                    ),
                    const SizedBox(height: 6),
                    Text(
                      _step == _Step.code
                          ? 'We sent a 6-digit code to ${_method == _Method.whatsapp ? '${Fmt.phone(_target)} on WhatsApp' : _target}.'
                          : 'Enquiries, projects, schedule and Contact Sheets, in your pocket.',
                      style: theme.textTheme.bodyMedium?.copyWith(
                        color: theme.colorScheme.onSurfaceVariant,
                      ),
                    ),
                    if (reason != null && _step == _Step.enter) ...[
                      const SizedBox(height: 16),
                      _Notice(text: reason),
                    ],
                    const SizedBox(height: 24),
                    if (_step == _Step.enter) ...[
                      SegmentedButton<_Method>(
                        segments: const [
                          ButtonSegment(
                            value: _Method.whatsapp,
                            icon: Icon(Icons.chat_rounded),
                            label: Text('WhatsApp'),
                          ),
                          ButtonSegment(
                            value: _Method.email,
                            icon: Icon(Icons.mail_rounded),
                            label: Text('Email'),
                          ),
                        ],
                        selected: {_method},
                        showSelectedIcon: false,
                        onSelectionChanged: (value) => _switchMethod(value.first),
                      ),
                      const SizedBox(height: 20),
                      ..._enterFields(),
                    ] else
                      ..._codeFields(),
                    if (_error != null) ...[
                      const SizedBox(height: 14),
                      _Notice(text: _error!, error: true),
                    ],
                    const SizedBox(height: 20),
                    FilledButton(
                      onPressed: _busy
                          ? null
                          : _step == _Step.code
                              ? _verify
                              : _usePassword
                                  ? _passwordSignIn
                                  : _sendCode,
                      child: _busy
                          ? const SizedBox.square(
                              dimension: 20,
                              child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white),
                            )
                          : Text(
                              _step == _Step.code
                                  ? 'Verify and sign in'
                                  : _usePassword
                                      ? 'Sign in'
                                      : _method == _Method.whatsapp
                                          ? 'Send code on WhatsApp'
                                          : 'Email me a code',
                            ),
                    ),
                    const SizedBox(height: 8),
                    if (_step == _Step.code)
                      Row(
                        mainAxisAlignment: MainAxisAlignment.spaceBetween,
                        children: [
                          TextButton(
                            onPressed: _busy ? null : () => setState(() => _step = _Step.enter),
                            child: Text(_method == _Method.whatsapp ? 'Change number' : 'Change email'),
                          ),
                          TextButton(
                            onPressed: _busy || _cooldown > 0 ? null : _sendCode,
                            child: Text(_cooldown > 0 ? 'Resend in ${_cooldown}s' : 'Resend code'),
                          ),
                        ],
                      )
                    else if (_method == _Method.email)
                      TextButton(
                        onPressed: () => setState(() {
                          _usePassword = !_usePassword;
                          _error = null;
                        }),
                        child: Text(_usePassword ? 'Email me a code instead' : 'Use my password instead'),
                      ),
                  ],
                ),
              ),
            ),
          ),
        ]),
      ),
    );
  }

  List<Widget> _enterFields() {
    if (_method == _Method.whatsapp) {
      return [
        TextField(
          controller: _phone,
          keyboardType: TextInputType.phone,
          autofillHints: const [AutofillHints.telephoneNumberNational],
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _sendCode(),
          inputFormatters: [
            FilteringTextInputFormatter.allow(RegExp(r'[\d+ ]')),
            LengthLimitingTextInputFormatter(16),
          ],
          decoration: const InputDecoration(
            labelText: 'WhatsApp number',
            prefixText: '+91  ',
            hintText: '98765 43210',
          ),
        ),
      ];
    }
    return [
      TextField(
        controller: _email,
        keyboardType: TextInputType.emailAddress,
        autofillHints: const [AutofillHints.email],
        textInputAction: _usePassword ? TextInputAction.next : TextInputAction.done,
        onSubmitted: (_) => _usePassword ? null : _sendCode(),
        decoration: const InputDecoration(labelText: 'Email'),
      ),
      if (_usePassword) ...[
        const SizedBox(height: 12),
        TextField(
          controller: _password,
          obscureText: !_showPassword,
          autofillHints: const [AutofillHints.password],
          textInputAction: TextInputAction.done,
          onSubmitted: (_) => _passwordSignIn(),
          decoration: InputDecoration(
            labelText: 'Password',
            suffixIcon: IconButton(
              tooltip: _showPassword ? 'Hide password' : 'Show password',
              icon: Icon(_showPassword ? Icons.visibility_off_rounded : Icons.visibility_rounded),
              onPressed: () => setState(() => _showPassword = !_showPassword),
            ),
          ),
        ),
      ],
    ];
  }

  List<Widget> _codeFields() => [
        TextField(
          controller: _code,
          focusNode: _codeFocus,
          keyboardType: TextInputType.number,
          autofillHints: const [AutofillHints.oneTimeCode],
          textAlign: TextAlign.center,
          maxLength: 6,
          style: const TextStyle(fontSize: 28, letterSpacing: 14, fontWeight: FontWeight.w600),
          inputFormatters: [FilteringTextInputFormatter.digitsOnly],
          onChanged: (value) {
            if (value.length == 6) _verify();
          },
          decoration: const InputDecoration(counterText: '', hintText: '••••••'),
        ),
      ];
}

/// Photo that fades into the page, like the customer app's welcome screen.
class _Photo extends StatelessWidget {
  const _Photo();

  @override
  Widget build(BuildContext context) => ShaderMask(
        blendMode: BlendMode.dstIn,
        shaderCallback: (rect) => const LinearGradient(
          begin: Alignment.topCenter,
          end: Alignment.bottomCenter,
          stops: [0.6, 1],
          colors: [Colors.black, Colors.transparent],
        ).createShader(rect),
        child: Image.asset(
          'assets/brand/login.jpg',
          width: double.infinity,
          height: MediaQuery.sizeOf(context).height * 0.36,
          fit: BoxFit.cover,
          alignment: const Alignment(0, -0.3),
          excludeFromSemantics: true,
        ),
      );
}

class _Brand extends StatelessWidget {
  const _Brand();

  @override
  Widget build(BuildContext context) => Row(children: [
        Image.asset('assets/brand/logo.png', width: 34, height: 34, excludeFromSemantics: true),
        const SizedBox(width: 10),
        const Text('Photographers4U', style: TextStyle(fontSize: 16, fontWeight: FontWeight.w600)),
        const SizedBox(width: 8),
        const StatusPill('Studio', tone: Tone.primary),
      ]);
}

class _Notice extends StatelessWidget {
  const _Notice({required this.text, this.error = false});

  final String text;
  final bool error;

  @override
  Widget build(BuildContext context) => Container(
        padding: const EdgeInsets.all(12),
        decoration: BoxDecoration(
          color: error ? AppColors.dangerSoft : AppColors.warningSoft,
          borderRadius: Radii.field,
        ),
        child: Row(
          children: [
            Icon(
              error ? Icons.error_outline_rounded : Icons.info_outline_rounded,
              size: 18,
              color: error ? AppColors.danger : AppColors.warning,
            ),
            const SizedBox(width: 10),
            Expanded(
              child: Text(
                text,
                style: TextStyle(color: error ? AppColors.danger : const Color(0xFF92400E)),
              ),
            ),
          ],
        ),
      );
}
