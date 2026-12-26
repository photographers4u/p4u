import 'package:p4u_core/api/json.dart';

/// Mirrors src/lib/studio-permissions.ts.
abstract final class Perm {
  static const studioManage = 'studio.manage';
  static const settingsManage = 'settings.manage';
  static const teamManage = 'team.manage';
  static const billingManage = 'billing.manage';
  static const projectsView = 'projects.view';
  static const productionManage = 'production.manage';
  static const scheduleView = 'schedule.view';
  static const dataManage = 'data.manage';
}

class StudioChoice {
  const StudioChoice({
    required this.id,
    required this.name,
    required this.role,
    required this.isOwnStudio,
  });

  final String id;
  final String name;
  final String role;
  final bool isOwnStudio;

  factory StudioChoice.fromJson(Json json) => StudioChoice(
        id: json.str('id'),
        name: json.str('name'),
        role: json.str('role'),
        isOwnStudio: json.flag('isOwnStudio'),
      );
}

/// GET /api/mobile/me
class Me {
  const Me({
    required this.userId,
    required this.name,
    required this.email,
    required this.phoneNumber,
    required this.image,
    required this.studioId,
    required this.studioName,
    required this.acceptingEnquiries,
    required this.role,
    required this.isOwnStudio,
    required this.memberId,
    required this.permissions,
    required this.home,
    required this.requestsBadge,
    required this.followUpsBadge,
    required this.studios,
    required this.listing,
    required this.minAppVersion,
  });

  final String userId;
  final String name;
  final String? email;
  final String? phoneNumber;
  final String? image;
  final String? studioId;
  final String? studioName;
  final bool acceptingEnquiries;
  final String? role;
  final bool isOwnStudio;
  final String? memberId;
  final Set<String> permissions;
  final String home;
  final int requestsBadge;
  final int followUpsBadge;
  final List<StudioChoice> studios;
  final Json? listing;
  final String minAppVersion;

  bool get hasStudio => studioId != null;
  bool can(String permission) => permissions.contains(permission);
  String get firstName {
    final first = name.trim().split(RegExp(r'\s+')).first;
    return first.isEmpty ? 'there' : first;
  }

  /// Phone sign-ups start with a placeholder name (src/lib/phone.ts).
  bool get needsName => name.trim().isEmpty || name == 'New member';

  bool get listingApproved => listing?.flag('approved') ?? false;

  factory Me.fromJson(Json json) {
    final user = json.obj('user');
    final studio = json.objOrNull('studio');
    final badges = json.obj('badges');
    final email = user.strOrNull('email');
    return Me(
      userId: user.str('id'),
      name: user.str('name'),
      // Phone sign-ups get a placeholder address; don't show it.
      email: email != null && email.endsWith('.invalid') ? null : email,
      phoneNumber: user.strOrNull('phoneNumber'),
      image: user.strOrNull('image'),
      studioId: studio?.strOrNull('id'),
      studioName: studio?.strOrNull('name'),
      acceptingEnquiries: studio?.flag('acceptingEnquiries', true) ?? true,
      role: json.strOrNull('role'),
      isOwnStudio: json.flag('isOwnStudio'),
      memberId: json.strOrNull('memberId'),
      permissions: json.strings('permissions').toSet(),
      home: json.str('home', '/studio'),
      requestsBadge: badges.integer('requests'),
      followUpsBadge: badges.integer('followUps'),
      studios: json.list('studios').map(StudioChoice.fromJson).toList(),
      listing: json.objOrNull('listing'),
      minAppVersion: json.str('minAppVersion', '1.0.0'),
    );
  }
}
