import 'dart:async';
import 'dart:convert';
import 'dart:io';
import 'dart:math';

import 'package:background_downloader/background_downloader.dart';
import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';

/// Background Contact Sheet uploads.
///
/// Flow (same as the web's SheetUploader):
/// 1. POST /studio/contact-sheets/:id/uploads with up to 50 files -> one GCS
///    resumable session URL ("ticket") per accepted file.
/// 2. Each file is PUT straight to its session URL by background_downloader
///    (WorkManager; keeps going when the app is backgrounded or killed).
/// 3. When every file of a batch has finished, POST .../uploads/complete with
///    the photo ids that made it.
///
/// Jobs are persisted to a JSON file so pending batches, paused uploads and
/// unsent "complete" calls survive an app restart.
class SheetUploader extends ChangeNotifier {
  SheetUploader._();

  static final instance = SheetUploader._();

  /// Files per "request upload links" call (SHEET_UPLOAD_BATCH).
  static const batchSize = 50;

  /// One file can be up to 200 MB (MAX_SHEET_FILE_BYTES).
  static const maxFileBytes = 200 * 1024 * 1024;

  static const downloadsGroup = 'sheet-downloads';

  /// Set by the app to open /uploads when a notification is tapped.
  VoidCallback? onOpenUploads;

  /// Emits a sheet id whenever photos for it reach the server, so an open
  /// sheet screen can reload.
  final _changes = StreamController<String>.broadcast();
  Stream<String> get changes => _changes.stream;

  ApiClient? _api;
  final List<UploadJob> _jobs = [];
  final Map<String, (UploadJob, UploadItem)> _byTask = {};
  final Set<String> _groups = {};
  bool _ready = false;
  Future<void>? _initializing;
  Timer? _saveTimer;
  Timer? _notifyTimer;
  Timer? _retryTimer;
  File? _storeFile;

  List<UploadJob> get jobs => List.unmodifiable(_jobs.reversed);
  List<UploadJob> jobsFor(String sheetId) => _jobs.where((j) => j.sheetId == sheetId).toList().reversed.toList();
  bool get hasActive => _jobs.any((j) => j.isActive);

  static String groupFor(String sheetId) => 'sheet_$sheetId';

  // -------------------------------------------------------------------------
  // Setup
  // -------------------------------------------------------------------------

  /// Call once at startup, after the token store is loaded.
  Future<void> init(ApiClient api) {
    _api = api;
    return _initializing ??= _init();
  }

  Future<void> _init() async {
    try {
      await FileDownloader().configure(
        globalConfig: [
          // At most 4 transfers per sheet and 6 overall (native queue, so it
          // keeps draining while the app is in the background).
          (Config.holdingQueue, (6, null, 4)),
        ],
        androidConfig: [
          // Large RAW files: run as a foreground service so Android doesn't
          // stop them after WorkManager's 10-minute limit.
          (Config.runInForegroundIfFileLargerThan, 20),
        ],
      );
    } catch (error) {
      debugPrint('[uploads] configure failed: $error');
    }
    FileDownloader().configureNotificationForGroup(
      downloadsGroup,
      running: const TaskNotification('Downloading {filename}', '{progress} · {timeRemaining} left'),
      complete: const TaskNotification('Downloaded {filename}', 'Saved to Downloads/Photographers4U'),
      error: const TaskNotification("Couldn't download {filename}", 'Open the app to try again'),
      progressBar: true,
    );
    await _load();
    for (final job in _jobs) {
      _ensureGroup(job);
      for (final item in job.items) {
        if (item.taskId != null) _byTask[item.taskId!] = (job, item);
      }
    }
    try {
      await FileDownloader().trackTasks();
      await FileDownloader().resumeFromBackground();
    } catch (error) {
      debugPrint('[uploads] tracking failed: $error');
    }
    _ready = true;
    await _reconcile();
    // Tasks the OS killed with the app: back into the native queue.
    Timer(const Duration(seconds: 5), () async {
      try {
        await FileDownloader().rescheduleKilledTasks();
      } catch (_) {}
    });
    notifyListeners();
  }

