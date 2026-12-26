import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/format.dart';

import '../data/photographer.dart';
import '../state/prefs.dart';
import '../state/saved.dart';
import '../state/session.dart';
import '../ui/heart_button.dart';
import '../ui/kit.dart';
import '../ui/photographer_card.dart';
import '../ui/sign_in_sheet.dart';
import '../ui/tab_shell.dart';

enum _Tab {
  saved('Saved'),
  viewed('Recently viewed'),
  enquired('Enquired');

  const _Tab(this.label);

  final String label;
}

/// "Saved" syncs with the website (needs sign-in); "Recently viewed" and
/// "Enquired" are kept on this phone.
class SavedScreen extends ConsumerStatefulWidget {
  const SavedScreen({super.key});

  @override
  ConsumerState<SavedScreen> createState() => _SavedScreenState();
}

class _SavedScreenState extends ConsumerState<SavedScreen> {
  _Tab _tab = _Tab.saved;

  Future<void> _refresh() => ref.read(savedCardsProvider.notifier).reload();

  @override
  Widget build(BuildContext context) {
    final prefs = ref.watch(prefsProvider);
    final session = ref.watch(sessionProvider);
    final signedIn = session.user != null;
    final cards = signedIn ? ref.watch(savedCardsProvider) : null;
    final savedIds = ref.watch(savedProvider);

    final rows = switch (_tab) {
      _Tab.saved => [
          for (final p in cards?.value ?? const <Photographer>[])
            if (savedIds.contains(p.id)) CardSnapshot.of(p),
        ],
      _Tab.viewed => prefs.viewed,
      _Tab.enquired => prefs.enquired,
    };
    final loading = _tab == _Tab.saved &&
        rows.isEmpty &&
        (session.loading || (cards != null && cards.isLoading));

    Widget list = ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: EdgeInsets.fromLTRB(20, 6, 20, tabBarSpace(context)),
      children: [
        if (loading)
          const Padding(padding: EdgeInsets.only(top: 40), child: Center(child: CircularProgressIndicator()))
        else if (rows.isEmpty)
          _empty(signedIn, failed: cards?.hasError ?? false)
        else
          for (final row in rows) _Row(row, enquired: _tab == _Tab.enquired),
      ],
    );
    if (_tab == _Tab.saved && signedIn) list = RefreshIndicator(onRefresh: _refresh, child: list);

