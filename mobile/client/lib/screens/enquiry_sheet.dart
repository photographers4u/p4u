import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/tokens.dart';

import '../data/catalog.dart';
import '../data/client_api.dart';
import '../data/photographer.dart';
import '../state/session.dart';
import '../ui/kit.dart';

/// What was sent, for the confirmation screen.
typedef EnquirySummary = ({
  String name,
  String phone,
  String? shoot,
  String? date,
  String? budget,
  String? category,
});

Future<EnquirySummary?> showEnquirySheet(BuildContext context, Photographer p) =>
    showModalBottomSheet<EnquirySummary>(
      context: context,
      useRootNavigator: true,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => EnquirySheet(p),
    );

/// The user is already signed in, so name and number come from the account
/// and the form asks only about the shoot.
class EnquirySheet extends ConsumerStatefulWidget {
  const EnquirySheet(this.photographer, {super.key});

  final Photographer photographer;

  @override
  ConsumerState<EnquirySheet> createState() => _EnquirySheetState();
}

class _EnquirySheetState extends ConsumerState<EnquirySheet> {
  late final AuthUser? _user = ref.read(userProvider);
  late final _name = TextEditingController(text: _user?.hasRealName ?? false ? _user!.name : '');
  late final _phone = TextEditingController(text: _user?.phoneNumber ?? '');
  final _venue = TextEditingController();
  final _message = TextEditingController();