  void _ensureGroup(UploadJob job) {
    final group = groupFor(job.sheetId);
    if (!_groups.add(group)) return;
    final title = job.sheetTitle;
    FileDownloader()
      ..registerCallbacks(
        group: group,
        taskStatusCallback: _onStatus,
        taskProgressCallback: _onProgress,
        taskNotificationTapCallback: (_, _) => onOpenUploads?.call(),
      )
      ..configureNotificationForGroup(
        group,
        running: TaskNotification('Uploading to $title', '{numFinished} of {numTotal} photos'),
        complete: TaskNotification('Photos uploaded', '{numFinished} photos added to $title'),
        error: TaskNotification("Some photos didn't upload", '{numFailed} failed in $title. Tap to retry.'),
        progressBar: true,
        groupNotificationId: group,
      );
  }

  /// Squares saved jobs with what the downloader did while we were away.
  Future<void> _reconcile() async {
    for (final job in List.of(_jobs)) {
      for (final item in job.items.where((i) => i.state == UpState.queued || i.state == UpState.running)) {
        final taskId = item.taskId;
        if (taskId == null) {
          item.state = UpState.pending;
          continue;
        }
        TaskRecord? record;
        try {
          record = await FileDownloader().database.recordForId(taskId);
        } catch (_) {}
        if (record != null && record.status.isFinalState) {
          _applyStatus(job, item, record.status, error: record.exception?.description);
          continue;
        }
        Task? live;
        try {
          live = await FileDownloader().taskForId(taskId);
        } catch (_) {}
        if (live == null && record == null && !job.paused) {
          // Lost (e.g. the app was force-stopped before WorkManager took it).
          await _enqueueItem(job, item);
        }
      }
      for (final batch in job.items.map((i) => i.batch).whereType<int>().toSet()) {
        unawaited(_maybeFinishBatch(job, batch));
      }
      unawaited(_pump(job));
    }
    _scheduleSave();
  }

  // -------------------------------------------------------------------------
  // Public actions
  // -------------------------------------------------------------------------

  /// Starts uploading [files] to a sheet. Files the server can't take come
  /// back as rejected items on the job.
  Future<UploadJob> start({
    required String sheetId,
    required String sheetTitle,
    required String kind,
    String? setName,
    required List<PickedPhoto> files,
    List<UploadItem> rejected = const [],
  }) async {
    if (_initializing != null) await _initializing;
    final job = UploadJob(
      id: _newId(),
      sheetId: sheetId,
      sheetTitle: sheetTitle,
      kind: kind,
      setName: setName,
      createdAt: DateTime.now(),
      items: [
        for (final f in files)
          UploadItem(id: _newId(), source: f.source, name: f.name, size: f.size, type: f.type),
        ...rejected,
      ],
    );
    _jobs.add(job);
    _ensureGroup(job);
    _scheduleSave(now: true);
    notifyListeners();
    try {
      await FileDownloader().permissions.request(PermissionType.notifications);
    } catch (_) {}
    unawaited(_pump(job));
    return job;
  }

  Future<void> pause(UploadJob job) async {
    if (!job.isActive) return;
    job.paused = true;
    final ids = <String>[];
    for (final item in job.items) {
      if (item.state == UpState.queued || item.state == UpState.running) {
        item.state = UpState.paused;
        if (item.taskId != null) ids.add(item.taskId!);
      }
    }
    if (ids.isNotEmpty) await FileDownloader().cancelTasksWithIds(ids);
    _changed();
  }

  Future<void> resume(UploadJob job) async {
    job.paused = false;
    job.error = null;
    for (final item in job.items.where((i) => i.state == UpState.paused)) {
      if (item.uploadUrl != null) {
        await _enqueueItem(job, item);
      } else {
        item.state = UpState.pending;
      }
    }
    _changed();
    unawaited(_pump(job));
  }

