import 'package:file_picker/file_picker.dart';
import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:p4u_core/ui/page.dart';
import 'package:p4u_core/ui/sheets.dart';
import 'package:p4u_core/ui/tokens.dart';
import 'package:p4u_core/ui/widgets.dart';

import 'sheet_forms.dart';
import 'uploader.dart';

/// Picks photos and starts a background upload to a sheet. Returns the job,
/// or null when nothing was picked.
Future<UploadJob?> pickAndUpload(
  BuildContext context,
  WidgetRef ref, {
  required String sheetId,
  required String sheetTitle,
  required String kind,
  String? setName,
  required bool allowRaw,
}) async {
  final uploader = SheetUploader.instance;
  await uploader.init(ref.read(apiProvider));
  final rawOk = kind == 'original' && allowRaw;
  final List<PlatformFile> picked;
  try {
    picked = await FilePicker.pickFiles(
      dialogTitle: kind == 'original' ? 'Choose photos' : 'Choose edited photos',
      // RAW files have no image/* type, so pick any file and filter below.
      type: rawOk ? FileType.any : FileType.image,
    );
  } catch (error) {
    if (context.mounted) toast(context, "Couldn't open your files.", error: true);
    return null;
  }
  if (picked.isEmpty) return null;

  final files = <PickedPhoto>[];
  final rejected = <UploadItem>[];
  var notPhotos = 0;
  for (final f in picked) {
    final name = f.name;
    if (name.startsWith('.')) continue;
    final raw = SheetText.isRaw(name);
    final source = f.path ?? f.uri.toString();
    final size = f.lengthSync() ?? await f.length() ?? 0;
    String? reason;
    if (!raw && !SheetText.isImage(name)) {
      notPhotos++;
      continue;
    } else if (raw && kind == 'edit') {
      reason = 'Upload edits as JPEG, not RAW';
    } else if (raw && !allowRaw) {
      reason = 'RAW files need a plan that includes them';
    } else if (size <= 0) {
      reason = 'Empty file';
    } else if (size > SheetUploader.maxFileBytes) {
      reason = 'Over 200 MB';
    } else if (name.length > 200) {
      reason = 'File name is too long';
    }
    if (reason != null) {
      rejected.add(UploadItem(
        id: '${files.length + rejected.length}-${DateTime.now().microsecondsSinceEpoch}',
        source: source,
        name: name,
        size: size,
        type: '',
        state: UpState.rejected,
        error: reason,
      ));
      continue;
    }
    files.add(PickedPhoto(source: source, name: name, size: size, type: SheetText.mimeOf(name)));
  }
  if (files.isEmpty) {
    if (context.mounted) {
      toast(context, rejected.isNotEmpty ? rejected.first.error! : 'No photo files found.', error: true);
    }
    return null;
  }
  final job = await uploader.start(
    sheetId: sheetId,
    sheetTitle: sheetTitle,
    kind: kind,
    setName: setName,
    files: files,
    rejected: rejected,
  );
  if (context.mounted) {
    final skipped = notPhotos > 0 ? ' · ${Fmt.plural(notPhotos, 'file')} skipped (not photos)' : '';
    toast(context, 'Uploading ${Fmt.plural(files.length, 'photo')}$skipped. You can leave the app.');
  }
  return job;
}

/// Every upload on this phone (the web shows progress inline only).
class UploadsScreen extends StatelessWidget {
  const UploadsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final uploader = SheetUploader.instance;
    return ListenableBuilder(
      listenable: uploader,
      builder: (context, _) {
        final jobs = uploader.jobs;
        final hasFinished = jobs.any((j) => !j.isActive);
        return AppPage(
          title: 'Uploads',
          subtitle: 'Photos keep uploading in the background, even if you close the app.',
          actions: [
            if (hasFinished)
              TextButton(onPressed: uploader.clearFinished, child: const Text('Clear finished')),
          ],
          slivers: [
            if (jobs.isEmpty)
              const SliverFillRemaining(
                hasScrollBody: false,
                child: EmptyState(
                  icon: Icons.cloud_done_outlined,
                  title: 'No uploads',
                  message: 'Photos you add to a Contact Sheet upload from here.',
                ),
              )
            else
              PageList(
                top: Space.sm,
                itemCount: jobs.length,
                itemBuilder: (context, i) => UploadJobCard(job: jobs[i], showSheet: true),
              ),
          ],
        );
      },
    );
  }
}

/// Progress, pause/resume/cancel and problems for one upload.
class UploadJobCard extends StatelessWidget {
  const UploadJobCard({super.key, required this.job, this.showSheet = false});

