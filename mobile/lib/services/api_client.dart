import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';

import '../config/api_config.dart';
import 'token_storage.dart';

class ApiException implements Exception {
  const ApiException(this.message, {this.statusCode, this.fields = const {}});

  final String message;
  final int? statusCode;
  final Map<String, dynamic> fields;

  @override
  String toString() => message;
}

class ApiClient {
  ApiClient(this._storage, {this._onUnauthorized}) {
    _dio = Dio(
      BaseOptions(
        baseUrl: apiBaseUrl,
        connectTimeout: const Duration(seconds: 15),
        receiveTimeout: const Duration(seconds: 25),
        headers: const {'Accept': 'application/json'},
      ),
    );
    _dio.interceptors.add(
      InterceptorsWrapper(
        onRequest: (options, handler) async {
          if (options.extra['skipAuth'] != true) {
            final token = await _storedToken();
            if (token != null && token.isNotEmpty) {
              options.headers['Authorization'] = 'Bearer $token';
            }
          }
          handler.next(options);
        },
        onError: (error, handler) async {
          final path = error.requestOptions.path;
          final isLogin = path.endsWith('/auth/login');
          if (error.response?.statusCode == 401 && !isLogin) {
            final authorization = error.requestOptions.headers['Authorization'];
            final failedToken =
                authorization is String && authorization.startsWith('Bearer ')
                ? authorization.substring(7)
                : null;
            final currentToken = await _storedToken();
            if (failedToken != null && failedToken == currentToken) {
              await _storage.delete();
              _onUnauthorized?.call();
            }
          }
          handler.reject(error);
        },
      ),
    );
  }

  final TokenStorage _storage;
  final void Function()? _onUnauthorized;
  late final Dio _dio;

  Future<String?> _storedToken() async {
    final stored = await _storage.read();
    if (stored == null || stored.isEmpty) return null;
    try {
      final decoded = jsonDecode(stored);
      if (decoded is Map && decoded['token'] is String) {
        return decoded['token'] as String;
      }
    } on FormatException {
      // Accept a raw token for sessions saved by older app versions.
    }
    return stored;
  }

  Future<Map<String, dynamic>> get(
    String path, {
    Map<String, dynamic>? query,
  }) async {
    final response = await _request(
      () => _dio.get<dynamic>(path, queryParameters: _cleanQuery(query)),
    );
    return _asMap(response.data);
  }

  Future<List<Map<String, dynamic>>> getList(
    String path, {
    Map<String, dynamic>? query,
  }) async {
    final response = await _request(
      () => _dio.get<dynamic>(path, queryParameters: _cleanQuery(query)),
    );
    final data = response.data;
    if (data is! List) {
      throw const FormatException('Expected a list from the server.');
    }
    return data.map(mapValue).toList();
  }

  Future<Map<String, dynamic>> put(
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final response = await _request(() => _dio.put<dynamic>(path, data: body));
    return _asMap(response.data);
  }

  Future<Map<String, dynamic>> post(
    String path, {
    Map<String, dynamic>? body,
    bool authenticated = true,
  }) async {
    final response = await _request(
      () => _dio.post<dynamic>(
        path,
        data: body,
        options: Options(extra: {'skipAuth': !authenticated}),
      ),
    );
    return _asMap(response.data);
  }

  Future<Map<String, dynamic>> patch(
    String path, {
    Map<String, dynamic>? body,
  }) async {
    final response = await _request(
      () => _dio.patch<dynamic>(path, data: body),
    );
    return _asMap(response.data);
  }

  Future<Uint8List> getBytes(String path) async {
    final response = await _request(
      () => _dio.get<List<int>>(
        path,
        options: Options(responseType: ResponseType.bytes),
      ),
    );
    return Uint8List.fromList(response.data ?? const <int>[]);
  }

  Future<Map<String, dynamic>> upload(
    String path, {
    required Map<String, dynamic> fields,
    required List<int> bytes,
    required String filename,
    String fileField = 'attachment',
  }) async {
    final form = FormData.fromMap({
      ...fields,
      fileField: MultipartFile.fromBytes(bytes, filename: filename),
    });
    final response = await _request(() => _dio.post<dynamic>(path, data: form));
    return _asMap(response.data);
  }

  Future<Response<dynamic>> _request(
    Future<Response<dynamic>> Function() send,
  ) async {
    try {
      return await send();
    } on DioException catch (error) {
      final data = error.response?.data;
      final message = data is Map && data['message'] != null
          ? data['message'].toString()
          : error.type == DioExceptionType.connectionTimeout ||
                error.type == DioExceptionType.receiveTimeout ||
                error.type == DioExceptionType.connectionError
          ? 'Unable to reach the school server. Check your connection and API address.'
          : 'The school server could not complete this request.';
      final fields = data is Map && data['fields'] is Map
          ? Map<String, dynamic>.from(data['fields'] as Map)
          : const <String, dynamic>{};
      throw ApiException(
        message,
        statusCode: error.response?.statusCode,
        fields: fields,
      );
    } on FormatException catch (error) {
      throw ApiException(error.message);
    }
  }

  Map<String, dynamic> _asMap(dynamic data) {
    if (data is Map<String, dynamic>) {
      return data;
    }
    if (data is Map) {
      return Map<String, dynamic>.from(data);
    }
    throw const FormatException('The server returned an unexpected response.');
  }

  Map<String, dynamic> _cleanQuery(Map<String, dynamic>? query) =>
      {...?query}..removeWhere((_, value) => value == null || value == '');
}

Map<String, dynamic> mapValue(dynamic value) => value is Map<String, dynamic>
    ? value
    : Map<String, dynamic>.from(value as Map);
