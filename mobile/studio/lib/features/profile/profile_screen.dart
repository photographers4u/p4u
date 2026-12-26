import 'package:flutter/material.dart';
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
import 'profile_shared.dart';

/// The web's /studio/profile: status, public listing, profile + contact
/// details, read-only offerings while in review, submitted review photos.
class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final data = ref.watch(profileProvider);
    final photographer = data.value?.objOrNull('photographer');
    final status = ListingStatus(photographer);
    final slug = photographer?.strOrNull('slug');
    final showPublic = status.isApproved && status.isPublished && slug != null;

    Future<void> reload() async {
      ref.invalidate(profileProvider);
      await ref.read(sessionProvider.notifier).refresh();
    }

    // No listing yet -> the setup flow (the web redirects the same way).
    final missing = data.hasError && ApiException.from(data.error!).isNotFound;
    if (missing || (data.hasValue && (photographer == null || status.isDraft))) {
      return AppPage(
        title: 'P4U profile',
        onRefresh: reload,
        slivers: [
          SliverFillRemaining(
            hasScrollBody: false,
            child: EmptyState(
              icon: Icons.photo_camera_rounded,
              title: photographer == null ? 'List on Photographers4U' : 'Finish your listing',
              message: 'Complete your profile, add specialities and review photos, then submit for approval. '
                  'Once approved, clients can find and enquire with you.',
              action: FilledButton(
                onPressed: () => context.go('/profile/setup'),
                child: Text(photographer == null ? 'Get started' : 'Continue setup'),
              ),
            ),
          ),
        ],
      );
    }

    return AppPage(
      title: 'P4U profile',
      subtitle: 'Control how you appear to clients on Photographers4U.',
      header: data.hasValue ? ProfileTabs(active: '/profile', approved: status.isApproved) : null,
      actions: [
        if (showPublic)
          IconButton(
            tooltip: 'View public profile',
            onPressed: () => Contact.url(context, publicProfileUrl(slug)),
            icon: const Icon(Icons.open_in_new_rounded),
          ),
      ],
      onRefresh: reload,
      slivers: asyncSlivers(data, onRetry: () => ref.invalidate(profileProvider), (json) {
        final onboarding = json.objOrNull('onboarding');
        final contact = onboarding?.objOrNull('contact');
        final banner = status.banner;
        final offeringsVisible = status.showForms && !status.canEdit && onboarding != null;
        final reviewUploads = status.isSubmitted ? (onboarding?.list('uploads') ?? const <Json>[]) : const <Json>[];
        return [
          if (banner != null)
            PageSliver(top: Space.sm, child: StatusBanner(tone: banner.$1, title: banner.$2, message: banner.$3)),
          if (showPublic)
            PageSliver(
              top: Space.md,
              child: StatusBanner(
                tone: Tone.success,
                title: 'Your public listing is live.',
                message: 'Visitors can view your profile at /p/$slug.',
                action: Row(children: [
                  OutlinedButton.icon(
                    onPressed: () => Contact.url(context, publicProfileUrl(slug)),
                    icon: const Icon(Icons.open_in_new_rounded, size: 18),
                    label: const Text('View public profile'),
                  ),
                  const SizedBox(width: Space.sm),
                  IconButton(
                    tooltip: 'Copy link',
                    onPressed: () => Contact.copy(context, publicProfileUrl(slug), 'Link copied'),
                    icon: const Icon(Icons.link_rounded),
                  ),
                ]),
              ),
            ),
          PageSliver(top: Space.xl, child: SectionHeader('Profile', action: _editButton(context, status.canEdit, () async {
            if (await _showProfileSheet(context, photographer!)) await reload();
          }))),
          PageSliver(child: _ProfileCard(photographer: photographer!, status: status)),
          if (contact != null) ...[
            PageSliver(top: Space.xl, child: SectionHeader('Contact information', action: _editButton(context, status.canEdit, () async {
              if (await _showContactSheet(context, contact)) await reload();
            }))),
            PageSliver(child: _ContactCard(contact: contact, canEdit: status.canEdit)),
          ],
          if (offeringsVisible) ...[
            PageSliver(top: Space.xl, child: const SectionHeader('Offerings')),
            PageSliver(child: _OfferingsCard(onboarding: onboarding, specialities: json.list('specialities'))),
          ],
          if (status.isApproved)
            PageSliver(
              top: Space.xl,
              child: SectionCard(
                onTap: () => context.push('/settings?tab=services'),
                child: Row(children: [
                  const Icon(Icons.sell_outlined),
                  const SizedBox(width: Space.md),
                  Expanded(
                    child: Text('Specialities and starting prices are managed in Settings → Services.',
                        style: Theme.of(context).textTheme.bodyMedium),
                  ),
                  const Icon(Icons.chevron_right_rounded),
                ]),
              ),
            ),
          if (reviewUploads.isNotEmpty) ...[
            PageSliver(
              top: Space.xl,
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                const SectionHeader('Submitted review photos'),
                Text('These are the photos currently waiting for admin review.', style: Theme.of(context).textTheme.bodySmall),
              ]),
            ),
            PhotoGridSliver(children: [
              for (final upload in reviewUploads)
                PhotoTile(url: upload.str('imageUrl'), onTap: () => showPhotoViewer(context, upload.str('imageUrl'))),
            ]),
          ],
        ];
      }),
    );
  }

  Widget? _editButton(BuildContext context, bool canEdit, VoidCallback onTap) =>
      canEdit ? TextButton.icon(onPressed: onTap, icon: const Icon(Icons.edit_rounded, size: 16), label: const Text('Edit')) : null;
}

