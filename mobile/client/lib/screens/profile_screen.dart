import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:share_plus/share_plus.dart';

import '../data/client_api.dart';
import '../data/photographer.dart';
import '../links.dart';
import '../state/prefs.dart';
import '../state/session.dart';
import '../ui/heart_button.dart';
import '../ui/kit.dart';
import '../ui/sign_in_sheet.dart';
import 'enquiry_sheet.dart';

/// Reloads when the user signs in: that's when contact details appear.
final _profileProvider = FutureProvider.autoDispose.family<Photographer, String>((ref, slug) {
  ref.watch(userProvider.select((u) => u?.id));
  return ref.watch(clientApiProvider).photographer(slug);
}, retry: (_, _) => null);

/// Same main speciality, same city.
final _similarProvider =
    FutureProvider.autoDispose.family<List<Photographer>, ({String id, String? speciality, String? city})>(
  (ref, of) async {
    final page = await ref.watch(clientApiProvider).explore(
          ExploreFilters(specialities: [if (of.speciality case final s?) slugify(s)], city: of.city),
        );
    return page.photographers.where((p) => p.id != of.id).take(8).toList();
  },
  retry: (_, _) => null,
);

class ProfileScreen extends ConsumerStatefulWidget {
  const ProfileScreen({super.key, required this.slug, this.enquire = false});

  final String slug;

  /// Opens with the enquiry form ready (Saved tab's "Enquire").
  final bool enquire;

  @override
  ConsumerState<ProfileScreen> createState() => _ProfileScreenState();
}

class _ProfileScreenState extends ConsumerState<ProfileScreen> {
  static const _preview = 6;

  bool _allPhotos = false;
  bool _bioOpen = false;
  late bool _enquirePending = widget.enquire;
  bool _viewedLogged = false;

  void _back() => context.canPop() ? context.pop() : context.go('/');

  Future<void> _enquire(Photographer p) async {
    if (!await ensureSignedIn(context, ref, reason: 'Sign in to enquire with ${titleCase(p.name)}')) return;
    if (!mounted) return;
    final sent = await showEnquirySheet(context, p);
    if (sent == null || !mounted) return;
    ref.read(prefsProvider.notifier).addEnquired(p, shoot: sent.shoot, eventDate: sent.date);
    context.push('/sent', extra: sent);
  }

  Future<void> _call(Photographer p) async {
    if (ref.read(userProvider) == null) {
      // The profile reloads with the number once signed in.
      await ensureSignedIn(context, ref, reason: 'Sign in to call ${titleCase(p.name)}');
      return;
    }
    final phone = p.phone;
    if (phone == null) return;
    ref.read(clientApiProvider).logCall(p.id);
    await openLink(Uri(scheme: 'tel', path: phone.replaceAll(RegExp(r'\s'), '')), context: context, failed: "This phone can't make calls");
  }

  void _share(Photographer p) {
    final box = context.findRenderObject() as RenderBox?;
    SharePlus.instance.share(ShareParams(
      text: '${titleCase(p.name)} on Photographers4U\n${Links.profile(p.slug)}',
      // iPads anchor the share sheet to a spot on screen.
      sharePositionOrigin: box == null ? null : Rect.fromLTWH(box.size.width - 100, 60, 44, 44),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final value = ref.watch(_profileProvider(widget.slug));
    final p = value.value;
    if (p != null && !_viewedLogged) {
      _viewedLogged = true;
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (!mounted) return;
        ref.read(prefsProvider.notifier).addViewed(p);
        if (_enquirePending) {
          _enquirePending = false;
          _enquire(p);
        }
      });
    }

    final top = MediaQuery.paddingOf(context).top;
    return AnnotatedRegion<SystemUiOverlayStyle>(
      value: p == null ? SystemUiOverlayStyle.dark : SystemUiOverlayStyle.light,
      child: Scaffold(
        bottomNavigationBar: p == null ? null : _bottomBar(p),
        body: Stack(children: [
          if (p != null)
            _content(p)
          else if (value.hasError)
            Center(
              child: Column(mainAxisSize: MainAxisSize.min, spacing: 12, children: [
                Text("Couldn't load this profile.", style: ts(14, C.body)),
                Btn('Try again', style: BtnStyle.outline, height: 44, expand: false, onPressed: () => ref.invalidate(_profileProvider(widget.slug))),
              ]),
            )
          else
            const Center(child: CircularProgressIndicator()),
          Positioned(
            top: top + 8,
            left: 12,
            right: 12,
            child: Row(children: [
              RoundIcon(Icons.arrow_back_rounded, label: 'Back', onTap: _back),
              const Spacer(),
              if (p != null) ...[
                RoundIcon(Icons.share_outlined, label: 'Share', onTap: () => _share(p)),
                const SizedBox(width: 10),
                HeartButton(id: p.id, name: p.name, size: 22),
              ],
            ]),
          ),
        ]),
      ),
    );
  }

