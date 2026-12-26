import 'dart:async';
import 'dart:convert';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/json.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../data/photographer.dart';

/// Kept on this phone only, no account needed: chosen city, recent searches,
/// recently viewed photographers and enquiries sent from here.
class Prefs {
  const Prefs({
    this.onboarded = false,
    this.city,
    this.recents = const [],
    this.viewed = const [],
    this.enquired = const [],
  });

  factory Prefs.fromJson(Json json) => Prefs(
        onboarded: json.flag('onboarded'),
        city: json.strOrNull('city'),
        recents: json.strings('recents'),
        viewed: json.list('viewed').map(CardSnapshot.fromJson).toList(),
        enquired: json.list('enquired').map(CardSnapshot.fromJson).toList(),
      );

  final bool onboarded;

  /// null = All India
  final String? city;
  final List<String> recents;
  final List<CardSnapshot> viewed;
  final List<CardSnapshot> enquired;

  String get place => city ?? 'All India';

  Json toJson() => {
        'onboarded': onboarded,
        'city': city,
        'recents': recents,
        'viewed': [for (final v in viewed) v.toJson()],
        'enquired': [for (final e in enquired) e.toJson()],
      };
}

/// Overridden in main() once loaded, so the first frame already has prefs.
final sharedPreferencesProvider =
    Provider<SharedPreferences>((ref) => throw UnimplementedError());

class PrefsController extends Notifier<Prefs> {
  static const _key = 'p4u.prefs.v1';
  static const _maxRecents = 6;
  static const _maxViewed = 30;
  static const _maxEnquired = 50;

  late final SharedPreferences _store = ref.read(sharedPreferencesProvider);

  @override
  Prefs build() {
    final raw = _store.getString(_key);
    if (raw == null) return const Prefs();
    try {
      return Prefs.fromJson((jsonDecode(raw) as Map).cast<String, dynamic>());
    } catch (_) {
      return const Prefs();
    }
  }

  void _set({
    bool? onboarded,
    String? Function()? city,
    List<String>? recents,
    List<CardSnapshot>? viewed,
    List<CardSnapshot>? enquired,
  }) {
    state = Prefs(
      onboarded: onboarded ?? state.onboarded,
      city: city == null ? state.city : city(),
      recents: recents ?? state.recents,
      viewed: viewed ?? state.viewed,
      enquired: enquired ?? state.enquired,
    );
    unawaited(_store.setString(_key, jsonEncode(state.toJson())));
  }

  void finishOnboarding() => _set(onboarded: true);

  void setCity(String? city) => _set(city: () => city);

  void addRecent(String query) {
    final q = query.trim();
    if (q.length < 2) return;
    _set(
      recents: [
        q,
        ...state.recents.where((r) => r.toLowerCase() != q.toLowerCase()),
      ].take(_maxRecents).toList(),
    );
  }

  void clearRecents() => _set(recents: const []);

  void addViewed(Photographer p) => _set(
        viewed: [CardSnapshot.of(p), ...state.viewed.where((v) => v.id != p.id)]
            .take(_maxViewed)
            .toList(),
      );

  void addEnquired(Photographer p, {String? shoot, String? eventDate}) => _set(
        enquired: [
          CardSnapshot.of(p, sentAt: DateTime.now(), shoot: shoot, eventDate: eventDate),
          ...state.enquired.where((e) => e.id != p.id),
        ].take(_maxEnquired).toList(),
      );
}

final prefsProvider = NotifierProvider<PrefsController, Prefs>(PrefsController.new);
