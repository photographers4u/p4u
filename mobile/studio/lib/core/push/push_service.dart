import 'dart:async';
import 'dart:convert';

import 'package:firebase_core/firebase_core.dart';
import 'package:firebase_messaging/firebase_messaging.dart';
import 'package:flutter/foundation.dart';
import 'package:flutter_local_notifications/flutter_local_notifications.dart';
import 'package:p4u_core/api/api_client.dart';
import 'package:package_info_plus/package_info_plus.dart';

/// FCM push. Until google-services.json is added (the last step), Firebase
/// can't start: [available] stays false and the app relies on the bell's
/// 60-second refresh instead.
class PushService {
  PushService(this._api);

  final ApiClient _api;
  static bool available = false;

  /// Opens an app route (set by the router once it exists).
  static void Function(String link)? onOpenLink;

  /// Called on a foreground push so the bell refreshes immediately.
  static VoidCallback? onForegroundMessage;

  static final _local = FlutterLocalNotificationsPlugin();
  static const _channel = AndroidNotificationChannel(
    'p4u_updates',
    'Studio updates',
    description: 'New enquiries, client selections, payments and team updates',
    importance: Importance.high,
  );

  String? _token;
  StreamSubscription<String>? _refreshSub;

  static Future<void> init() async {
    try {
      await Firebase.initializeApp();
      available = true;
    } catch (error) {
      debugPrint('[push] Firebase not configured yet: $error');
      return;
    }
    await _local.initialize(
      settings: const InitializationSettings(
        android: AndroidInitializationSettings('@mipmap/ic_launcher'),
      ),
      onDidReceiveNotificationResponse: (response) {
        final payload = response.payload;
        if (payload == null) return;
        final link = (jsonDecode(payload) as Map)['link'] as String?;
        if (link != null && link.isNotEmpty) onOpenLink?.call(link);
      },
    );
    await _local
        .resolvePlatformSpecificImplementation<AndroidFlutterLocalNotificationsPlugin>()
        ?.createNotificationChannel(_channel);

    FirebaseMessaging.onMessage.listen((message) {
      onForegroundMessage?.call();
      final notification = message.notification;
      if (notification == null) return;
      _local.show(
        id: message.hashCode,
        title: notification.title,
        body: notification.body,
        notificationDetails: NotificationDetails(
          android: AndroidNotificationDetails(
            _channel.id,
            _channel.name,
            channelDescription: _channel.description,
            importance: Importance.high,
            priority: Priority.high,
          ),
        ),
        payload: jsonEncode({'link': message.data['link']}),
      );
    });
    FirebaseMessaging.onMessageOpenedApp.listen(_open);
    final initial = await FirebaseMessaging.instance.getInitialMessage();
    if (initial != null) {
      // Let the router mount first.
      Future<void>.delayed(const Duration(milliseconds: 600), () => _open(initial));
    }
  }

  static void _open(RemoteMessage message) {
    final link = message.data['link'];
    if (link is String && link.isNotEmpty) onOpenLink?.call(link);
  }

  /// After sign-in: ask permission (Android 13+) and register the token.
  Future<void> register() async {
    if (!available) return;
    final messaging = FirebaseMessaging.instance;
    final settings = await messaging.requestPermission();
    if (settings.authorizationStatus == AuthorizationStatus.denied) return;
    // FCM registration tokens still work with the HTTP v1 `token` target the
    // server uses. firebase_messaging 17 deprecates them for FID direct-send;
    // revisit when Firebase is set up (Phase F).
    // ignore: deprecated_member_use
    final token = await messaging.getToken();
    if (token != null) await _send(token);
    await _refreshSub?.cancel();
    // ignore: deprecated_member_use
    _refreshSub = messaging.onTokenRefresh.listen(_send);
  }

  Future<void> _send(String token) async {
    _token = token;
    final info = await PackageInfo.fromPlatform();
    await _api.put('/mobile/devices', {
      'token': token,
      'platform': 'android',
      'appVersion': info.version,
    });
  }

  /// Before sign-out: stop pushes to this phone for that account.
  Future<void> unregister() async {
    await _refreshSub?.cancel();
    _refreshSub = null;
    final token = _token;
    if (!available || token == null) return;
    try {
      await _api.delete('/mobile/devices', {'token': token});
    } catch (_) {}
    _token = null;
  }
}
