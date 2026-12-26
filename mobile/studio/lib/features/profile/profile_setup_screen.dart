import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/session.dart';
import 'profile_screen.dart' show emailValidator;
import 'profile_shared.dart';

/// GET /photographer/onboarding (works before a listing exists) and the
/// speciality list.
final _setupProvider = FutureProvider.autoDispose<(Json, List<Json>)>((ref) async {
  final api = ref.watch(apiProvider);
  final results = await Future.wait([api.get('/photographer/onboarding'), api.get('/specialities')]);
  return (results[0], results[1].list('specialities'));
});

const _steps = [
  ('Profile details', 'Tell clients how you want to be seen.'),
  ('Avatar', 'The profile image clients will recognize first.'),
  ('Specialities', 'Pick the services you offer, then add a starting price for each one.'),
  ('Review photos', 'Upload 4 strong samples if you can; 1 is enough to continue.'),
  ('Contact details', 'When the rest of your portfolio is ready, save these details to submit for review.'),
];

/// "List on Photographers4U": the web's CreatePhotographerForm, five steps
/// saved one at a time with PATCH /photographer/onboarding.
class ProfileSetupScreen extends ConsumerWidget {
  const ProfileSetupScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(_setupProvider);
    if (data.hasValue && !ListingStatus(data.requireValue.$1).isDraft) return const _AlreadyListed();
    return switch (data) {
      AsyncData(:final value) => _SetupFlow(
          key: ValueKey(value.$1.hashCode),
          initial: value.$1,
          specialities: value.$2,
        ),
      _ => AppPage(
          title: 'Get listed',
          onRefresh: () async => ref.invalidate(_setupProvider),
          slivers: asyncSlivers(data, onRetry: () => ref.invalidate(_setupProvider), (_) => const []),
        ),
    };
  }
}

/// Submitted or live already (e.g. from the website): the profile page owns it.
/// Reads the account again first, so the router knows about the listing.
class _AlreadyListed extends ConsumerStatefulWidget {
  const _AlreadyListed();

  @override
  ConsumerState<_AlreadyListed> createState() => _AlreadyListedState();
}

class _AlreadyListedState extends ConsumerState<_AlreadyListed> {
  @override
  void initState() {
    super.initState();
    WidgetsBinding.instance.addPostFrameCallback((_) async {
      ref.invalidate(profileProvider);
      await ref.read(sessionProvider.notifier).refresh();
      if (mounted) context.go('/profile');
    });
  }

  @override
  Widget build(BuildContext context) => const AppPage(title: 'P4U profile', slivers: [SkeletonSliver()]);
}

class _SetupFlow extends ConsumerStatefulWidget {
  const _SetupFlow({super.key, required this.initial, required this.specialities});

  final Json initial;
  final List<Json> specialities;

  @override
  ConsumerState<_SetupFlow> createState() => _SetupFlowState();
}

class _SetupFlowState extends ConsumerState<_SetupFlow> {
  final _name = TextEditingController();
  final _bio = TextEditingController();
  final _phone = TextEditingController();
  final _email = TextEditingController();
  String? _city;
  String? _exp;
  String? _avatar;
  bool _isPublic = false;
  bool _emailVerified = false;
  final Set<String> _selected = {};
  final Map<String, TextEditingController> _prices = {};
  List<Json> _uploads = [];
  int _step = 1;
  bool _saving = false;
  bool _avatarUploading = false;
  String? _error;
  late final UploadQueue _queue;

  UploadQueue _newQueue() => UploadQueue(ref.read(apiProvider), onUploaded: (upload) {
    if (mounted) setState(() => _uploads = [..._uploads, upload]);
  })
    ..addListener(_rebuild);

  void _rebuild() {
    if (mounted) setState(() {});
  }

  @override
  void initState() {
    super.initState();
    _queue = _newQueue();
    for (final s in widget.specialities) {
      _prices[s.str('id')] = TextEditingController()..addListener(_rebuild);
    }
    for (final c in [_name, _bio, _phone, _email]) {
      c.addListener(_rebuild);
    }
    _apply(widget.initial);
    _step = _firstIncomplete();
  }

  /// toFormValues(): onboarding state -> fields.
  void _apply(Json state) {
    final me = ref.read(meProvider);
    final contact = state.objOrNull('contact');
    _name.text = state.str('name');
    _bio.text = state.str('bio');
    _city = state.strOrNull('locationCity');
    _exp = state.strOrNull('experienceYears');
    _avatar = state.strOrNull('avatar');
    _phone.text = contact?.strOrNull('phone') ?? Fmt.phone(me.phoneNumber);
    _email.text = contact?.strOrNull('email') ?? me.email ?? '';
    _isPublic = contact?.flag('isPublic') ?? false;
    _emailVerified = contact?.flag('emailVerified') ?? false;
    _selected
      ..clear()
      ..addAll(state.list('specialities').map((s) => s.str('specialityId')).where(_prices.containsKey));
    for (final s in state.list('specialities')) {
      _prices[s.str('specialityId')]?.text = s.integer('startingPrice').toString();
    }
    _uploads = state.list('uploads');
  }

