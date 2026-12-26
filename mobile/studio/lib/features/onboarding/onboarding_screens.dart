import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/session.dart';

/// First sign-in by phone: the account still has the placeholder name.
class NameScreen extends ConsumerStatefulWidget {
  const NameScreen({super.key});

  @override
  ConsumerState<NameScreen> createState() => _NameScreenState();
}

class _NameScreenState extends ConsumerState<NameScreen> {
  final _name = TextEditingController();
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    final name = _name.text.trim();
    if (name.length < 2) {
      setState(() => _error = 'Enter your name');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).post('/auth/update-user', {'name': name});
      await ref.read(sessionProvider.notifier).refresh();
    } catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = ApiException.from(error).message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      body: SafeArea(
        child: Padding(
          padding: const EdgeInsets.all(24),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              const Spacer(),
              Text("What's your name?", style: theme.textTheme.headlineSmall),
              const SizedBox(height: 6),
              Text(
                'Clients and your team see this name.',
                style: theme.textTheme.bodySmall,
              ),
              const SizedBox(height: 24),
              TextField(
                controller: _name,
                autofocus: true,
                textCapitalization: TextCapitalization.words,
                autofillHints: const [AutofillHints.name],
                onSubmitted: (_) => _save(),
                decoration: InputDecoration(labelText: 'Full name', errorText: _error),
              ),
              const SizedBox(height: 20),
              FilledButton(
                onPressed: _busy ? null : _save,
                child: Text(_busy ? 'Saving…' : 'Continue'),
              ),
              const Spacer(flex: 2),
            ],
          ),
        ),
      ),
    );
  }
}

final _invitesProvider = FutureProvider.autoDispose<Json>(
  (ref) => ref.watch(apiProvider).get('/mobile/invites'),
);

/// No studio yet: set one up, or join a studio that invited you.
class OnboardingScreen extends ConsumerStatefulWidget {
  const OnboardingScreen({super.key});

  @override
  ConsumerState<OnboardingScreen> createState() => _OnboardingScreenState();
}