  late bool _editing = _name.text.isEmpty || _phone.text.isEmpty;
  late String? _shoot = guessShoot(widget.photographer.speciality);
  String? _date;
  bool _notFixed = false;
  bool _calendar = false;
  String? _budget;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    for (final c in [_name, _phone, _venue, _message]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _send() async {
    final p = widget.photographer;
    final digits = _phone.text.replaceAll(RegExp(r'\D'), '');
    if (_name.text.trim().length < 2 || digits.length < 10) {
      setState(() {
        _editing = true;
        _error = 'Add your name and a 10-digit number so they can reach you.';
      });
      return;
    }
    final phone = PhoneNumber.normalize(_phone.text) ?? (digits.length == 10 ? '+91$digits' : '+$digits');
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(clientApiProvider).enquire(
            p.id,
            name: _name.text,
            phone: phone,
            shootType: _shoot,
            eventDate: _date,
            venue: _venue.text,
            // Budget is a range, which the API's single amount can't hold.
            message: [
              if (_budget != null) 'Budget: $_budget',
              if (_notFixed) 'Date not fixed yet.',
              if (_message.text.trim().isNotEmpty) _message.text.trim(),
            ].join('\n'),
          );
      if (!mounted) return;
      HapticFeedback.mediumImpact();
      Navigator.of(context).pop((
        name: titleCase(p.name),
        phone: Fmt.phone(phone),
        shoot: shootTypes.where((s) => s.$2 == _shoot).firstOrNull?.$1,
        date: _date != null ? Fmt.day(_date) : (_notFixed ? 'Not fixed' : null),
        budget: _budget,
        category: p.speciality == null ? null : slugify(p.speciality!),
      ));
    } on ApiException catch (e) {
      if (!mounted) return;
      setState(() => _error = e.status == 429
          ? 'Too many enquiries just now. Please try again in a minute.'
          : e.isOffline
              ? 'Could not send. Check your connection and try again.'
              : e.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  static Widget _heading(String text, {bool optional = false}) => Padding(
        padding: const EdgeInsets.only(top: 18, bottom: 10),
        child: Text.rich(
          TextSpan(text: text, children: [if (optional) TextSpan(text: ' (optional)', style: ts(13, C.subtle))]),
          style: ts(15, C.heading, w600),
        ),
      );

  @override
  Widget build(BuildContext context) {
    final p = widget.photographer;
    final now = DateTime.now();
    final today = DateTime(now.year, now.month, now.day);
    return Padding(
      padding: EdgeInsets.only(bottom: MediaQuery.viewInsetsOf(context).bottom),
      child: Column(children: [
        Padding(
          padding: const EdgeInsets.only(left: 20, right: 8),
          child: Row(children: [
            NetImage(p.avatar, width: 40, height: 40, radius: const BorderRadius.all(Radius.circular(12)), background: C.line),
            const SizedBox(width: 12),
            Expanded(
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Text('Enquiry to', style: ts(12, C.subtle)),
                Text(titleCase(p.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(17, C.heading, w600, 22)),
              ]),
            ),
            IconButton(tooltip: 'Close', onPressed: () => Navigator.of(context).pop(), icon: const Icon(Icons.close_rounded, color: C.body)),
          ]),
        ),
        Expanded(
          child: ListView(
            keyboardDismissBehavior: ScrollViewKeyboardDismissBehavior.onDrag,
            padding: const EdgeInsets.fromLTRB(20, 12, 20, 20),
            children: [
              Container(
                padding: const EdgeInsets.all(12),
                decoration: const BoxDecoration(color: AppColors.surface, borderRadius: R.lg),
                child: _editing
                    ? Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                        Text('Your name', style: ts(13, C.slate, w500)),
                        const SizedBox(height: 6),
                        TextField(
                          key: const Key('enquiry-name'),
                          controller: _name,
                          textCapitalization: TextCapitalization.words,
                          maxLength: 80,
                          style: ts(15),
                          decoration: field('Full name'),
                        ),
                        const SizedBox(height: 12),
                        Text('Phone / WhatsApp', style: ts(13, C.slate, w500)),
                        const SizedBox(height: 6),
                        TextField(
                          controller: _phone,
                          keyboardType: TextInputType.phone,
                          inputFormatters: [
                            FilteringTextInputFormatter.allow(RegExp(r'[\d+]')),
                            LengthLimitingTextInputFormatter(14),
                          ],
                          style: ts(15),
                          decoration: field('98765 43210'),
                        ),
                      ])
                    : Row(children: [
                        const Icon(Icons.account_circle_outlined, size: 18, color: C.subtle),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Text.rich(
                            TextSpan(text: 'Sending as ', children: [
                              TextSpan(text: _name.text, style: ts(13, C.heading, w600)),
                              TextSpan(text: ' · ${Fmt.phone(_phone.text)}'),
                            ]),
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: ts(13, C.slate),
                          ),
                        ),
                        InkWell(
                          onTap: () => setState(() => _editing = true),
                          child: Padding(
                            padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 6),
                            child: Text('Edit', style: ts(13, C.brand, w600)),
                          ),
                        ),
                      ]),
              ),
              _heading('What are you shooting?'),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final (label, value) in shootTypes)
                  PillChip(label, brand: true, selected: _shoot == value, onTap: () => setState(() => _shoot = _shoot == value ? null : value)),
              ]),
              _heading('When is it?'),
              Row(children: [
                Expanded(
                  child: Material(
                    color: Colors.white,
                    shape: RoundedRectangleBorder(
                      borderRadius: R.lg,
                      side: BorderSide(color: _calendar ? C.brand : C.inputBorder, width: _calendar ? 1.5 : 1),
                    ),
                    clipBehavior: Clip.antiAlias,
                    child: InkWell(
                      onTap: () {
                        FocusScope.of(context).unfocus();
                        setState(() {
                          _calendar = !_calendar;
                          _notFixed = false;
                        });
                      },
                      child: Container(
                        height: 48,
                        padding: const EdgeInsets.symmetric(horizontal: 12),
                        child: Row(spacing: 10, children: [
                          const Icon(Icons.calendar_today_outlined, size: 18, color: C.subtle),
                          Flexible(
                            child: Text(
                              _date == null ? 'Pick a date' : Fmt.day(_date),
                              maxLines: 1,
                              overflow: TextOverflow.ellipsis,
                              style: ts(15, _date == null ? C.muted : C.heading),
                            ),
                          ),
                        ]),
                      ),
                    ),
                  ),
                ),
                const SizedBox(width: 8),
                PillChip(
                  'Not fixed',
                  brand: true,
                  height: 48,
                  radius: R.lg,
                  selected: _notFixed,
                  onTap: () => setState(() {
                    _notFixed = !_notFixed;
                    _date = null;
                    _calendar = false;
                  }),
                ),
              ]),
              if (_calendar)
                CalendarDatePicker(
                  initialDate: _date == null ? null : Fmt.dateOfKey(_date!),
                  currentDate: today,
                  firstDate: today,
                  lastDate: DateTime(today.year + 3, 12, 31),
                  onDateChanged: (d) => setState(() {
                    _date = Fmt.keyOf(d);
                    _calendar = false;
                  }),
                ),
              _heading('Where?', optional: true),
              TextField(
                controller: _venue,
                maxLength: 200,
                style: ts(15),
                decoration: field('Venue or area, e.g. Koregaon Park'),
              ),
              _heading('Budget', optional: true),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final b in budgets)
                  PillChip(b, brand: true, selected: _budget == b, onTap: () => setState(() => _budget = _budget == b ? null : b)),
              ]),
              _heading('Anything else?', optional: true),
              TextField(
                key: const Key('enquiry-message'),
                controller: _message,
                maxLength: 1200,
                minLines: 3,
                maxLines: 6,
                textCapitalization: TextCapitalization.sentences,
                style: ts(15),
                decoration: field('Number of events, hours, the look you like…'),
              ),
            ],
          ),
        ),
        Container(
          padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.viewPaddingOf(context).bottom + 12),
          decoration: const BoxDecoration(border: Border(top: BorderSide(color: C.line))),
          child: Column(children: [
            if (_error != null)
              Padding(
                padding: const EdgeInsets.only(bottom: 8),
                child: Semantics(liveRegion: true, child: Text(_error!, style: ts(13, C.danger))),
              ),
            Btn('Send enquiry', onPressed: _send, busy: _busy),
            const SizedBox(height: 8),
            Text('Your details go only to ${titleCase(p.name)}.', maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(12, C.subtle)),
          ]),
        ),
      ]),
    );
  }
}
