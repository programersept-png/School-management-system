import 'package:intl/intl.dart';

String formatDate(dynamic value) {
  if (value == null || value.toString().isEmpty) return '—';
  final date = DateTime.tryParse(value.toString());
  if (date == null) return '—';
  return DateFormat('dd MMM yyyy').format(date.toLocal());
}

String formatDateTime(dynamic value) {
  if (value == null || value.toString().isEmpty) return '—';
  final date = DateTime.tryParse(value.toString());
  if (date == null) return '—';
  return DateFormat('dd MMM yyyy, HH:mm').format(date.toLocal());
}

String formatPercent(dynamic value, {bool compact = false}) {
  final number = value is num
      ? value.toDouble()
      : double.tryParse(value?.toString() ?? '');
  if (number == null || !number.isFinite) return '—';
  final text = compact && number == number.roundToDouble()
      ? number.toInt().toString()
      : number.toStringAsFixed(1);
  return '$text%';
}

String dateInputValue(DateTime date) =>
    '${date.year.toString().padLeft(4, '0')}-${date.month.toString().padLeft(2, '0')}-${date.day.toString().padLeft(2, '0')}';
