import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/fields.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import '../../core/auth/session.dart';
import '../../core/labels.dart';
import '../notifications/notifications.dart';

/// GET /api/mobile/requests?status=open|done. Loaded without a category so
/// the chips can show counts; the category filter runs on the phone.
final requestsProvider = FutureProvider.autoDispose.family<Json, String>(
  (ref, status) => ref.watch(apiProvider).get('/mobile/requests', query: {'status': status}),
);

const _categoryIcons = {
  'photos': Icons.image_rounded,
  'video': Icons.movie_rounded,
  'album': Icons.photo_album_rounded,
  'other': Icons.chat_bubble_outline_rounded,
};

int _daysSince(DateTime? date) => date == null ? 0 : DateTime.now().difference(date).inMilliseconds ~/ 86400000;

String _ageLabel(DateTime? date) {
  final days = _daysSince(date);
  if (days == 0) return 'Today';
  if (days == 1) return 'Yesterday';
  return '$days days ago';
}

/// Client requests from portals, WhatsApp and calls.
class RequestsScreen extends ConsumerStatefulWidget {
  const RequestsScreen({super.key});

  @override
  ConsumerState<RequestsScreen> createState() => _RequestsScreenState();
}

class _RequestsScreenState extends ConsumerState<RequestsScreen> {
  String _status = 'open';
  String? _category;

  void _reload() {
    ref.invalidate(requestsProvider);
    ref.read(sessionProvider.notifier).refresh();
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(requestsProvider(_status));
    final json = data.value;
    final openCount = json?.integer('openCount');
    final all = json?.list('requests') ?? const <Json>[];
    final waiting = all.where((r) => r.str('status') == 'open' && _daysSince(r.date('createdAt')) >= 3).length;
    final projects = json?.list('projects') ?? const <Json>[];
    return AppPage(
      title: 'Client requests',
      subtitle: openCount == null
          ? null
          : '$openCount open · $waiting waiting 3+ days · from client portals, WhatsApp and calls',
      actions: const [NotificationBell()],
      onRefresh: () async => _reload(),
      header: PinnedBar(
        child: ChipsBar<String>(
          options: [
            ChipOption('open', openCount == null ? 'Open' : 'Open · $openCount'),
            const ChipOption('done', 'Done'),
          ],
          selected: _status,
          onSelected: (v) => setState(() => _status = v),
        ),
      ),
      floatingActionButton: json == null || projects.isEmpty
          ? null
          : FloatingActionButton.extended(
              onPressed: () async {
                if (await showLogRequestSheet(context, projects: projects)) {
                  _reload();
                  if (context.mounted) toast(context, 'Request logged');
                }
              },
              icon: const Icon(Icons.add_rounded),
              label: const Text('Log request'),
            ),
      slivers: asyncSlivers(data, onRetry: () => ref.invalidate(requestsProvider(_status)), (json) {
        final requests = _category == null ? all : all.where((r) => r.str('category') == _category).toList();
        final projectById = {for (final p in projects) p.str('id'): p};
        final members = json.list('members');
        return [
          SliverToBoxAdapter(
            child: Padding(
              padding: const EdgeInsets.only(top: Space.sm),
              child: ChipsBar<String?>(
                options: [
                  ChipOption(null, 'All', count: all.length),
                  for (final c in L.requestCategoryLabels.entries)
                    ChipOption(c.key, c.value, count: all.where((r) => r.str('category') == c.key).length),
                ],
                selected: _category,
                onSelected: (v) => setState(() => _category = v),
              ),
            ),
          ),
          if (requests.isEmpty)
            SliverFillRemaining(
              hasScrollBody: false,
              child: EmptyState(
                icon: Icons.forum_rounded,
                title: _status == 'open' ? 'Inbox zero' : 'Nothing resolved yet',
                message: "Share a project's client portal link and your clients can send requests straight here. "
                    'No more digging through WhatsApp.',
              ),
            )
          else
            PageList(
              top: Space.md,
              itemCount: requests.length,
              itemBuilder: (_, i) => _RequestCard(
                request: requests[i],
                project: projectById[requests[i].str('projectId')],
                members: members,
                onChanged: _reload,
              ),
            ),
        ];
      }),
    );
  }
}

class _RequestCard extends ConsumerWidget {
  const _RequestCard({required this.request, required this.project, required this.members, required this.onChanged});

  final Json request;
  final Json? project;
  final List<Json> members;
  final VoidCallback onChanged;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final theme = Theme.of(context);
    final r = request;
    final id = r.str('id');
    final open = r.str('status') == 'open';
    final waiting = open && _daysSince(r.date('createdAt')) >= 3;
    final edge = !open ? AppColors.faint : (waiting ? AppColors.danger : AppColors.primary);
    final api = ref.read(apiProvider);
    final assigned = members.where((m) => m.str('id') == r.strOrNull('assignedTo')).map((m) => m.str('name')).firstOrNull;
    final remark = r.strOrNull('remark');