class _OnboardingScreenState extends ConsumerState<OnboardingScreen> {
  final _formKey = GlobalKey<FormState>();
  final _name = TextEditingController();
  final _phone = TextEditingController();
  final _city = TextEditingController();
  String _kind = 'solo';
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _name.dispose();
    _phone.dispose();
    _city.dispose();
    super.dispose();
  }

  Future<void> _create() async {
    if (!_formKey.currentState!.validate()) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(apiProvider).post('/studio', {
        'name': _name.text.trim(),
        'kind': _kind,
        'phone': _phone.text.trim().isEmpty ? null : _phone.text.trim(),
        'city': _city.text.trim().isEmpty ? null : _city.text.trim(),
      });
      await ref.read(sessionProvider.notifier).refresh();
    } catch (error) {
      if (mounted) {
        setState(() {
          _busy = false;
          _error = ApiException.from(error).message;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final invites = ref.watch(_invitesProvider);
    final pending = invites.value?.list('pending') ?? const [];
    return AppPage(
      title: 'Set up your studio',
      showBack: false,
      actions: [
        TextButton(
          onPressed: () => ref.read(sessionProvider.notifier).signOut(),
          child: const Text('Sign out'),
        ),
      ],
      subtitle: 'One place for enquiries, quotes, projects, your crew and client photos.',
      onRefresh: () async => ref.invalidate(_invitesProvider),
      slivers: [
        if (pending.isNotEmpty)
          PageSliver(
            child: SectionCard(
              color: AppColors.primarySoft,
              borderColor: AppColors.primary.withValues(alpha: 0.25),
              onTap: () => showAppSheet<void>(context, builder: (_) => const InvitesSheet()),
              child: Row(
                children: [
                  const Icon(Icons.mail_rounded, color: AppColors.primary),
                  const SizedBox(width: Space.md),
                  Expanded(
                    child: Text(
                      '${Fmt.plural(pending.length, 'studio')} invited you to join their team',
                      style: const TextStyle(fontWeight: FontWeight.w600, color: AppColors.primary),
                    ),
                  ),
                  const Icon(Icons.chevron_right_rounded, color: AppColors.primary),
                ],
              ),
            ),
          ),
        PageSliver(
          top: Space.md,
          child: SectionCard(
            child: Form(
              key: _formKey,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  SegmentedButton<String>(
                    segments: const [
                      ButtonSegment(value: 'solo', label: Text('Just me'), icon: Icon(Icons.person_rounded)),
                      ButtonSegment(value: 'studio', label: Text('A team'), icon: Icon(Icons.groups_rounded)),
                    ],
                    selected: {_kind},
                    showSelectedIcon: false,
                    onSelectionChanged: (v) => setState(() => _kind = v.first),
                  ),
                  const FieldGap(),
                  TextFormField(
                    controller: _name,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(labelText: 'Studio name'),
                    validator: (v) => (v ?? '').trim().isEmpty ? 'Enter your studio name' : null,
                  ),
                  const FieldGap(),
                  TextFormField(
                    controller: _phone,
                    keyboardType: TextInputType.phone,
                    decoration: const InputDecoration(labelText: 'WhatsApp number (optional)'),
                  ),
                  const FieldGap(),
                  TextFormField(
                    controller: _city,
                    textCapitalization: TextCapitalization.words,
                    decoration: const InputDecoration(labelText: 'City (optional)'),
                  ),
                  if (_error != null) ...[
                    const FieldGap(),
                    Text(_error!, style: const TextStyle(color: AppColors.danger)),
                  ],
                  const SizedBox(height: Space.lg),
                  FilledButton(
                    onPressed: _busy ? null : _create,
                    child: Text(_busy ? 'Creating…' : 'Create my studio'),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

/// Pending invites and teams you're on (accept, decline, leave).
class InvitesSheet extends ConsumerWidget {
  const InvitesSheet({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final invites = ref.watch(_invitesProvider);
    final theme = Theme.of(context);
    return Padding(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: invites.when(
        loading: () => const Padding(
          padding: EdgeInsets.all(32),
          child: Center(child: CircularProgressIndicator()),
        ),
        error: (e, _) => Text(ApiException.from(e).message),
        data: (data) {
          final pending = data.list('pending');
          final teams = data.list('teams');
          Future<void> act(Future<void> Function() call, String done) async {
            final ok = await runAction(context, call, success: done);
            if (ok) {
              ref.invalidate(_invitesProvider);
              await ref.read(sessionProvider.notifier).refresh();
            }
          }

          return Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Text('Studio invites', style: theme.textTheme.titleLarge),
              const SizedBox(height: Space.md),
              if (pending.isEmpty && teams.isEmpty)
                Text('No invites right now.', style: theme.textTheme.bodySmall),
              for (final invite in pending)
                Padding(
                  padding: const EdgeInsets.only(bottom: Space.md),
                  child: SectionCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Text(invite.str('studioName'), style: theme.textTheme.titleMedium),
                        Text(
                          [invite.strOrNull('ownerName'), invite.strOrNull('studioCity')].nonNulls.join(' · '),
                          style: theme.textTheme.bodySmall,
                        ),
                        const SizedBox(height: Space.md),
                        Row(
                          children: [
                            Expanded(
                              child: OutlinedButton(
                                onPressed: () => act(
                                  () => ref.read(apiProvider).post('/studio-invites/${invite.str('id')}/respond', {'accept': false}),
                                  'Invite declined',
                                ),
                                child: const Text('Decline'),
                              ),
                            ),
                            const SizedBox(width: Space.sm),
                            Expanded(
                              child: FilledButton(
                                onPressed: () => act(
                                  () => ref.read(apiProvider).post('/studio-invites/${invite.str('id')}/respond', {'accept': true}),
                                  'You joined ${invite.str('studioName')}',
                                ),
                                child: const Text('Accept'),
                              ),
                            ),
                          ],
                        ),
                      ],
                    ),
                  ),
                ),
              if (teams.isNotEmpty) ...[
                const SizedBox(height: Space.sm),
                const SectionHeader('Teams you are on'),
                for (final team in teams)
                  ListTile(
                    contentPadding: EdgeInsets.zero,
                    leading: Avatar(name: team.str('studioName')),
                    title: Text(team.str('studioName')),
                    subtitle: Text(team.str('ownerName')),
                    trailing: TextButton(
                      onPressed: () async {
                        final sure = await confirmSheet(
                          context,
                          title: 'Leave ${team.str('studioName')}?',
                          message: "You'll lose access to their schedule and projects.",
                          confirmLabel: 'Leave team',
                          destructive: true,
                        );
                        if (sure && context.mounted) {
                          await act(
                            () => ref.read(apiProvider).post('/studio-invites/${team.str('id')}/leave'),
                            'You left ${team.str('studioName')}',
                          );
                        }
                      },
                      child: const Text('Leave'),
                    ),
                  ),
              ],
            ],
          );
        },
      ),
    );
  }
}