  @override
  void dispose() {
    _queue
      ..removeListener(_rebuild)
      ..dispose();
    for (final c in [_name, _bio, _phone, _email, ..._prices.values]) {
      c.dispose();
    }
    super.dispose();
  }

  // --- step payloads (buildStepPayload) and completeness (zod) -------------

  Json _payload(int step) => switch (step) {
        1 => {
            'step': 1,
            'name': _name.text.trim(),
            if (_bio.text.trim().isNotEmpty) 'bio': _bio.text.trim(),
            'locationCity': _city,
            'experienceYears': _exp,
          },
        2 => {'step': 2, 'avatar': _avatar},
        3 => {
            'step': 3,
            'specialities': [
              for (final s in widget.specialities)
                if (_selected.contains(s.str('id')))
                  {'specialityId': s.str('id'), 'startingPrice': int.tryParse(_prices[s.str('id')]!.text.trim())},
            ],
          },
        4 => {'step': 4, 'uploads': [for (final u in _uploads) u.str('id')]},
        _ => {
            'step': 5,
            'contact': {'phone': _phone.text.trim(), 'email': _email.text.trim().toLowerCase(), 'isPublic': _isPublic},
          },
      };

  bool _complete(int step) => switch (step) {
        1 => _name.text.trim().isNotEmpty && _bio.text.trim().length <= 1000 && _city != null && _exp != null,
        2 => (_avatar ?? '').isNotEmpty,
        3 => _selected.isNotEmpty && _selected.every((id) => (int.tryParse(_prices[id]?.text.trim() ?? '') ?? -1) >= 0),
        4 => _uploads.length >= reviewPhotoMinimum,
        _ => _phone.text.trim().isNotEmpty && emailValidator(_email.text) == null,
      };

  int _firstIncomplete() {
    for (var s = 1; s <= 5; s++) {
      if (!_complete(s)) return s;
    }
    return 5;
  }