    Future<void> update(Map<String, dynamic> body, {String? success}) async {
      if (await runAction(context, () => api.patch('/studio/requests/$id', body), success: success)) onChanged();
    }

    Future<void> editNote() async {
      if (await _showNoteSheet(context, ref, id: id, remark: remark)) {
        onChanged();
        if (context.mounted) toast(context, 'Note saved');
      }
    }

    Future<void> pickAssignee() async {
      String? picked;
      var chose = false;
      await showActionsSheet(context, title: 'Assign to', actions: [
        SheetAction(
          r.strOrNull('assignedTo') == null ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
          'Unassigned',
          () => chose = true,
        ),
        for (final m in members)
          SheetAction(
            m.str('id') == r.strOrNull('assignedTo') ? Icons.radio_button_checked_rounded : Icons.radio_button_off_rounded,
            m.str('name'),
            () {
              chose = true;
              picked = m.str('id');
            },
          ),
      ]);
      if (!chose || picked == r.strOrNull('assignedTo') || !context.mounted) return;
      await update({'assignedTo': picked}, success: picked == null ? 'Unassigned' : 'Assigned');
    }

    Future<void> reply() async {
      final projectId = r.str('projectId');
      String? phone;
      try {
        final detail = await api.get('/mobile/projects/$projectId');
        phone = detail.obj('project').strOrNull('clientPhone');
      } catch (error) {
        if (context.mounted) toast(context, ApiException.from(error).message, error: true);
        return;
      }
      if (!context.mounted) return;
      if (phone == null) {
        toast(context, 'This project has no client phone number', error: true);
        return;
      }
      await Contact.whatsapp(context, phone, text: 'Hi! About your request: "${r.str('message')}" — ');
    }

    return SectionCard(
      padding: EdgeInsets.zero,
      child: IntrinsicHeight(
        child: Row(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
          Container(width: 4, color: edge),
          Expanded(
            child: Padding(
              padding: const EdgeInsets.all(Space.md + 2),
              child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                Row(crossAxisAlignment: CrossAxisAlignment.start, children: [
                  Container(
                    padding: const EdgeInsets.all(9),
                    decoration: BoxDecoration(color: AppColors.primary.withValues(alpha: 0.08), borderRadius: BorderRadius.circular(Radii.sm)),
                    child: Icon(_categoryIcons[r.str('category')] ?? Icons.chat_bubble_outline_rounded, size: 18, color: AppColors.primary),
                  ),
                  const SizedBox(width: Space.md),
                  Expanded(
                    child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [
                      InkWell(
                        onTap: project == null ? null : () => context.push('/projects/${project!.str('id')}'),
                        child: Text(
                          project?.str('name') ?? 'Deleted project',
                          style: theme.textTheme.titleSmall,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${_ageLabel(r.date('createdAt'))}${r.str('origin') == 'studio' ? ' · logged by you' : ''}',
                        style: theme.textTheme.bodySmall?.copyWith(
                          color: waiting ? AppColors.danger : null,
                          fontWeight: waiting ? FontWeight.w600 : null,
                        ),
                      ),
                    ]),
                  ),
                  StatusPill(L.of(L.requestCategoryLabels, r.str('category'))),
                ]),
                const SizedBox(height: Space.md),
                Text('“${r.str('message')}”', style: theme.textTheme.bodyMedium),
                if (remark != null) ...[
                  const SizedBox(height: Space.sm),
                  Material(
                    color: AppColors.warningSoft,
                    borderRadius: Radii.field,
                    child: InkWell(
                      borderRadius: Radii.field,
                      onTap: editNote,
                      child: Padding(
                        padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.sm),
                        child: Row(children: [
                          Expanded(
                            child: Text.rich(
                              TextSpan(children: [
                                const TextSpan(text: 'Note: ', style: TextStyle(fontWeight: FontWeight.w600)),
                                TextSpan(text: remark),
                              ]),
                              style: const TextStyle(color: Color(0xFF78350F), fontSize: 12.5),
                            ),
                          ),
                          const Icon(Icons.edit_rounded, size: 14, color: AppColors.warning),
                        ]),
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: Space.sm),
                Wrap(spacing: Space.sm, runSpacing: Space.xs, crossAxisAlignment: WrapCrossAlignment.center, children: [
                  ActionChip(
                    avatar: const Icon(Icons.person_outline_rounded, size: 16),
                    label: Text(assigned ?? 'Unassigned'),
                    onPressed: pickAssignee,
                  ),
                  if (remark == null)
                    ActionChip(
                      avatar: const Icon(Icons.add_rounded, size: 16),
                      label: const Text('Internal note'),
                      onPressed: editNote,
                    ),
                ]),
                const Divider(height: Space.xl),
                Row(children: [
                  if (project != null) ...[
                    FilledButton.icon(
                      style: FilledButton.styleFrom(backgroundColor: AppColors.success, visualDensity: VisualDensity.compact),
                      onPressed: reply,
                      icon: const Icon(Icons.chat_rounded, size: 18),
                      label: const Text('Reply'),
                    ),
                    const SizedBox(width: Space.sm),
                  ],
                  OutlinedButton.icon(
                    style: OutlinedButton.styleFrom(visualDensity: VisualDensity.compact),
                    onPressed: () => open
                        ? update({'status': 'done'}, success: 'Marked done')
                        : update({'status': 'open'}, success: 'Reopened'),
                    icon: Icon(open ? Icons.check_rounded : Icons.restart_alt_rounded, size: 18),
                    label: Text(open ? 'Mark done' : 'Reopen'),
                  ),
                  const Spacer(),
                  IconButton(
                    tooltip: 'Delete',
                    icon: const Icon(Icons.delete_outline_rounded),
                    onPressed: () async {
                      final sure = await confirmSheet(
                        context,
                        title: 'Delete this request?',
                        message: "It's removed from your inbox and the client's portal.",
                        confirmLabel: 'Delete',
                        destructive: true,
                      );
                      if (sure && context.mounted &&
                          await runAction(context, () => api.delete('/studio/requests/$id'), success: 'Request deleted')) {
                        onChanged();
                      }
                    },
                  ),
                ]),
              ]),
            ),
          ),
        ]),
      ),
    );
  }
}