  Widget _bottomBar(Photographer p) {
    final signedIn = ref.watch(userProvider) != null;
    return Container(
      padding: EdgeInsets.fromLTRB(20, 12, 20, MediaQuery.viewPaddingOf(context).bottom + 10),
      decoration: const BoxDecoration(color: Colors.white, border: Border(top: BorderSide(color: C.line))),
      child: Row(children: [
        Expanded(
          child: p.startingPrice == null
              ? Text('Price on enquiry', style: ts(13, C.subtle))
              : Column(mainAxisSize: MainAxisSize.min, crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Text('Starting from', style: ts(11, C.subtle)),
                  Text(p.startingPrice!, style: ts(17, C.heading, w700)),
                ]),
        ),
        if (!signedIn || p.phone != null) ...[
          IconButton.outlined(
            tooltip: 'Call ${titleCase(p.name)}',
            onPressed: () => _call(p),
            icon: const Icon(Icons.phone_outlined, color: C.heading),
            style: IconButton.styleFrom(
              fixedSize: const Size.square(52),
              side: const BorderSide(color: C.line),
              shape: const RoundedRectangleBorder(borderRadius: R.xl),
            ),
          ),
          const SizedBox(width: 10),
        ],
        Btn('Enquire', icon: Icons.chat_outlined, expand: false, onPressed: () => _enquire(p)),
      ]),
    );
  }

  Widget _content(Photographer p) {
    final photos = p.uploads;
    final shown = _allPhotos ? photos : photos.take(_preview).toList();
    final priced = p.specialities.where((s) => s.startingPrice != null).toList();
    void view(int i) => Navigator.of(context, rootNavigator: true).push(
          MaterialPageRoute<void>(fullscreenDialog: true, builder: (_) => PhotoViewer(photos: photos, initial: i)),
        );

    return ListView(
      padding: const EdgeInsets.only(bottom: 28),
      children: [
        Stack(clipBehavior: Clip.none, children: [
          GestureDetector(
            onTap: photos.isEmpty ? null : () => view(0),
            child: Semantics(label: 'Open photos', child: NetImage(p.cover, width: double.infinity, height: 340)),
          ),
          // Keeps the clock and battery readable over bright photos.
          const Positioned(
            top: 0,
            left: 0,
            right: 0,
            height: 110,
            child: IgnorePointer(
              child: DecoratedBox(
                decoration: BoxDecoration(
                  gradient: LinearGradient(
                    begin: Alignment.topCenter,
                    end: Alignment.bottomCenter,
                    colors: [Color(0x800F172A), Color(0x000F172A)],
                  ),
                ),
              ),
            ),
          ),
          Positioned(
            left: 0,
            right: 0,
            bottom: 0,
            child: Container(
              height: 24,
              decoration: const BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.vertical(top: Radius.circular(24)),
              ),
            ),
          ),
          Positioned(
            left: 20,
            bottom: -20,
            child: Container(
              padding: const EdgeInsets.all(4),
              decoration: const BoxDecoration(color: Colors.white, borderRadius: BorderRadius.all(Radius.circular(20))),
              child: NetImage(p.avatar, width: 68, height: 68, radius: const BorderRadius.all(Radius.circular(16)), background: C.line),
            ),
          ),
        ]),
        Padding(
          padding: const EdgeInsets.fromLTRB(20, 32, 20, 0),
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Semantics(
              header: true,
              child: Text.rich(
                TextSpan(text: titleCase(p.name), children: [
                  if (p.verified)
                    const WidgetSpan(
                      alignment: PlaceholderAlignment.middle,
                      child: Padding(
                        padding: EdgeInsets.only(left: 8),
                        child: Icon(Icons.verified_rounded, size: 20, color: C.brand, semanticLabel: 'Verified'),
                      ),
                    ),
                ]),
                style: ts(24, C.heading, w700, 30).copyWith(letterSpacing: -0.3),
              ),
            ),
            const SizedBox(height: 4),
            Row(children: [
              const Icon(Icons.location_on_outlined, size: 15, color: C.body),
              const SizedBox(width: 4),
              Expanded(
                child: Text(
                  '${p.city == null ? 'India' : '${p.city}, India'}${p.verified ? ' · Verified by Photographers4U' : ''}',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: ts(14, C.body),
                ),
              ),
            ]),
            const SizedBox(height: 18),
            Container(
              decoration: BoxDecoration(border: Border.all(color: C.line), borderRadius: R.xl),
              child: IntrinsicHeight(
                child: Row(children: [
                  _stat(p.startingPrice ?? '—', 'Starting price'),
                  const VerticalDivider(width: 1),
                  _stat(p.experience ?? '—', 'Experience'),
                  const VerticalDivider(width: 1),
                  _stat('${photos.length}', photos.length == 1 ? 'Photo' : 'Photos'),
                ]),
              ),
            ),
            if (p.specialities.isNotEmpty) ...[
              const SizedBox(height: 14),
              Wrap(spacing: 8, runSpacing: 8, children: [
                for (final s in p.specialities)
                  Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 6),
                    decoration: const BoxDecoration(color: C.hairline, borderRadius: R.pill),
                    child: Text(titleCase(s.name), style: ts(13, C.slate)),
                  ),
              ]),
            ],
            const SizedBox(height: 16),
            if (photos.isEmpty)
              Text('No portfolio photos yet.', style: ts(14, C.subtle))
            else
              ClipRRect(
                borderRadius: R.xl,
                child: GridView.count(
                  crossAxisCount: 3,
                  mainAxisSpacing: 3,
                  crossAxisSpacing: 3,
                  shrinkWrap: true,
                  padding: EdgeInsets.zero,
                  physics: const NeverScrollableScrollPhysics(),
                  children: [
                    for (final (i, url) in shown.indexed)
                      Semantics(
                        button: true,
                        label: 'Photo ${i + 1} of ${photos.length}',
                        child: GestureDetector(
                          onTap: () => view(i),
                          child: LayoutBuilder(
                            builder: (_, box) => NetImage(url, width: box.maxWidth, height: box.maxHeight, background: C.line),
                          ),
                        ),
                      ),
                  ],
                ),
              ),
            if (photos.length > _preview) ...[
              const SizedBox(height: 12),
              Btn(
                _allPhotos ? 'Show fewer' : 'See all ${photos.length} photos',
                style: BtnStyle.outline,
                height: 44,
                fontSize: 14,
                onPressed: () => setState(() => _allPhotos = !_allPhotos),
              ),
            ],
            if (priced.isNotEmpty) ...[
              const SizedBox(height: 28),
              Text('Services & prices', style: ts(18, C.heading, w600)),
              const SizedBox(height: 12),
              Container(
                decoration: BoxDecoration(border: Border.all(color: C.line), borderRadius: R.xl),
                child: Column(children: [
                  for (final (i, s) in priced.indexed) ...[
                    if (i > 0) const Divider(color: C.hairline),
                    Padding(
                      padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
                      child: Row(children: [
                        Expanded(child: Text(titleCase(s.name), style: ts(15, C.heading, w500))),
                        Column(crossAxisAlignment: CrossAxisAlignment.end, children: [
                          Text('from', style: ts(11, C.subtle)),
                          Text(Fmt.inr(s.startingPrice), style: ts(15, C.heading, w600)),
                        ]),
                      ]),
                    ),
                  ],
                ]),
              ),
              const SizedBox(height: 8),
              Text(
                'Final price depends on date, hours and location. Ask in your enquiry.',
                style: ts(12, C.subtle, FontWeight.w400, 18),
              ),
            ],
            if (p.bio case final bio?) ...[
              const SizedBox(height: 28),
              Text('About', style: ts(18, C.heading, w600)),
              const SizedBox(height: 10),
              Text(
                bio,
                maxLines: _bioOpen ? null : 4,
                overflow: _bioOpen ? null : TextOverflow.ellipsis,
                style: ts(15, C.slate, FontWeight.w400, 24),
              ),
              if (bio.length > 180)
                TextButton(
                  onPressed: () => setState(() => _bioOpen = !_bioOpen),
                  style: TextButton.styleFrom(padding: EdgeInsets.zero),
                  child: Text(_bioOpen ? 'Show less' : 'Read more'),
                ),
            ],
          ]),
        ),
        _Similar(p),
      ],
    );
  }

  static Widget _stat(String value, String label) => Expanded(
        child: Padding(
          padding: const EdgeInsets.symmetric(vertical: 12, horizontal: 6),
          child: Column(children: [
            FittedBox(child: Text(value, style: ts(16, C.heading, w700))),
            FittedBox(child: Text(label, style: ts(12, C.subtle))),
          ]),
        ),
      );
}