class _ProfileCard extends StatelessWidget {
  const _ProfileCard({required this.photographer, required this.status});

  final Json photographer;
  final ListingStatus status;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final name = photographer.str('name', 'Your name');
    final bio = photographer.strOrNull('bio');
    final city = photographer.strOrNull('locationCity');
    final exp = photographer.strOrNull('experienceYears');
    final reel = photographer.strOrNull('instagramReelUrl');
    final youtube = photographer.strOrNull('youtubeVideoUrl');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        Row(children: [
          Avatar(name: name, imageUrl: photographer.strOrNull('avatar'), size: 56),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
              Text(name, style: theme.textTheme.titleMedium),
              const SizedBox(height: 4),
              StatusPill(status.label, tone: status.tone),
            ]),
          ),
        ]),
        if (bio != null) ...[
          const SizedBox(height: Space.md),
          Text(bio, style: theme.textTheme.bodyMedium),
        ],
        const SizedBox(height: Space.md),
        if (city != null) InfoRow(icon: Icons.place_outlined, text: city),
        if (exp != null) InfoRow(icon: Icons.workspace_premium_outlined, text: exp == '1' ? '1 year experience' : '$exp years experience'),
        if (reel != null)
          InfoRow(
            icon: Icons.movie_outlined,
            text: 'Instagram Reel',
            trailing: TextButton(onPressed: () => Contact.url(context, reel), child: const Text('Open')),
          ),
        if (youtube != null)
          InfoRow(
            icon: Icons.smart_display_outlined,
            text: 'YouTube video',
            trailing: TextButton(onPressed: () => Contact.url(context, youtube), child: const Text('Open')),
          ),
        if (!status.canEdit) ...[
          const SizedBox(height: Space.sm),
          Text('Profile updates are available only after your photographer profile is approved.',
              style: theme.textTheme.bodySmall),
        ],
      ]),
    );
  }
}

class _ContactCard extends StatelessWidget {
  const _ContactCard({required this.contact, required this.canEdit});

  final Json contact;
  final bool canEdit;