  /// Stops the job, keeps what already uploaded, and removes the photos the
  /// server was told about but never received.
  Future<void> cancel(UploadJob job) async {
    job.paused = false;
    final ids = <String>[];
    for (final item in job.items) {
      if (!item.state.isFinal) {
        if (item.taskId != null && (item.state == UpState.queued || item.state == UpState.running)) {
          ids.add(item.taskId!);
        }
        item.state = UpState.canceled;
        _deleteCachedCopy(item);
      }
    }
    if (ids.isNotEmpty) await FileDownloader().cancelTasksWithIds(ids);
    _changed();
    for (final batch in job.items.map((i) => i.batch).whereType<int>().toSet()) {
      await _maybeFinishBatch(job, batch);
    }
    // Placeholders for files that never arrived.
    final orphanIds = job.items
        .where((i) => i.state == UpState.canceled && i.photoId != null)
        .map((i) => i.photoId!)
        .toList();
    final api = _api;
    if (api != null && orphanIds.isNotEmpty) {
      final path = job.kind == 'edit' ? 'edits' : 'photos';
      for (var i = 0; i < orphanIds.length; i += 500) {
        try {
          await api.post('/studio/contact-sheets/${job.sheetId}/$path/delete', {
            'photoIds': orphanIds.sublist(i, min(i + 500, orphanIds.length)),
          });
        } catch (error) {
          debugPrint('[uploads] cleanup failed: $error');
        }
      }
      _changes.add(job.sheetId);
    }
  }

  /// Tries failed files again (same upload link when the server gave one).
  Future<void> retryFailed(UploadJob job) async {
    job.paused = false;
    job.error = null;
    for (final item in job.items.where((i) => i.state == UpState.failed)) {
      item.error = null;
      if (item.uploadUrl != null) {
        await _enqueueItem(job, item);
      } else {
        item.state = UpState.pending;
      }
    }
    _changed();
    unawaited(_pump(job));
  }

  /// Removes finished jobs from the list.
  void clearFinished() {
    _jobs.removeWhere((j) => !j.isActive && !j.hasUnsentComplete);
    _changed();
  }

  void remove(UploadJob job) {
    if (job.isActive) return;
    _jobs.remove(job);
    _changed();
  }

  /// Sign-out: stop everything and forget it (the next account mustn't see
  /// or finish this one's uploads).
  Future<void> reset() async {
    _retryTimer?.cancel();
    for (final group in _groups) {
      try {
        await FileDownloader().cancelAll(group: group);
        await FileDownloader().database.deleteAllRecords(group: group);
      } catch (_) {}
    }
    for (final job in _jobs) {
      for (final item in job.items) {
        _deleteCachedCopy(item);
      }
    }
    _jobs.clear();
    _byTask.clear();
    _scheduleSave(now: true);
    notifyListeners();
  }

  // -------------------------------------------------------------------------
  // Batching
  // -------------------------------------------------------------------------