class _Similar extends ConsumerWidget {
  const _Similar(this.p);

  final Photographer p;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final items = ref.watch(_similarProvider((id: p.id, speciality: p.speciality, city: p.city))).value;
    if (items == null || items.isEmpty) return const SizedBox.shrink();
    final kind = p.speciality == null ? '' : '${p.speciality!.toLowerCase()} ';
    return Padding(
      padding: const EdgeInsets.only(top: 28),
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Padding(
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Text('More ${kind}photographers${p.city == null ? '' : ' in ${p.city}'}', style: ts(18, C.heading, w600)),
        ),
        const SizedBox(height: 12),
        SingleChildScrollView(
          scrollDirection: Axis.horizontal,
          padding: const EdgeInsets.symmetric(horizontal: 20),
          child: Row(crossAxisAlignment: CrossAxisAlignment.start, spacing: 10, children: [
            for (final s in items)
              GestureDetector(
                behavior: HitTestBehavior.opaque,
                onTap: () => context.push('/p/${s.slug}'),
                child: SizedBox(
                  width: 150,
                  child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                    NetImage(s.cover, width: 150, height: 112, radius: R.xl, background: C.line),
                    const SizedBox(height: 6),
                    Text(titleCase(s.name), maxLines: 1, overflow: TextOverflow.ellipsis, style: ts(14, C.heading, w500)),
                    if (s.startingPrice != null) Text('From ${s.startingPrice}', style: ts(12, C.subtle)),
                  ]),
                ),
              ),
          ]),
        ),
      ]),
    );
  }
}

