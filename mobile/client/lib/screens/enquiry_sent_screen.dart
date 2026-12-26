import 'package:flutter/material.dart';
import 'package:go_router/go_router.dart';

import '../ui/kit.dart';
import 'enquiry_sheet.dart';

/// What was sent, what happens next, and a nudge to compare a couple more.
class EnquirySentScreen extends StatelessWidget {
  const EnquirySentScreen(this.sent, {super.key});

  final EnquirySummary sent;

  @override
  Widget build(BuildContext context) {
    final facts = [
      if (sent.shoot case final v?) ('Shoot', v),
      if (sent.date case final v?) ('Date', v),
      if (sent.budget case final v?) ('Budget', v),
    ];
    final steps = [
      '${sent.name} sees your enquiry right away.',
      'They reach out by call or WhatsApp to talk dates and packages.',
      'Tip: enquire with two or three photographers to compare quotes.',
    ];
    return Scaffold(
      body: SafeArea(
        child: Column(children: [
          Expanded(
            child: ListView(padding: const EdgeInsets.fromLTRB(24, 48, 24, 24), children: [
              const Align(
                alignment: Alignment.centerLeft,
                child: CircleAvatar(
                  radius: 32,
                  backgroundColor: C.successSoft,
                  child: Icon(Icons.check_rounded, size: 32, color: C.success),
                ),
              ),
              const SizedBox(height: 20),
              Semantics(header: true, child: Text('Enquiry sent to ${sent.name}', style: ts(26, C.heading, w700, 32))),
              const SizedBox(height: 8),
              Text.rich(
                TextSpan(text: 'They have your details and will contact you on ', children: [
                  TextSpan(text: sent.phone, style: ts(15, C.heading, w600)),
                  const TextSpan(text: '.'),
                ]),
                style: ts(15, C.body, FontWeight.w400, 23),
              ),
              if (facts.isNotEmpty)
                Container(
                  margin: const EdgeInsets.only(top: 20),
                  padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
                  decoration: BoxDecoration(border: Border.all(color: C.line), borderRadius: R.xl),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    for (final (label, value) in facts)
                      Expanded(
                        child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                          Text(label, style: ts(12, C.subtle)),
                          Text(value, style: ts(14, C.heading, w600)),
                        ]),
                      ),
                  ]),
                ),
              const SizedBox(height: 28),
              Text('What happens next', style: ts(16, C.heading, w600)),
              for (final (i, step) in steps.indexed)
                Padding(
                  padding: const EdgeInsets.only(top: 14),
                  child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    CircleAvatar(
                      radius: 13,
                      backgroundColor: C.brandSoft,
                      child: Text('${i + 1}', style: ts(13, C.brand, w600)),
                    ),
                    const SizedBox(width: 12),
                    Expanded(child: Text(step, style: ts(14, C.slate, FontWeight.w400, 21))),
                  ]),
                ),
            ]),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(24, 0, 24, 10),
            child: Column(spacing: 10, children: [
              Btn(
                'See similar photographers',
                onPressed: () => context.pushReplacement(
                  sent.category == null ? '/results' : '/results?category=${sent.category}',
                ),
              ),
              Btn('Back to profile', style: BtnStyle.outline, onPressed: () => context.pop()),
            ]),
          ),
        ]),
      ),
    );
  }
}