  @override
  Widget build(BuildContext context) {
    final phone = contact.str('phone');
    final email = contact.str('email');
    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
        if (phone.isNotEmpty) InfoRow(icon: Icons.phone_outlined, text: Fmt.phone(phone)),
        if (email.isNotEmpty)
          InfoRow(
            icon: Icons.mail_outline_rounded,
            text: email,
            trailing: contact.flag('emailVerified') ? const StatusPill('Verified', tone: Tone.success) : null,
          ),
        InfoRow(
          icon: contact.flag('isPublic') ? Icons.public_rounded : Icons.lock_outline_rounded,
          text: contact.flag('isPublic') ? 'Shown publicly on your profile' : 'Hidden from your public profile',
        ),
        if (!canEdit) ...[
          const SizedBox(height: Space.sm),
          Text('Contact updates are available only after your photographer profile is approved.',
              style: Theme.of(context).textTheme.bodySmall),
        ],
      ]),
    );
  }
}

class _OfferingsCard extends StatelessWidget {
  const _OfferingsCard({required this.onboarding, required this.specialities});

  final Json onboarding;
  final List<Json> specialities;

  @override
  Widget build(BuildContext context) {
    final names = {for (final s in specialities) s.str('id'): s.str('name')};
    final rows = onboarding.list('specialities');
    final theme = Theme.of(context);
    return SectionCard(
      child: rows.isEmpty
          ? Text('No specialities added yet.', style: theme.textTheme.bodySmall)
          : Column(children: [
              for (final row in rows)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(children: [
                    Expanded(child: Text(names[row.str('specialityId')] ?? 'Speciality')),
                    Text('from ${Fmt.inr(row.numOrNull('startingPrice'))}', style: theme.textTheme.titleSmall),
                  ]),
                ),
            ]),
    );
  }
}

// ---------------------------------------------------------------------------
// Edit sheets
// ---------------------------------------------------------------------------

/// PATCH /photographer (updatePhotographerProfileSchema).
Future<bool> _showProfileSheet(BuildContext context, Json photographer) async =>
    await showAppSheet<bool>(context, builder: (_) => _ProfileForm(photographer: photographer)) ?? false;

class _ProfileForm extends ConsumerStatefulWidget {
  const _ProfileForm({required this.photographer});

  final Json photographer;

  @override
  ConsumerState<_ProfileForm> createState() => _ProfileFormState();
}

class _ProfileFormState extends ConsumerState<_ProfileForm> {
  late final p = widget.photographer;
  late final _name = TextEditingController(text: p.str('name'));
  late final _bio = TextEditingController(text: p.str('bio'));
  late final _reel = TextEditingController(text: p.str('instagramReelUrl'));
  late final _youtube = TextEditingController(text: p.str('youtubeVideoUrl'));
  late String? _avatar = p.strOrNull('avatar');
  late String? _city = p.strOrNull('locationCity');
  late String? _exp = p.strOrNull('experienceYears');
  bool _uploading = false;

  @override
  void dispose() {
    for (final c in [_name, _bio, _reel, _youtube]) {
      c.dispose();
    }
    super.dispose();
  }