/// Full-screen photos: swipe between, pinch to zoom.
class PhotoViewer extends StatefulWidget {
  const PhotoViewer({super.key, required this.photos, required this.initial});

  final List<String> photos;
  final int initial;

  @override
  State<PhotoViewer> createState() => _PhotoViewerState();
}

class _PhotoViewerState extends State<PhotoViewer> {
  late final _pages = PageController(initialPage: widget.initial);
  late int _index = widget.initial;

  @override
  void dispose() {
    _pages.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => AnnotatedRegion<SystemUiOverlayStyle>(
        value: SystemUiOverlayStyle.light,
        child: Scaffold(
          backgroundColor: Colors.black,
          body: Stack(children: [
            PageView.builder(
              controller: _pages,
              itemCount: widget.photos.length,
              onPageChanged: (i) => setState(() => _index = i),
              itemBuilder: (_, i) => InteractiveViewer(
                maxScale: 4,
                child: SizedBox.expand(
                  child: NetImage(widget.photos[i], fit: BoxFit.contain, background: Colors.black),
                ),
              ),
            ),
            SafeArea(
              child: Padding(
                padding: const EdgeInsets.all(8),
                child: Row(mainAxisAlignment: MainAxisAlignment.spaceBetween, children: [
                  Padding(
                    padding: const EdgeInsets.only(left: 12),
                    child: Text('${_index + 1} / ${widget.photos.length}', style: ts(14, Colors.white, w500)),
                  ),
                  IconButton(
                    tooltip: 'Close photos',
                    onPressed: () => Navigator.of(context).pop(),
                    icon: const Icon(Icons.close_rounded, color: Colors.white),
                    style: IconButton.styleFrom(backgroundColor: Colors.white24),
                  ),
                ]),
              ),
            ),
          ]),
        ),
      );
}
