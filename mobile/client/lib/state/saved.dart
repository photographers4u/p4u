import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../data/client_api.dart';
import '../data/photographer.dart';
import 'session.dart';

/// Saved photographer ids, shared with the website's heart button. One source
/// of truth, so every heart on screen agrees.
class SavedController extends Notifier<Set<String>> {
  final _pending = <String>{};

  ClientApi get _api => ref.read(clientApiProvider);

  @override
  Set<String> build() {
    final id = ref.watch(userProvider.select((u) => u?.id));
    if (id != null) unawaited(Future.microtask(refresh));
    return const {};
  }

  Future<void> refresh() async {
    final user = ref.read(userProvider)?.id;
    if (user == null) return;
    try {
      final ids = await _api.savedIds();
      if (ref.mounted && ref.read(userProvider)?.id == user) state = ids;
    } catch (_) {
      // Keep what we have; the next refresh retries.
    }
  }

  void _flip(String id, bool on) => state = on ? {...state, id} : ({...state}..remove(id));

  /// Returns false when the change couldn't be saved. Needs a signed-in user.
  Future<bool> toggle(String id) async {
    if (!_pending.add(id)) return true; // double tap mid-request
    final was = state.contains(id);
    _flip(id, !was);
    try {
      _flip(id, await _api.toggleSaved(id)); // trust the server's answer
      return true;
    } catch (_) {
      _flip(id, was);
      return false;
    } finally {
      _pending.remove(id);
    }
  }

  /// Right after signing in: saves, but never unsaves something already saved.
  Future<bool> saveAfterSignIn(String id) async {
    await refresh();
    return state.contains(id) ? true : toggle(id);
  }
}

final savedProvider = NotifierProvider<SavedController, Set<String>>(SavedController.new);

/// Cards for the saved ids. Unsaving hides a row without reloading the rest.
class SavedCards extends AsyncNotifier<List<Photographer>> {
  @override
  Future<List<Photographer>> build() async {
    final ids = ref.watch(savedProvider);
    final have = state.value ?? const <Photographer>[];
    if ({for (final p in have) p.id}.containsAll(ids)) {
      return have.where((p) => ids.contains(p.id)).toList();
    }
    return _fetch(ids);
  }

  Future<List<Photographer>> _fetch(Set<String> ids) =>
      ref.read(clientApiProvider).photographersByIds(ids.toList());

  /// Pull to refresh: fetches every card again, keeping them if that fails.
  Future<void> reload() async {
    await ref.read(savedProvider.notifier).refresh();
    if (!ref.mounted) return;
    final next = await AsyncValue.guard(() => _fetch(ref.read(savedProvider)));
    if (ref.mounted && (next.hasValue || !state.hasValue)) state = next;
  }
}

final savedCardsProvider = AsyncNotifierProvider.autoDispose<SavedCards, List<Photographer>>(
  SavedCards.new,
  retry: (_, _) => null,
);