  Future<void> _pump(UploadJob job) async {
    if (!_ready || job.requesting || job.paused || !_jobs.contains(job)) return;
    final api = _api;
    if (api == null) return;
    final inFlight = job.items.where((i) => i.state == UpState.queued || i.state == UpState.running).length;
    // Keep at most two batches in flight so links don't sit unused.
    if (inFlight > batchSize) return;
    final pending = job.items.where((i) => i.state == UpState.pending).take(batchSize).toList();
    if (pending.isEmpty) return;

    job.requesting = true;
    var ok = false;
    _changed();
    try {
      final res = await api.post('/studio/contact-sheets/${job.sheetId}/uploads', {
        'kind': job.kind,
        'setName': job.kind == 'original' ? job.setName : null,
        'files': [
          for (final item in pending) {'name': item.name, 'size': item.size, 'type': item.type},
        ],
      });
      job.error = null;
      final batch = job.nextBatch++;
      final waiting = <String, List<UploadItem>>{};
      for (final item in pending) {
        (waiting[item.name] ??= []).add(item);
      }
      for (final r in res.list('rejected')) {
        final list = waiting[r.str('name')];
        if (list == null || list.isEmpty) continue;
        final item = list.removeAt(0);
        item
          ..state = UpState.rejected
          ..error = r.str('reason', 'Not accepted');
        _deleteCachedCopy(item);
      }
      for (final t in res.list('tickets')) {
        final list = waiting[t.str('name')];
        if (list == null || list.isEmpty) continue;
        final item = list.removeAt(0);
        item
          ..photoId = t.str('photoId')
          ..uploadUrl = t.str('uploadUrl')
          ..batch = batch;
      }
      // Anything the server neither accepted nor rejected.
      for (final list in waiting.values) {
        for (final item in list.where((i) => i.uploadUrl == null)) {
          item
            ..state = UpState.rejected
            ..error = 'Not accepted';
        }
      }
      _scheduleSave(now: true);
      for (final item in pending.where((i) => i.uploadUrl != null && i.state == UpState.pending)) {
        await _enqueueItem(job, item);
      }
      ok = true;
    } on ApiException catch (error) {
      job.error = error.message;
      final status = error.status;
      if (status != null && status >= 400 && status < 500 && status != 408 && status != 429 && status != 401) {
        // Plan, closed sheet, bad input: retrying won't help.
        for (final item in job.items.where((i) => i.state == UpState.pending)) {
          item
            ..state = UpState.failed
            ..error = error.message;
          _deleteCachedCopy(item);
        }
      } else {
        _scheduleRetry();
      }
    } finally {
      job.requesting = false;
      _changed();
    }
    // Next batch, if there's room (after an error, the retry timer does it).
    if (ok) unawaited(_pump(job));
  }

  void _scheduleRetry() {
    _retryTimer?.cancel();
    _retryTimer = Timer(const Duration(seconds: 30), () {
      for (final job in List.of(_jobs)) {
        unawaited(_pump(job));
        for (final batch in job.items.map((i) => i.batch).whereType<int>().toSet()) {
          unawaited(_maybeFinishBatch(job, batch));
        }
      }
    });
  }

  Future<void> _enqueueItem(UploadJob job, UploadItem item) async {
    final url = item.uploadUrl;
    if (url == null) return;
    _ensureGroup(job);
    final group = groupFor(job.sheetId);
    final mime = item.type.isEmpty ? 'application/octet-stream' : item.type;
    final meta = jsonEncode({'sheetId': job.sheetId, 'photoId': item.photoId, 'jobId': job.id, 'itemId': item.id});
    // GCS takes the bytes as-is; no Content-Disposition on the PUT.
    const headers = {'Content-Disposition': ''};
    try {
      final UploadTask task;
      if (item.source.startsWith('content://')) {
        task = UriUploadTask(
          fileUri: Uri.parse(item.source),
          filename: item.name,
          url: url,
          httpRequestMethod: 'PUT',
          post: 'binary',
          mimeType: mime,
          headers: headers,
          group: group,
          updates: Updates.statusAndProgress,
          retries: 3,
          metaData: meta,
          displayName: item.name,
        );
      } else {
        final (base, directory, filename) = await Task.split(filePath: item.source);
        task = UploadTask(
          url: url,
          filename: filename,
          directory: directory,
          baseDirectory: base,
          httpRequestMethod: 'PUT',
          post: 'binary',
          mimeType: mime,
          headers: headers,
          group: group,
          updates: Updates.statusAndProgress,
          retries: 3,
          metaData: meta,
          displayName: item.name,
        );
      }
      if (item.taskId != null) _byTask.remove(item.taskId);
      item
        ..taskId = task.taskId
        ..state = UpState.queued
        ..progress = 0
        ..error = null;
      _byTask[task.taskId] = (job, item);
      final ok = await FileDownloader().enqueue(task);
      if (!ok) {
        item
          ..state = UpState.failed
          ..error = "Couldn't start the upload";
      }
    } catch (error) {
      item
        ..state = UpState.failed
        ..error = 'File is no longer available';
      debugPrint('[uploads] enqueue failed: $error');
    }
    _changed();
  }

