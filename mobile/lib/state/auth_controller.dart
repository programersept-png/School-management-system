import 'dart:convert';

import 'package:flutter/foundation.dart';

import '../models/user_session.dart';
import '../services/api_client.dart';
import '../services/token_storage.dart';

class AuthController extends ChangeNotifier {
  AuthController({TokenStorage? storage})
    : _storage = storage ?? SecureTokenStorage() {
    _api = ApiClient(_storage, onUnauthorized: _handleUnauthorized);
  }

  final TokenStorage _storage;
  late final ApiClient _api;
  UserSession? _session;
  bool _restoring = true;
  bool _submitting = false;
  String? _error;
  bool _disposed = false;

  UserSession? get session => _session;
  bool get restoring => _restoring;
  bool get submitting => _submitting;
  String? get error => _error;
  ApiClient get api => _api;

  Future<void> restore() async {
    try {
      final stored = await _storage.read();
      if (stored != null && stored.isNotEmpty) {
        _session = UserSession.fromJson(
          jsonDecode(stored) as Map<String, dynamic>,
        );
      }
    } catch (_) {
      await _storage.delete();
      _session = null;
    } finally {
      _restoring = false;
      _notify();
    }
  }

  Future<bool> login(String email, String password) async {
    _submitting = true;
    _error = null;
    _notify();
    try {
      final data = await _api.post(
        '/auth/login',
        body: {'email': email.trim(), 'password': password},
        authenticated: false,
      );
      final session = UserSession.fromJson(data);
      await _storage.write(jsonEncode(session.toJson()));
      _session = session;
      return true;
    } on ApiException catch (error) {
      _error = error.message;
      return false;
    } catch (_) {
      _error = 'Unable to sign in. Please try again.';
      return false;
    } finally {
      _submitting = false;
      _notify();
    }
  }

  Future<void> logout() async {
    await _storage.delete();
    _session = null;
    _error = null;
    _notify();
  }

  Future<void> updateThemePreference(String preference) async {
    final session = _session;
    if (session == null || !['light', 'dark', 'system'].contains(preference))
      return;
    await _api.patch(
      '/auth/preferences',
      body: {'themePreference': preference},
    );
    final updated = session.copyWith(themePreference: preference);
    await _storage.write(jsonEncode(updated.toJson()));
    _session = updated;
    _notify();
  }

  Future<void> updateProfilePicture(String profilePic) async {
    final session = _session;
    if (session == null) return;
    final response = await _api.patch(
      '/auth/profile-picture',
      body: {'profilePic': profilePic},
    );
    final updated = session.copyWith(
      profilePic: response['profilePic']?.toString() ?? '',
    );
    await _storage.write(jsonEncode(updated.toJson()));
    _session = updated;
    _notify();
  }

  void _handleUnauthorized() {
    if (_disposed) return;
    _session = null;
    _error = 'Your session expired. Please sign in again.';
    _notify();
  }

  void _notify() {
    if (!_disposed) notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    super.dispose();
  }
}