  final UploadJob job;
  final bool showSheet;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    final uploader = SheetUploader.instance;
    final active = job.isActive;
    final problems = job.items.where((i) => i.state == UpState.failed || i.state == UpState.rejected).toList();
    final accepted = job.total - job.rejected;
    final String headline;
    if (active) {
      headline = job.paused ? 'Paused · ${job.done} of $accepted' : 'Uploading ${job.done} of $accepted…';
    } else {
      final notUp = job.failed + job.canceled;
      headline = '${job.done} uploaded${notUp > 0 ? ', $notUp not uploaded' : ''}';
    }
    final icon = active
        ? (job.paused ? Icons.pause_circle_outline_rounded : Icons.cloud_upload_outlined)
        : (job.failed > 0 || job.canceled > 0 ? Icons.error_outline_rounded : Icons.check_circle_rounded);
    final iconColor = active ? AppColors.primary : (job.failed > 0 || job.canceled > 0 ? AppColors.warning : AppColors.success);

    return SectionCard(
      child: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [
        if (showSheet)
          InkWell(
            onTap: () => context.push('/contact-sheets/${job.sheetId}${job.kind == 'edit' ? '?tab=finals' : ''}'),
            child: Padding(
              padding: const EdgeInsets.only(bottom: Space.sm),
              child: Row(children: [
                Expanded(
                  child: Text(
                    [job.sheetTitle, job.kind == 'edit' ? 'Finals' : (job.setName ?? 'Photos')].join(' · '),
                    style: theme.textTheme.titleSmall,
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
                Text(Fmt.ago(job.createdAt), style: theme.textTheme.bodySmall),
              ]),
            ),
          ),
        Row(children: [
          if (active && !job.paused)
            const SizedBox.square(dimension: 18, child: CircularProgressIndicator(strokeWidth: 2))
          else
            Icon(icon, size: 20, color: iconColor),
          const SizedBox(width: Space.sm),
          Expanded(child: Text(headline, style: theme.textTheme.bodyMedium?.copyWith(fontWeight: FontWeight.w600))),
          Text('${SheetText.bytes(job.bytesSent)} / ${SheetText.bytes(job.bytesTotal)}', style: theme.textTheme.bodySmall),
        ]),
        const SizedBox(height: Space.sm),
        ProgressLine(value: job.fraction, color: active ? AppColors.primary : null),
        if (job.error != null && active) ...[
          const SizedBox(height: Space.sm),
          Text('${job.error} Retrying…', style: theme.textTheme.bodySmall?.copyWith(color: AppColors.warning)),
        ],
        if (!active && job.done > 0 && job.kind == 'original') ...[
          const SizedBox(height: Space.sm),
          Text('Previews appear in a few seconds as each photo is processed.', style: theme.textTheme.bodySmall),
        ],
        if (problems.isNotEmpty) ...[
          const SizedBox(height: Space.sm),
          for (final item in problems.take(5))
            Text(
              '${item.name}: ${item.error ?? (item.state == UpState.rejected ? 'Not accepted' : 'Failed')}',
              style: theme.textTheme.bodySmall?.copyWith(color: const Color(0xFFB45309)),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          if (problems.length > 5)
            Text('and ${problems.length - 5} more', style: theme.textTheme.bodySmall?.copyWith(color: const Color(0xFFB45309))),
        ],
        const SizedBox(height: Space.xs),
        Wrap(alignment: WrapAlignment.end, spacing: Space.xs, children: [
          if (active && !job.paused)
            TextButton.icon(onPressed: () => uploader.pause(job), icon: const Icon(Icons.pause_rounded, size: 18), label: const Text('Pause')),
          if (active && job.paused)
            TextButton.icon(onPressed: () => uploader.resume(job), icon: const Icon(Icons.play_arrow_rounded, size: 18), label: const Text('Resume')),
          if (job.failed > 0)
            TextButton.icon(onPressed: () => uploader.retryFailed(job), icon: const Icon(Icons.refresh_rounded, size: 18), label: const Text('Retry failed')),
          if (active)
            TextButton.icon(
              style: TextButton.styleFrom(foregroundColor: AppColors.danger),
              onPressed: () async {
                final sure = await confirmSheet(
                  context,
                  title: 'Stop this upload?',
                  message: 'Photos already uploaded stay on the sheet. The rest are removed.',
                  confirmLabel: 'Stop upload',
                  destructive: true,
                );
                if (sure) await uploader.cancel(job);
              },
              icon: const Icon(Icons.close_rounded, size: 18),
              label: const Text('Cancel'),
            ),
          if (!active && showSheet)
            TextButton(onPressed: () => uploader.remove(job), child: const Text('Dismiss')),
        ]),
      ]),
    );
  }
}