  Future<void> _maybeFinishBatch(UploadJob job, int batch) async {
    final api = _api;
    if (api == null) return;
    final items = job.items.where((i) => i.batch == batch).toList();
    if (items.isEmpty || items.any((i) => !i.state.isFinal)) return;
    final ids = items.where((i) => i.state == UpState.done && !i.notified && i.photoId != null).map((i) => i.photoId!).toList();
    if (ids.isEmpty || job.finishing.contains(batch)) return;
    job.finishing.add(batch);
    try {
      await api.post('/studio/contact-sheets/${job.sheetId}/uploads/complete', {'kind': job.kind, 'photoIds': ids});
      for (final item in items) {
        if (ids.contains(item.photoId)) item.notified = true;
      }
      _changes.add(job.sheetId);
      _changed();
    } on ApiException catch (error) {
      if (error.isNotFound) {
        // Sheet deleted: nothing to tell.
        for (final item in items) {
          item.notified = true;
        }
      } else {
        _scheduleRetry();
      }
    } finally {
      job.finishing.remove(batch);
    }
  }

  // -------------------------------------------------------------------------
  // Downloader callbacks
  // -------------------------------------------------------------------------

  (UploadJob, UploadItem)? _find(Task task) {
    final hit = _byTask[task.taskId];
    if (hit != null) return hit;
    try {
      final meta = jsonDecode(task.metaData) as Map;
      final job = _jobs.firstWhere((j) => j.id == meta['jobId']);
      final item = job.items.firstWhere((i) => i.id == meta['itemId']);
      if (item.taskId != task.taskId) return null; // an older attempt
      return (job, item);
    } catch (_) {
      return null;
    }
  }

  void _onStatus(TaskStatusUpdate update) {
    final hit = _find(update.task);
    if (hit == null) return;
    final (job, item) = hit;
    var error = update.exception?.description;
    if (update.responseStatusCode != null && update.responseStatusCode! >= 400) {
      error = 'Upload failed (${update.responseStatusCode})';
    }
    _applyStatus(job, item, update.status, error: error);
  }

  void _applyStatus(UploadJob job, UploadItem item, TaskStatus status, {String? error}) {
    switch (status) {
      case TaskStatus.enqueued:
      case TaskStatus.waitingToRetry:
        if (item.state != UpState.paused) item.state = UpState.queued;
      case TaskStatus.running:
        if (item.state != UpState.paused) item.state = UpState.running;
      case TaskStatus.complete:
        item
          ..state = UpState.done
          ..progress = 1
          ..error = null;
        _deleteCachedCopy(item);
      case TaskStatus.failed:
      case TaskStatus.notFound:
        item
          ..state = UpState.failed
          ..error = error ?? 'Upload failed';
      case TaskStatus.canceled:
        // Our own pause/cancel set the state already.
        if (item.state != UpState.paused && item.state != UpState.canceled) {
          item
            ..state = UpState.failed
            ..error = 'Stopped';
        }
      case TaskStatus.paused:
        item.state = UpState.paused;
    }
    _changed();
    if (item.state.isFinal && item.batch != null) {
      unawaited(_maybeFinishBatch(job, item.batch!));
      unawaited(_pump(job));
    }
  }

  void _onProgress(TaskProgressUpdate update) {
    final hit = _find(update.task);
    if (hit == null) return;
    final (_, item) = hit;
    final p = update.progress;
    if (p >= 0 && p <= 1) {
      item.progress = p;
      _notifySoon();
    }
  }

  // -------------------------------------------------------------------------
  // Persistence
  // -------------------------------------------------------------------------

  Future<File> _file() async {
    if (_storeFile != null) return _storeFile!;
    final dir = await Task.baseDirectoryPath(BaseDirectory.applicationSupport);
    return _storeFile = File('$dir/sheet_uploads.json');
  }

  Future<void> _load() async {
    try {
      final file = await _file();
      if (!await file.exists()) return;
      final data = jsonDecode(await file.readAsString());
      if (data is! List) return;
      _jobs
        ..clear()
        ..addAll(data.whereType<Map>().map((m) => UploadJob.fromJson(m.cast<String, dynamic>())));
    } catch (error) {
      debugPrint('[uploads] load failed: $error');
    }
  }

