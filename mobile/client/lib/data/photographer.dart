import 'package:p4u_core/api/json.dart';
import 'package:p4u_core/ui/format.dart';

class Speciality {
  const Speciality(this.name, [this.startingPrice]);

  final String name;
  final num? startingPrice;

  /// Lists send plain names; the profile sends objects with prices.
  static Speciality from(dynamic value) {
    if (value is Map) {
      final json = value.cast<String, dynamic>();
      final price = json.numOrNull('startingPrice');
      return Speciality(json.str('name'), price != null && price > 0 ? price : null);
    }
    return Speciality('$value');
  }
}

class Photographer {
  const Photographer({
    required this.id,
    required this.slug,
    required this.name,
    this.avatar,
    this.city,
    this.specialities = const [],
    this.experience,
    this.verified = false,
    this.uploads = const [],
    this.bio,
    this.phone,
  });

  factory Photographer.fromJson(Json json) {
    final specialities = json['specialities'];
    final years = json.strOrNull('experienceYears');
    final contact = json['contact'];
    return Photographer(
      id: json.str('id'),
      slug: json.str('slug'),
      name: json.str('name', 'Photographer'),
      avatar: json.strOrNull('avatar'),
      city: json.strOrNull('locationCity'),
      specialities: specialities is List ? specialities.map(Speciality.from).toList() : const [],
      experience: years == null || years == '0' ? null : '$years yrs',
      verified: json.str('status') == 'approved',
      uploads: [for (final u in json.list('uploads')) ?u.strOrNull('imageUrl')],
      bio: json.strOrNull('bio'),
      phone: contact is String
          ? contact
          : json.obj('contact').strOrNull('phone') ?? json.obj('contact').strOrNull('phoneNumber'),
    );
  }

  final String id;
  final String slug;
  final String name;
  final String? avatar;
  final String? city;
  final List<Speciality> specialities;
  final String? experience;
  final bool verified;
  final List<String> uploads;
  final String? bio;

  /// Only sent to signed-in users, and only when the photographer shares it.
  final String? phone;

  String? get cover => uploads.firstOrNull ?? avatar;
  String? get speciality => specialities.firstOrNull?.name;

  /// "₹25,000", from the cheapest priced speciality.
  String? get startingPrice {
    final prices = [for (final s in specialities) ?s.startingPrice];
    if (prices.isEmpty) return null;
    return Fmt.inr(prices.reduce((a, b) => a < b ? a : b));
  }
}

/// The card fields the Saved tab's on-device lists need, so they show offline.
class CardSnapshot {
  const CardSnapshot({
    required this.id,
    required this.slug,
    required this.name,
    this.cover,
    this.city,
    this.speciality,
    this.experience,
    this.startingPrice,
    this.sentAt,
    this.shoot,
    this.eventDate,
  });

  factory CardSnapshot.of(Photographer p, {DateTime? sentAt, String? shoot, String? eventDate}) =>
      CardSnapshot(
        id: p.id,
        slug: p.slug,
        name: p.name,
        cover: p.cover,
        city: p.city,
        speciality: p.speciality,
        experience: p.experience,
        startingPrice: p.startingPrice,
        sentAt: sentAt,
        shoot: shoot,
        eventDate: eventDate,
      );

  factory CardSnapshot.fromJson(Json json) => CardSnapshot(
        id: json.str('id'),
        slug: json.str('slug'),
        name: json.str('name'),
        cover: json.strOrNull('cover'),
        city: json.strOrNull('city'),
        speciality: json.strOrNull('speciality'),
        experience: json.strOrNull('experience'),
        startingPrice: json.strOrNull('startingPrice'),
        sentAt: json.date('sentAt'),
        shoot: json.strOrNull('shoot'),
        eventDate: json.strOrNull('eventDate'),
      );

  final String id;
  final String slug;
  final String name;
  final String? cover;
  final String? city;
  final String? speciality;
  final String? experience;
  final String? startingPrice;

  /// Set on enquiries only.
  final DateTime? sentAt;
  final String? shoot;
  final String? eventDate;

  Json toJson() => {
        'id': id,
        'slug': slug,
        'name': name,
        'cover': cover,
        'city': city,
        'speciality': speciality,
        'experience': experience,
        'startingPrice': startingPrice,
        'sentAt': sentAt?.toUtc().toIso8601String(),
        'shoot': shoot,
        'eventDate': eventDate,
      };
}

/// "Baby Shoot" -> "baby-shoot", the website's speciality slugs.
String slugify(String name) =>
    name.toLowerCase().replaceAll(RegExp(r'[^a-z0-9]+'), '-').replaceAll(RegExp(r'^-|-$'), '');