  Future<void> _save() async {
    if (_saving || !_complete(_step)) return;
    FocusScope.of(context).unfocus();
    final step = _step;
    setState(() {
      _saving = true;
      _error = null;
    });
    try {
      final next = await ref.read(apiProvider).patch('/photographer/onboarding', _payload(step));
      final status = ListingStatus(next);
      if (!mounted) return;
      HapticFeedback.lightImpact();
      if (status.isSubmitted || status.isApproved) {
        toast(context, step == 5 ? 'Submitted for review.' : 'Changes saved.');
        ref.invalidate(profileProvider);
        await ref.read(sessionProvider.notifier).refresh();
        if (mounted) context.go('/profile');
        return;
      }
      setState(() {
        _apply(next);
        _step = _firstIncomplete();
        _saving = false;
      });
      // No toast: it would cover the next step's button.
      // The first save creates the listing: refresh the nav.
      if (step == 1) await ref.read(sessionProvider.notifier).refresh();
    } catch (error) {
      if (mounted) {
        setState(() {
          _saving = false;
          _error = ApiException.from(error).message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final meta = _steps[_step - 1];
    final busy = _saving || _avatarUploading || (_step == 4 && _queue.busy);
    return AppPage(
      title: 'Get listed',
      header: PinnedBar(
        height: 36,
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: Space.page),
          child: Row(children: [
            Text('Step $_step of 5', style: theme.textTheme.labelMedium),
            const SizedBox(width: Space.md),
            Expanded(child: ProgressLine(value: _step / 5, color: theme.colorScheme.primary)),
          ]),
        ),
      ),
      bottomBar: SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(Space.page, Space.sm, Space.page, Space.sm),
          child: Row(children: [
            if (_step > 1)
              TextButton(onPressed: busy ? null : () => setState(() => _step -= 1), child: const Text('Back')),
            const Spacer(),
            FilledButton(
              onPressed: busy || !_complete(_step) ? null : _save,
              child: _saving
                  ? const SizedBox.square(dimension: 20, child: CircularProgressIndicator(strokeWidth: 2.4, color: Colors.white))
                  : Text(_step == 5 ? 'Submit for review' : 'Save and continue'),
            ),
          ]),
        ),
      ),
      slivers: [
        PageSliver(
          top: Space.md,
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Text(meta.$1, style: theme.textTheme.titleLarge),
            const SizedBox(height: 4),
            Text(meta.$2, style: theme.textTheme.bodySmall),
            if (_error != null) ...[
              const SizedBox(height: Space.md),
              StatusBanner(tone: Tone.danger, title: _error!),
            ],
            const SizedBox(height: Space.lg),
          ]),
        ),
        ...switch (_step) {
          1 => [PageSliver(child: _profileStep())],
          2 => [PageSliver(child: _avatarStep())],
          3 => [PageSliver(child: _specialitiesStep())],
          4 => _photosStep(),
          _ => [PageSliver(child: _contactStep())],
        },
      ],
    );
  }

  Widget _profileStep() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        AppTextField(controller: _name, label: 'Name', required: true, capitalization: TextCapitalization.words, hint: 'Aarav Patel'),
        const FieldGap(),
        AppTextField(
          controller: _bio,
          label: 'Bio (optional)',
          maxLines: 5,
          hint: 'Tell clients what kind of work you do and what makes your approach special.',
        ),
        if (_bio.text.trim().length > 1000)
          const Padding(
            padding: EdgeInsets.only(top: 4),
            child: Text('Bio must be at most 1000 characters', style: TextStyle(color: AppColors.danger, fontSize: 12)),
          ),
        const FieldGap(),
        LabelDropdown(label: 'Experience years', labels: experienceLabels, value: _exp, onChanged: (v) => setState(() => _exp = v)),
        const FieldGap(),
        LabelDropdown(label: 'City', labels: cityLabels, value: _city, onChanged: (v) => setState(() => _city = v)),
      ]);

  Future<void> _pickAvatar() async {
    final file = await pickOnePhoto();
    if (file == null || !mounted) return;
    setState(() => _avatarUploading = true);
    await runAction(context, () async {
      final url = await uploadImage(ref.read(apiProvider), file, 'photographerAvatar');
      if (mounted) setState(() => _avatar = url);
    });
    if (mounted) setState(() => _avatarUploading = false);
  }

  Widget _avatarStep() => SectionCard(
        child: Column(children: [
          Stack(alignment: Alignment.center, children: [
            Avatar(name: _name.text.isEmpty ? 'P' : _name.text, imageUrl: _avatar, size: 120),
            if (_avatarUploading) const SizedBox.square(dimension: 120, child: CircularProgressIndicator(strokeWidth: 2)),
          ]),
          const SizedBox(height: Space.md),
          Text('Upload a clear photo of yourself so clients can recognize your profile easily.',
              textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: Space.md),
          Wrap(spacing: Space.sm, alignment: WrapAlignment.center, children: [
            FilledButton.tonalIcon(
              onPressed: _avatarUploading ? null : _pickAvatar,
              icon: const Icon(Icons.photo_camera_outlined),
              label: Text(_avatar == null ? 'Upload avatar' : 'Change avatar'),
            ),
            if (_avatar != null)
              TextButton(onPressed: _avatarUploading ? null : () => setState(() => _avatar = null), child: const Text('Remove avatar')),
          ]),
          const SizedBox(height: Space.xs),
          Text('PNG, JPG, WEBP, GIF. Up to 8 MB.', style: Theme.of(context).textTheme.bodySmall),
        ]),
      );

  Widget _specialitiesStep() {
    final theme = Theme.of(context);
    final selected = widget.specialities.where((s) => _selected.contains(s.str('id'))).toList();
    return Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
      Wrap(spacing: Space.sm, runSpacing: Space.sm, children: [
        for (final s in widget.specialities)
          FilterChip(
            label: Text(s.str('name')),
            selected: _selected.contains(s.str('id')),
            onSelected: _saving
                ? null
                : (on) => setState(() => on ? _selected.add(s.str('id')) : _selected.remove(s.str('id'))),
          ),
      ]),
      const SizedBox(height: Space.md),
      Text(
        _selected.isEmpty
            ? 'Select at least one speciality to unlock the pricing table.'
            : '${_selected.length} selected. Add a starting price for each one below.',
        style: theme.textTheme.bodySmall,
      ),
      const SizedBox(height: Space.md),
      if (selected.isEmpty)
        SectionCard(
          child: Text("Pick one or more specialities above, then we'll open the pricing table here.",
              style: theme.textTheme.bodySmall),
        )
      else
        SectionCard(
          child: Column(children: [
            for (final s in selected)
              Padding(
                padding: const EdgeInsets.symmetric(vertical: 6),
                child: Row(children: [
                  Expanded(child: Text(s.str('name'), style: const TextStyle(fontWeight: FontWeight.w500))),
                  SizedBox(width: 150, child: AppTextField.money(_prices[s.str('id')]!, 'Starting price')),
                ]),
              ),
          ]),
        ),
    ]);
  }

  Future<void> _addPhotos() async {
    final files = await pickPhotos();
    if (files.isNotEmpty) _queue.addAll(files);
  }

  Future<void> _deleteUpload(Json upload, int index) async {
    final ok = await deleteUpload(context, ref.read(apiProvider), upload.str('id'), label: 'Review photo ${index + 1}');
    if (ok && mounted) setState(() => _uploads = [..._uploads]..removeWhere((u) => u.str('id') == upload.str('id')));
  }

  List<Widget> _photosStep() {
    final theme = Theme.of(context);
    final count = _uploads.length;
    final remainingMin = (reviewPhotoMinimum - count).clamp(0, 99);
    final remainingRec = (reviewPhotoRecommended - count).clamp(0, 99);
    String plural(int n) => n == 1 ? 'photo' : 'photos';
    final message = count < reviewPhotoMinimum
        ? 'Add $remainingMin more ${plural(remainingMin)} to continue.'
        : remainingRec > 0
            ? 'You can continue now, or add $remainingRec more ${plural(remainingRec)} for a stronger review set.'
            : 'Great. Your recommended review set is ready.';
    final tone = count < reviewPhotoMinimum ? Tone.warning : (remainingRec > 0 ? Tone.neutral : Tone.success);
    return [
      PageSliver(
        child: SectionCard(
          child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
            Row(children: [
              Expanded(child: Text('Add your best work', style: theme.textTheme.titleSmall)),
              Text('$count/$reviewPhotoRecommended', style: theme.textTheme.titleSmall),
            ]),
            const SizedBox(height: 4),
            Text('Upload at least $reviewPhotoMinimum polished ${plural(reviewPhotoMinimum)} for review. $reviewPhotoRecommended is recommended.',
                style: theme.textTheme.bodySmall),
            const SizedBox(height: Space.sm),
            ProgressLine(value: count / reviewPhotoRecommended),
            const SizedBox(height: Space.sm),
            Text(message, style: TextStyle(color: tone == Tone.neutral ? theme.colorScheme.onSurfaceVariant : tone.fg, fontSize: 13)),
            const SizedBox(height: Space.md),
            FilledButton.tonalIcon(
              onPressed: _addPhotos,
              icon: const Icon(Icons.add_photo_alternate_outlined),
              label: const Text('Add review photos'),
            ),
          ]),
        ),
      ),
      if (_uploads.isNotEmpty || _queue.items.isNotEmpty)
        PhotoGridSliver(children: [
          for (final item in _queue.items) PendingTile(item: item, queue: _queue),
          for (var i = 0; i < _uploads.length; i++)
            PhotoTile(
              url: _uploads[i].str('imageUrl'),
              onTap: () => showActionsSheet(context, title: 'Review photo ${i + 1}', actions: [
                SheetAction(Icons.zoom_in_rounded, 'View', () => showPhotoViewer(context, _uploads[i].str('imageUrl'))),
                SheetAction(Icons.delete_outline_rounded, 'Delete image', () => _deleteUpload(_uploads[i], i), destructive: true),
              ]),
            ),
        ])
      else
        PageSliver(
          top: Space.md,
          child: Text('No review photos yet.', style: theme.textTheme.bodySmall),
        ),
    ];
  }

  Widget _contactStep() => Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        AppTextField(controller: _phone, label: 'Phone', required: true, keyboard: TextInputType.phone, hint: '+91 98765 43210'),
        const Padding(
          padding: EdgeInsets.only(top: 4, left: 4),
          child: Text('Clients reach you here (calls and WhatsApp).', style: TextStyle(fontSize: 12)),
        ),
        const FieldGap(),
        AppTextField(
          controller: _email,
          label: 'Email (optional)',
          keyboard: TextInputType.emailAddress,
          capitalization: TextCapitalization.none,
          hint: 'hello@studio.com',
          validator: emailValidator,
        ),
        Padding(
          padding: const EdgeInsets.only(top: 4, left: 4),
          child: Text(
            _emailVerified ? 'Email verified.' : 'For invoices and profile updates.',
            style: TextStyle(fontSize: 12, color: _emailVerified ? AppColors.success : null),
          ),
        ),
        const FieldGap(),
        SwitchListTile.adaptive(
          contentPadding: EdgeInsets.zero,
          value: _isPublic,
          onChanged: (v) => setState(() => _isPublic = v),
          title: const Text('Show this contact publicly'),
          subtitle: const Text('Turn this on if clients should see your saved contact details on the public profile.'),
        ),
      ]);
}