  void _scheduleSave({bool now = false}) {
    _saveTimer?.cancel();
    if (now) {
      unawaited(_save());
    } else {
      _saveTimer = Timer(const Duration(milliseconds: 400), () => unawaited(_save()));
    }
  }

  Future<void> _save() async {
    try {
      final file = await _file();
      final tmp = File('${file.path}.tmp');
      await tmp.writeAsString(jsonEncode([for (final j in _jobs) j.toJson()]));
      await tmp.rename(file.path);
    } catch (error) {
      debugPrint('[uploads] save failed: $error');
    }
  }

  void _changed() {
    _scheduleSave();
    _notifySoon();
  }

  /// Progress events are frequent: repaint at most ~5 times a second.
  void _notifySoon() {
    if (_notifyTimer?.isActive ?? false) return;
    _notifyTimer = Timer(const Duration(milliseconds: 200), notifyListeners);
  }

  /// file_picker copies picks into the app cache; drop the copy once done.
  void _deleteCachedCopy(UploadItem item) {
    final source = item.source;
    if (source.startsWith('content://') || !source.contains('/cache/')) return;
    unawaited(File(source).delete().then((_) {}, onError: (_) {}));
  }

  static final _random = Random();
  static String _newId() =>
      '${DateTime.now().microsecondsSinceEpoch.toRadixString(36)}${_random.nextInt(1 << 30).toRadixString(36)}';
}

// ---------------------------------------------------------------------------
// Models
// ---------------------------------------------------------------------------

enum UpState {
  /// Waiting for an upload link from the server.
  pending,
  queued,
  running,
  paused,
  done,
  failed,

  /// Turned down (not a photo, RAW not in plan, storage full…).
  rejected,
  canceled;

  bool get isFinal => this == done || this == failed || this == rejected || this == canceled;
}

/// A file chosen for upload: a local path (file_picker's cached copy) or a
/// `content://` URI.
class PickedPhoto {
  const PickedPhoto({required this.source, required this.name, required this.size, required this.type});

  final String source;
  final String name;
  final int size;
  final String type;
}

class UploadItem {
  UploadItem({
    required this.id,
    required this.source,
    required this.name,
    required this.size,
    required this.type,
    this.state = UpState.pending,
    this.photoId,
    this.uploadUrl,
    this.taskId,
    this.batch,
    this.notified = false,
    this.error,
    this.progress = 0,
  });

  final String id;
  final String source;
  final String name;
  final int size;
  final String type;
  UpState state;
  String? photoId;
  String? uploadUrl;
  String? taskId;
  int? batch;

  /// The server was told it arrived (uploads/complete).
  bool notified;
  String? error;
  double progress;

  int get bytesSent => state == UpState.done ? size : (size * progress).round();

  Json toJson() => {
        'id': id,
        'source': source,
        'name': name,
        'size': size,
        'type': type,
        // A running upload restarts from the queue after a restart.
        'state': (state == UpState.running ? UpState.queued : state).name,
        'photoId': photoId,
        'uploadUrl': uploadUrl,
        'taskId': taskId,
        'batch': batch,
        'notified': notified,
        'error': error,
        'progress': state == UpState.done ? 1.0 : 0.0,
      };

  factory UploadItem.fromJson(Json json) => UploadItem(
        id: json.str('id'),
        source: json.str('source'),
        name: json.str('name'),
        size: json.integer('size'),
        type: json.str('type'),
        state: UpState.values.asNameMap()[json.str('state')] ?? UpState.pending,
        photoId: json.strOrNull('photoId'),
        uploadUrl: json.strOrNull('uploadUrl'),
        taskId: json.strOrNull('taskId'),
        batch: json['batch'] is int ? json['batch'] as int : null,
        notified: json.flag('notified'),
        error: json.strOrNull('error'),
        progress: json.number('progress'),
      );
}

