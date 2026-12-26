import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:p4u_core/api/json.dart';

import 'catalog.dart';
import 'photographer.dart';

class ExploreFilters {
  const ExploreFilters({
    this.q,
    this.specialities = const [],
    this.city,
    this.experience,
    this.sort = Sort.newest,
  });

  final String? q;

  /// Speciality slugs, any of them; empty = all.
  final List<String> specialities;
  final String? city;
  final String? experience;
  final Sort sort;

  /// Nullable fields take a function so they can be set back to null.
  ExploreFilters copyWith({
    List<String>? specialities,
    String? Function()? city,
    String? Function()? experience,
    Sort? sort,
  }) =>
      ExploreFilters(
        q: q,
        specialities: specialities ?? this.specialities,
        city: city == null ? this.city : city(),
        experience: experience == null ? this.experience : experience(),
        sort: sort ?? this.sort,
      );
}

typedef ExplorePage = ({List<Photographer> photographers, bool hasMore, int total});
typedef Suggestion = ({String name, String slug, String? avatar, String? city});

/// What the customer app asks the website's API for.
class ClientApi {
  const ClientApi(this._api);

  final ApiClient _api;

  static List<Photographer> _photographers(Json json) =>
      json.list('photographers').map(Photographer.fromJson).toList();

  Future<ExplorePage> explore(ExploreFilters filters, {int page = 1}) async {
    final json = await _api.get('/photographers/explore', query: {
      'q': filters.q?.trim(),
      'speciality': filters.specialities.join(','),
      'location': filters.city,
      'experience': filters.experience,
      if (filters.sort != Sort.newest) 'sort': filters.sort.value,
      if (page > 1) 'page': '$page',
    });
    return (
      photographers: _photographers(json),
      hasMore: json.flag('hasMore'),
      total: json.integer('totalCount'),
    );
  }

  Future<Photographer> photographer(String slug) async {
    final json = await _api.get('/photographers/${Uri.encodeComponent(slug)}');
    return Photographer.fromJson(json.objOrNull('photographer') ?? json);
  }

  Future<List<Photographer>> photographersByIds(List<String> ids) async {
    if (ids.isEmpty) return const [];
    // The API takes a repeated `id` parameter.
    final query = ids.map((id) => 'id=${Uri.encodeQueryComponent(id)}').join('&');
    return _photographers(await _api.get('/photographers?$query'));
  }

  Future<List<Suggestion>> suggest(String q, {String? city}) async {
    final json = await _api.get('/photographers/suggest', query: {'q': q, 'location': city});
    return [
      for (final s in json.list('suggestions'))
        (
          name: s.str('name'),
          slug: s.str('slug'),
          avatar: s.strOrNull('avatar'),
          city: s.strOrNull('locationCity'),
        ),
    ];
  }

  Future<List<(String name, String slug)>> specialities() async {
    final json = await _api.get('/specialities');
    return [for (final s in json.list('specialities')) (s.str('name'), s.str('slug'))];
  }

  Future<Set<String>> savedIds() async =>
      (await _api.get('/bookmark/photographer')).strings('values').toSet();

  /// Saves or unsaves; returns whether the photographer is now saved.
  Future<bool> toggleSaved(String id) async {
    final json = await _api.post('/bookmark/toggle', {'identifier': 'photographer', 'value': id});
    return json.flag('isBookmarked');
  }

  /// Sends an enquiry straight into the photographer's Studio pipeline.
  Future<void> enquire(
    String photographerId, {
    required String name,
    required String phone,
    String? shootType,
    String? eventDate,
    String? venue,
    String? message,
  }) =>
      _api.post('/studio-public/profile/$photographerId/enquiries', {
        'name': name.trim(),
        'phone': phone,
        'shootType': ?shootType,
        'eventDate': ?eventDate,
        if (venue != null && venue.trim().isNotEmpty) 'venue': venue.trim(),
        if (message != null && message.trim().isNotEmpty) 'message': message.trim(),
      });

  /// Counts a tap on "call"; never blocks the call itself.
  Future<void> logCall(String photographerId) async {
    try {
      await _api.post('/photographer/event/contact', {
        'photographerId': photographerId,
        'method': 'call',
      });
    } catch (_) {}
  }
}

final clientApiProvider = Provider((ref) => ClientApi(ref.watch(apiProvider)));

final specialitiesProvider =
    FutureProvider((ref) => ref.watch(clientApiProvider).specialities(), retry: (_, _) => null);

final featuredProvider = FutureProvider.autoDispose.family<List<Photographer>, String?>(
  (ref, city) async {
    final page = await ref.watch(clientApiProvider).explore(ExploreFilters(city: city));
    return page.photographers.take(8).toList();
  },
  retry: (_, _) => null,
);