  Future<void> _pickAvatar() async {
    final file = await pickOnePhoto();
    if (file == null || !mounted) return;
    setState(() => _uploading = true);
    await runAction(context, () async {
      final url = await uploadImage(ref.read(apiProvider), file, 'photographerAvatar');
      if (mounted) setState(() => _avatar = url);
    });
    if (mounted) setState(() => _uploading = false);
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Edit profile',
        submitLabel: 'Save profile',
        onSubmit: () async {
          if (_uploading) throw ApiException('Wait for the photo to finish uploading.');
          await ref.read(apiProvider).patch('/photographer', {
            'name': _name.text.trim(),
            'avatar': _avatar,
            'bio': _bio.text.trim(),
            'instagramReelUrl': _reel.text.trim(),
            'youtubeVideoUrl': _youtube.text.trim(),
            'locationCity': ?_city,
            'experienceYears': ?_exp,
          });
        },
        children: [
          Row(children: [
            Stack(alignment: Alignment.center, children: [
              Avatar(name: _name.text.isEmpty ? 'P' : _name.text, imageUrl: _avatar, size: 64),
              if (_uploading) const SizedBox.square(dimension: 64, child: CircularProgressIndicator(strokeWidth: 2)),
            ]),
            const SizedBox(width: Space.md),
            Expanded(
              child: Wrap(spacing: Space.sm, children: [
                OutlinedButton(onPressed: _uploading ? null : _pickAvatar, child: Text(_avatar == null ? 'Upload photo' : 'Change photo')),
                if (_avatar != null)
                  TextButton(onPressed: _uploading ? null : () => setState(() => _avatar = null), child: const Text('Remove')),
              ]),
            ),
          ]),
          const FieldGap(),
          AppTextField(controller: _name, label: 'Name', required: true, capitalization: TextCapitalization.words, hint: 'Aarav Patel'),
          const FieldGap(),
          AppTextField(
            controller: _bio,
            label: 'Bio',
            maxLines: 5,
            hint: 'Tell clients what kind of work you do and what makes your approach special.',
            validator: (v) => (v ?? '').trim().length > 1000 ? 'Bio must be at most 1000 characters' : null,
          ),
          const FieldGap(),
          AppTextField(
            controller: _reel,
            label: 'Instagram Reel link',
            keyboard: TextInputType.url,
            capitalization: TextCapitalization.none,
            hint: 'https://www.instagram.com/reel/...',
          ),
          const FieldGap(),
          AppTextField(
            controller: _youtube,
            label: 'YouTube video link',
            keyboard: TextInputType.url,
            capitalization: TextCapitalization.none,
            hint: 'https://www.youtube.com/watch?v=...',
          ),
          const FieldGap(),
          LabelDropdown(label: 'Experience years', labels: experienceLabels, value: _exp, onChanged: (v) => setState(() => _exp = v)),
          const FieldGap(),
          LabelDropdown(label: 'City', labels: cityLabels, value: _city, onChanged: (v) => setState(() => _city = v)),
        ],
      );
}

/// PATCH /photographer/contact (savePhotographerContactSchema).
Future<bool> _showContactSheet(BuildContext context, Json contact) async =>
    await showAppSheet<bool>(context, builder: (_) => ContactForm(contact: contact)) ?? false;

class ContactForm extends ConsumerStatefulWidget {
  const ContactForm({super.key, required this.contact});

  final Json contact;

  @override
  ConsumerState<ContactForm> createState() => _ContactFormState();
}

class _ContactFormState extends ConsumerState<ContactForm> {
  late final _phone = TextEditingController(text: widget.contact.str('phone'));
  late final _email = TextEditingController(text: widget.contact.str('email'));
  late bool _public = widget.contact.flag('isPublic');

  @override
  void dispose() {
    _phone.dispose();
    _email.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Contact information',
        subtitle: 'Update the details clients will use to reach you.',
        submitLabel: 'Save contact',
        onSubmit: () => ref.read(apiProvider).patch('/photographer/contact', {
          'phone': _phone.text.trim(),
          'email': _email.text.trim().toLowerCase(),
          'isPublic': _public,
        }),
        children: [
          AppTextField(controller: _phone, label: 'Phone', required: true, keyboard: TextInputType.phone, hint: '+91 98765 43210'),
          const FieldGap(),
          AppTextField(
            controller: _email,
            label: 'Email (optional)',
            keyboard: TextInputType.emailAddress,
            capitalization: TextCapitalization.none,
            validator: _emailValidator,
          ),
          const FieldGap(),
          SwitchListTile.adaptive(
            contentPadding: EdgeInsets.zero,
            value: _public,
            onChanged: (v) => setState(() => _public = v),
            title: const Text('Show this contact publicly'),
            subtitle: const Text('Turn this on if clients should see your saved contact details on the public profile.'),
          ),
        ],
      );
}

String? _emailValidator(String? value) {
  final v = (value ?? '').trim();
  if (v.isEmpty) return null;
  return RegExp(r'^[^\s@]+@[^\s@]+\.[^\s@]+$').hasMatch(v) ? null : 'Please enter a valid email address';
}

String? emailValidator(String? value) => _emailValidator(value);