class UploadJob {
  UploadJob({
    required this.id,
    required this.sheetId,
    required this.sheetTitle,
    required this.kind,
    required this.setName,
    required this.createdAt,
    required this.items,
    this.paused = false,
    this.nextBatch = 0,
    this.error,
  });

  final String id;
  final String sheetId;
  final String sheetTitle;

  /// "original" or "edit".
  final String kind;
  final String? setName;
  final DateTime createdAt;
  final List<UploadItem> items;
  bool paused;
  int nextBatch;

  /// Last error asking for upload links (shown on the job).
  String? error;

  // Not persisted.
  bool requesting = false;
  final Set<int> finishing = {};

  int get total => items.length;
  int count(UpState state) => items.where((i) => i.state == state).length;
  int get done => count(UpState.done);
  int get failed => count(UpState.failed);
  int get rejected => count(UpState.rejected);
  int get canceled => count(UpState.canceled);
  int get bytesTotal => items.where((i) => i.state != UpState.rejected).fold(0, (sum, i) => sum + i.size);
  int get bytesSent => items.fold(0, (sum, i) => sum + i.bytesSent);
  double get fraction => bytesTotal == 0 ? (isActive ? 0 : 1) : (bytesSent / bytesTotal).clamp(0, 1);
  bool get isActive => items.any((i) => !i.state.isFinal);
  bool get isRunning => isActive && !paused;
  bool get hasUnsentComplete => items.any((i) => i.state == UpState.done && !i.notified);

  Json toJson() => {
        'id': id,
        'sheetId': sheetId,
        'sheetTitle': sheetTitle,
        'kind': kind,
        'setName': setName,
        'createdAt': createdAt.toIso8601String(),
        'paused': paused,
        'nextBatch': nextBatch,
        'error': error,
        'items': [for (final i in items) i.toJson()],
      };

  factory UploadJob.fromJson(Json json) => UploadJob(
        id: json.str('id'),
        sheetId: json.str('sheetId'),
        sheetTitle: json.str('sheetTitle'),
        kind: json.str('kind', 'original'),
        setName: json.strOrNull('setName'),
        createdAt: json.date('createdAt') ?? DateTime.now(),
        paused: json.flag('paused'),
        nextBatch: json.integer('nextBatch'),
        error: json.strOrNull('error'),
        items: json.list('items').map(UploadItem.fromJson).toList(),
      );
}

// ---------------------------------------------------------------------------
// Downloads (originals and zips) to Downloads/Photographers4U
// ---------------------------------------------------------------------------

/// The studio routes answer with a 302 to a short-lived signed URL; read it
/// with our bearer token, then hand the signed URL to the downloader (which
/// must not send our token to storage).
Future<String> resolveSignedUrl(ApiClient api, String path) async {
  try {
    final response = await api.dio.get<dynamic>(
      path,
      options: Options(
        followRedirects: false,
        validateStatus: (status) => status != null && status < 400,
      ),
    );
    final location = response.headers.value('location');
    if (location == null || location.isEmpty) throw ApiException('Download link not available.');
    return location;
  } catch (error) {
    throw ApiException.from(error);
  }
}

/// Downloads [url] in the background and moves it to Downloads. Resolves
/// with the shared-storage path, or throws.
Future<String> downloadToDevice(String url, String filename) async {
  final safeName = filename.replaceAll(RegExp(r'[\\/:*?"<>|]+'), '_');
  final task = DownloadTask(
    url: url,
    filename: safeName,
    directory: 'sheet_downloads',
    baseDirectory: BaseDirectory.applicationSupport,
    group: SheetUploader.downloadsGroup,
    updates: Updates.statusAndProgress,
    retries: 3,
    displayName: safeName,
  );
  final result = await FileDownloader().download(task);
  if (result.status != TaskStatus.complete) {
    throw ApiException(result.exception?.description ?? "Couldn't download $safeName.");
  }
  final moved = await FileDownloader().moveToSharedStorage(task, SharedStorage.downloads, directory: 'Photographers4U');
  if (moved == null) throw ApiException("Downloaded, but couldn't save to Downloads.");
  return moved;
}
