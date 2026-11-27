Map<String, dynamic> asMap(dynamic value) => value is Map<String, dynamic>
    ? value
    : Map<String, dynamic>.from(value as Map? ?? const {});

List<Map<String, dynamic>> asMapList(dynamic value) =>
    value is List ? value.map(asMap).toList() : const <Map<String, dynamic>>[];

List<String> asStringList(dynamic value) => value is List
    ? value
          .map((item) => item.toString())
          .where((item) => item.isNotEmpty)
          .toList()
    : const <String>[];

String asString(dynamic value) => value?.toString() ?? '';

int asInt(dynamic value) {
  final number = value is num ? value : num.tryParse(value?.toString() ?? '');
  return number?.toInt() ?? 0;
}

double? asDouble(dynamic value) {
  if (value == null) return null;
  final number = value is num
      ? value.toDouble()
      : double.tryParse(value.toString());
  return number != null && number.isFinite ? number : null;
}

String initials(String name) {
  final parts = name
      .trim()
      .split(RegExp(r'\s+'))
      .where((part) => part.isNotEmpty);
  if (parts.isEmpty) return '?';
  if (parts.length == 1) return parts.first.substring(0, 1).toUpperCase();
  return '${parts.first[0]}${parts.last[0]}'.toUpperCase();
}
