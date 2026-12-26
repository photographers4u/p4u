import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../state/prefs.dart';
import '../ui/kit.dart';
import '../ui/sign_in_sheet.dart';

/// First launch only: three short slides. Skip and "Start exploring" both go
/// straight to Home; no city or account is asked for here.
class WelcomeScreen extends ConsumerStatefulWidget {
  const WelcomeScreen({super.key});

  @override
  ConsumerState<WelcomeScreen> createState() => _WelcomeScreenState();
}

class _WelcomeScreenState extends ConsumerState<WelcomeScreen> {
  static const _slides = [
    (
      'Find the photographer for your big day.',
      'Verified photographers across India for weddings, portraits, maternity, events and more.',
    ),
    (
      'Compare real work and prices.',
      'See full portfolios and starting prices side by side, then save your favourites.',
    ),
    (
      'Enquire in one tap.',
      'Share your date and budget. The photographer contacts you directly on call or WhatsApp.',
    ),
  ];

  int _step = 0;

  void _done() {
    ref.read(prefsProvider.notifier).finishOnboarding();
    context.go('/');
  }

  static Widget _pic(int n, int flex) => Expanded(
        flex: flex,
        child: ClipRRect(
          borderRadius: const BorderRadius.all(Radius.circular(22)),
          child: Image.asset('assets/home/welcome-$n.jpg', width: double.infinity, fit: BoxFit.cover),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final last = _step == _slides.length - 1;
    final (title, body) = _slides[_step];
    return Scaffold(
      body: SafeArea(
        child: LayoutBuilder(builder: (context, box) => Stack(children: [
          Column(children: [
            Expanded(
              child: ExcludeSemantics(
                child: ShaderMask(
                  blendMode: BlendMode.dstIn,
                  shaderCallback: (rect) => const LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    stops: [0.75, 1],
                    colors: [Colors.black, Colors.transparent],
                  ).createShader(rect),
                  child: Padding(
                    padding: const EdgeInsets.fromLTRB(16, 12, 16, 0),
                    child: Row(children: [
                      Expanded(child: Column(children: [_pic(1, 236), const SizedBox(height: 8), _pic(4, 138)])),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Column(children: [
                          const SizedBox(height: 32),
                          _pic(2, 150),
                          const SizedBox(height: 8),
                          _pic(3, 192),
                        ]),
                      ),
                    ]),
                  ),
                ),
              ),
            ),
            // Scrolls when a small phone or large text leaves too little room.
            ConstrainedBox(
              constraints: BoxConstraints(maxHeight: box.maxHeight * 0.8),
              child: SingleChildScrollView(
                padding: const EdgeInsets.fromLTRB(24, 8, 24, 10),
                child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(children: [
                  Image.asset('assets/brand/logo.png', width: 32, height: 32),
                  const SizedBox(width: 10),
                  Flexible(child: Text('Photographers4U', style: ts(16, C.heading, w600))),
                ]),
                const SizedBox(height: 16),
                // Room for two title and three body lines, so slides don't jump.
                ConstrainedBox(
                  constraints: const BoxConstraints(minHeight: 150),
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Semantics(
                      header: true,
                      child: Text(title, style: ts(28, C.heading, w700, 35).copyWith(letterSpacing: -0.6)),
                    ),
                    const SizedBox(height: 8),
                    Text(body, style: ts(15, C.body, FontWeight.w400, 23)),
                  ]),
                ),
                const SizedBox(height: 12),
                Semantics(
                  label: 'Step ${_step + 1} of ${_slides.length}',
                  child: Row(children: [
                    for (var i = 0; i < _slides.length; i++)
                      AnimatedContainer(
                        duration: const Duration(milliseconds: 200),
                        width: i == _step ? 22 : 6,
                        height: 6,
                        margin: const EdgeInsets.only(right: 6),
                        decoration: BoxDecoration(color: i == _step ? C.brand : C.inputBorder, borderRadius: R.pill),
                      ),
                  ]),
                ),
                const SizedBox(height: 14),
                Btn(
                  last ? 'Start exploring' : 'Next',
                  trailingIcon: Icons.arrow_forward_rounded,
                  onPressed: () => last ? _done() : setState(() => _step++),
                ),
                const SizedBox(height: 8),
                Center(
                  child: TextButton(
                    onPressed: () async {
                      if (await ensureSignedIn(context, ref) && mounted) _done();
                    },
                    child: Text.rich(TextSpan(
                      text: 'Already have an account? ',
                      style: ts(14, C.body),
                      children: [TextSpan(text: 'Sign in', style: ts(14, C.brand, w600))],
                    )),
                  ),
                ),
              ]),
              ),
            ),
          ]),
          Positioned(
            top: 10,
            right: 16,
            child: FilledButton(
              onPressed: _done,
              style: FilledButton.styleFrom(
                backgroundColor: Colors.white.withValues(alpha: 0.92),
                foregroundColor: C.heading,
                minimumSize: const Size(0, 40),
                shape: const StadiumBorder(),
                elevation: 2,
              ),
              child: const Text('Skip'),
            ),
          ),
        ])),
      ),
    );
  }
}