    return Scaffold(
      body: Column(children: [
        TitleBand('Saved', bottom: _tabs()),
        Expanded(child: MediaQuery.removePadding(context: context, removeTop: true, child: list)),
      ]),
    );
  }

  Widget _tabs() => Container(
        width: double.infinity,
        margin: const EdgeInsets.only(top: 18),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.line))),
        child: SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 12),
          child: Row(children: [
            for (final t in _Tab.values)
              Semantics(
                button: true,
                selected: t == _tab,
                child: GestureDetector(
                  behavior: HitTestBehavior.opaque,
                  onTap: () => setState(() => _tab = t),
                  child: Container(
                    height: 46,
                    alignment: Alignment.center,
                    padding: const EdgeInsets.symmetric(horizontal: 15),
                    decoration: t == _tab
                        ? BoxDecoration(
                            color: Colors.white,
                            border: Border.all(color: C.line),
                            borderRadius: const BorderRadius.vertical(top: Radius.circular(14)),
                          )
                        : null,
                    child: Text(t.label, style: ts(14, t == _tab ? C.heading : C.slate, t == _tab ? w600 : w500)),
                  ),
                ),
              ),
          ]),
        ),
      );

  Widget _empty(bool signedIn, {required bool failed}) {
    void browse() => context.push('/results');
    final (IconData icon, String title, String body, String action, VoidCallback onTap) = switch (_tab) {
      _Tab.saved when !signedIn => (
          Icons.favorite_rounded,
          'Save photographers you like',
          'Sign in to keep a shortlist here and on the website.',
          'Sign in',
          () => ensureSignedIn(context, ref, reason: 'Sign in to see your saved photographers'),
        ),
      _Tab.saved when failed => (
          Icons.wifi_off_rounded,
          "Couldn't load saved",
          'Check your connection and try again.',
          'Retry',
          _refresh,
        ),
      _Tab.saved => (
          Icons.favorite_rounded,
          'Nothing saved yet',
          'Tap the heart on a photographer to save them here.',
          'Browse photographers',
          browse,
        ),
      _Tab.viewed => (
          Icons.visibility_outlined,
          'Nothing viewed yet',
          'Photographers you open show up here, so you can find them again.',
          'Browse photographers',
          browse,
        ),
      _Tab.enquired => (
          Icons.chat_outlined,
          'No enquiries yet',
          'Photographers you enquire with show up here, so you can follow up.',
          'Browse photographers',
          browse,
        ),
    };
    return Padding(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 56),
      child: Column(children: [
        SizedBox(
          width: 120,
          height: 100,
          child: Stack(alignment: Alignment.center, children: [
            const Icon(Icons.photo_camera_outlined, size: 64, color: C.slate),
            Positioned(
              right: 14,
              bottom: 8,
              child: Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: Colors.white,
                  shape: BoxShape.circle,
                  border: Border.all(color: C.brandSoft, width: 2),
                ),
                child: Icon(icon, size: 20, color: C.brand),
              ),
            ),
          ]),
        ),
        const SizedBox(height: 20),
        Text(title, textAlign: TextAlign.center, style: ts(22, C.heading, w700, 28)),
        const SizedBox(height: 6),
        Text(body, textAlign: TextAlign.center, style: ts(15, C.subtle, FontWeight.w400, 22)),
        const SizedBox(height: 22),
        Btn(action, expand: false, onPressed: onTap),
      ]),
    );
  }
}

class _Row extends StatelessWidget {
  const _Row(this.item, {required this.enquired});

  final CardSnapshot item;
  final bool enquired;

  @override
  Widget build(BuildContext context) {
    void open({bool enquire = false}) => context.push('/p/${item.slug}${enquire ? '?enquire=1' : ''}');
    final meta = enquired
        ? metaLine([item.shoot, item.eventDate])
        : metaLine([item.speciality, item.city, item.experience]);
    return InkWell(
      onTap: open,
      child: Container(
        padding: const EdgeInsets.symmetric(vertical: 14),
        decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: C.hairline))),
        child: Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
          NetImage(item.cover, width: 84, height: 84, radius: R.xxl),
          const SizedBox(width: 14),
          Expanded(
            child: Column(children: [
              Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Expanded(
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    Text(titleCase(item.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(16, C.heading, w600)),
                    Text(meta.isEmpty ? item.city ?? '' : meta, maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(13, C.body)),
                  ]),
                ),
                HeartButton(id: item.id, name: item.name, size: 22, disc: false, activeColor: C.brand),
              ]),
              Row(children: [
                Expanded(
                  child: enquired && item.sentAt != null
                      ? Text('Sent ${Fmt.day(Fmt.keyOf(item.sentAt!), style: DayStyle.short)}', style: ts(12, C.subtle))
                      : item.startingPrice == null
                          ? const SizedBox.shrink()
                          : Text.rich(
                              TextSpan(text: 'From ', style: ts(12, C.subtle), children: [
                                TextSpan(text: item.startingPrice, style: ts(14, C.heading, w600)),
                              ]),
                            ),
                ),
                OutlinedButton(
                  onPressed: () => open(enquire: !enquired),
                  style: OutlinedButton.styleFrom(
                    minimumSize: const Size(0, 36),
                    padding: const EdgeInsets.symmetric(horizontal: 14),
                    foregroundColor: C.brand,
                    side: const BorderSide(color: C.brand),
                    shape: const RoundedRectangleBorder(borderRadius: R.lg),
                    textStyle: ts(13, C.brand, w600).copyWith(fontFamily: 'Poppins'),
                  ),
                  child: Text(enquired ? 'View' : 'Enquire'),
                ),
              ]),
            ]),
          ),
        ]),
      ),
    );
  }
}