/// Internal note on a request, only the team sees it.
Future<bool> _showNoteSheet(BuildContext context, WidgetRef ref, {required String id, String? remark}) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _NoteForm(id: id, remark: remark));
  return saved ?? false;
}

class _NoteForm extends ConsumerStatefulWidget {
  const _NoteForm({required this.id, this.remark});

  final String id;
  final String? remark;

  @override
  ConsumerState<_NoteForm> createState() => _NoteFormState();
}

class _NoteFormState extends ConsumerState<_NoteForm> {
  late final _note = TextEditingController(text: widget.remark ?? '');

  @override
  void dispose() {
    _note.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Internal note',
        subtitle: 'Only your team sees this. Clear it to remove the note.',
        submitLabel: 'Save note',
        onSubmit: () => ref.read(apiProvider).patch('/studio/requests/${widget.id}', {'remark': textOrNull(_note)}),
        children: [
          AppTextField(
            controller: _note,
            label: 'Note',
            maxLines: 3,
            validator: (v) => (v ?? '').trim().length > 1000 ? 'Keep it under 1000 characters' : null,
          ),
        ],
      );
}

/// "Got a request on WhatsApp or a call? Log it so it's tracked."
Future<bool> showLogRequestSheet(BuildContext context, {required List<Json> projects, String? projectId}) async {
  final saved = await showAppSheet<bool>(context, builder: (_) => _LogRequestForm(projects: projects, projectId: projectId));
  return saved ?? false;
}

class _LogRequestForm extends ConsumerStatefulWidget {
  const _LogRequestForm({required this.projects, this.projectId});

  final List<Json> projects;
  final String? projectId;

  @override
  ConsumerState<_LogRequestForm> createState() => _LogRequestFormState();
}

class _LogRequestFormState extends ConsumerState<_LogRequestForm> {
  late String? _project = widget.projectId;
  String _category = 'photos';
  final _message = TextEditingController();

  @override
  void dispose() {
    _message.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) => FormSheet(
        title: 'Log a client request',
        subtitle: "Got a request on WhatsApp or a call? Log it so it's tracked.",
        submitLabel: 'Add request',
        onSubmit: () async {
          if (_project == null) throw ApiException('Pick the project.');
          await ref.read(apiProvider).post('/studio/requests', {
            'projectId': _project,
            'category': _category,
            'message': _message.text.trim(),
          });
        },
        children: [
          LabelDropdown(
            label: 'Project',
            labels: {
              for (final p in widget.projects)
                p.str('id'): p.strOrNull('clientName') == null ? p.str('name') : '${p.str('name')} · ${p.str('clientName')}',
            },
            value: _project,
            onChanged: (v) => setState(() => _project = v),
          ),
          const FieldGap(),
          LabelDropdown(
            label: 'About',
            labels: L.requestCategoryLabels,
            value: _category,
            onChanged: (v) => setState(() => _category = v ?? _category),
          ),
          const FieldGap(),
          AppTextField(
            controller: _message,
            label: 'What did they ask for?',
            hint: 'More black & white couple portraits in the album',
            maxLines: 4,
            validator: (v) {
              final text = (v ?? '').trim();
              if (text.isEmpty) return 'Enter what they asked for';
              if (text.length > 1000) return 'Keep it under 1000 characters';
              return null;
            },
          ),
        ],
      );
}
