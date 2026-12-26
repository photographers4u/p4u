import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:p4u_core/ui/format.dart';
import 'package:photographers4u/core/auth/me.dart';

/// Answers the app from memory with a made-up studio, so tests never touch the
/// real API. Paths without an entry get an empty object.
class DemoServer implements HttpClientAdapter {
  DemoServer([this.overrides = const {}]);

  /// 'METHOD /path' -> the answer for a request body.
  final Map<String, Object? Function(Object? body)> overrides;

  static final today = Fmt.todayKey();
  static String day(int offset) => Fmt.addDays(today, offset);
  static String at(int offset) => '${day(offset)}T06:30:00.000Z';

  static Map<String, Object?> event(String id, String name, int offset, {int open = 0, int crew = 1, String? venue}) => {
        'id': id,
        'name': name,
        'dateKey': day(offset),
        'date': at(offset),
        'startTime': '10:00',
        'endTime': '18:00',
        'venue': venue ?? 'Taj Palace, Pune',
        'projectId': 'p1',
        'projectName': 'Rao wedding',
        'clientName': 'Asha Rao',
        'crewNeeded': crew + open,
        'openSlots': open,
        'crew': [
          for (var i = 0; i < crew; i++) {'memberId': 'm${i + 1}', 'role': 'photographer'},
        ],
      };

  static Map<String, Object?> enquiry(String id, String name, String status, String source, {bool followUp = false}) => {
        'id': id,
        'name': name,
        'status': status,
        'source': source,
        'contact': '+919800000001',
        'shootType': 'wedding',
        'eventDate': at(40),
        'budget': 150000,
        'venue': 'Koregaon Park, Pune',
        'receivedAt': at(-2),
        'followUps': [
          if (followUp) {'id': 'f1', 'status': 'pending', 'mode': 'call', 'dueAt': at(1), 'time': '11:00'},
        ],
      };

  static Map<String, Object?> project(String id, String name, String client, String status, int value) => {
        'id': id,
        'name': name,
        'clientName': client,
        'type': 'wedding',
        'status': status,
        'totalValue': value,
        'events': [
          {'id': 'e1', 'name': 'Sangeet', 'date': at(6)},
        ],
      };

  static const members = [
    {'id': 'm1', 'name': 'Rohan Patil', 'role': 'photographer', 'status': 'active'},
    {'id': 'm2', 'name': 'Meera Joshi', 'role': 'editor', 'status': 'active'},
  ];

  static final responses = <String, Object>{
    '/mobile/me': {
      'user': {'id': 'u1', 'name': 'Priya Sharma', 'phoneNumber': '+919800000000'},
      'studio': {'id': 's1', 'name': 'Demo Studio'},
      'studios': [
        {'id': 's1', 'name': 'Demo Studio', 'role': 'owner', 'isOwnStudio': true},
      ],
      'role': 'owner',
      'isOwnStudio': true,
      'permissions': [
        Perm.studioManage, Perm.settingsManage, Perm.teamManage, Perm.billingManage,
        Perm.projectsView, Perm.productionManage, Perm.scheduleView, Perm.dataManage,
      ],
      'home': '/studio',
      'badges': {'requests': 2, 'followUps': 3},
      'listing': {'approved': true},
    },
    '/notification': {
      'notifications': [
        {'id': 'n1', 'type': 'enquiry', 'title': 'New enquiry from Asha Rao', 'body': 'Wedding in Pune', 'createdAt': at(0)},
        {'id': 'n2', 'type': 'payment', 'title': 'Payment received', 'body': '₹50,000 for Rao wedding', 'createdAt': at(-1), 'readAt': at(0)},
      ],
      'unreadCount': 1,
    },
    '/mobile/dashboard': {
      'today': today,
      'totals': {'enquiries': 24, 'bookedValue': 640000, 'bookings': 5, 'upcomingShoots': 7, 'activeProjects': 6},
      'money': {'received': 385000, 'spent': 92000},
      'pipeline': {'new': 8, 'proposal_sent': 5, 'following_up': 4, 'booked': 5, 'lost': 2},
      'conversion': 21,
      'actionCount': 3,
      'actions': [
        {'kind': 'reply', 'title': 'Reply to Asha Rao', 'detail': 'Wedding · waiting 2 days', 'href': '/studio/enquiries'},
        {'kind': 'crew', 'title': 'Assign crew for Sangeet', 'detail': '1 open slot', 'href': '/studio/schedule'},
        {'kind': 'request', 'title': 'Album change request', 'detail': 'Kulkarni engagement', 'href': '/studio/requests'},
      ],
      'week': {
        'start': day(-2),
        'events': [event('e1', 'Haldi', 0), event('e2', 'Sangeet', 1, open: 1)],
      },
      'nextShoots': [event('e2', 'Sangeet', 1, open: 1), event('e3', 'Reception', 4, crew: 2)],
      'showInsights': true,
    },
    '/mobile/enquiries': {
      'counts': {'new': 8, 'proposal_sent': 5, 'following_up': 4, 'booked': 5, 'lost': 2},
      'members': members,
      'acceptingEnquiries': true,
      'quotes': {
        'q2': [
          {'number': 12, 'total': 150000, 'status': 'sent'},
        ],
      },
      'enquiries': [
        enquiry('q1', 'Asha Rao', 'new', 'instagram', followUp: true),
        enquiry('q2', 'Vikram Kulkarni', 'proposal_sent', 'website'),
        enquiry('q3', 'Neha Deshmukh', 'booked', 'whatsapp'),
      ],
    },
    '/mobile/projects': {
      'counts': {'active': 6, 'completed': 3},
      'projects': [
        project('p1', 'Rao wedding', 'Asha Rao', 'active', 240000),
        project('p2', 'Kulkarni engagement', 'Vikram Kulkarni', 'active', 80000),
        project('p3', 'Deshmukh maternity', 'Neha Deshmukh', 'completed', 35000),
      ],
    },
    '/mobile/profile': {
      'photographer': {'name': 'Priya Sharma', 'status': 'approved', 'isPublished': true, 'slug': 'priya-sharma', 'locationCity': 'Pune', 'experienceYears': '5'},
    },
    '/mobile/schedule': {
      'members': members,
      'events': [event('e1', 'Haldi', 0), event('e2', 'Sangeet', 1, open: 1), event('e3', 'Reception', 4, crew: 2)],
      'unassigned': [event('e4', 'Pre-wedding', 9, open: 1, crew: 0)],
    },
    '/mobile/invoices': {
      'paymentDetailsReady': true,
      'summary': {'outstanding': 185000, 'overdue': 40000, 'overdueCount': 1, 'openCount': 3},
      'projectNames': {'p1': 'Rao wedding'},
      'invoices': [
        {'id': 'i1', 'projectId': 'p1', 'displayNumber': 'INV-012', 'clientName': 'Asha Rao', 'status': 'sent', 'total': 120000, 'balance': 80000, 'dueDate': at(5), 'issuedAt': at(-3)},
      ],
    },
  };

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? body, Future<void>? cancel) async {
    final path = options.uri.path.replaceFirst('/api', '');
    final override = overrides['${options.method} $path'];
    final answer = override != null ? override(options.data) : responses[path] ?? const {};
    return ResponseBody.fromString(jsonEncode(answer), 200, headers: {
      Headers.contentTypeHeader: [Headers.jsonContentType],
    });
  }

  @override
  void close({bool force = false}) {}
}
