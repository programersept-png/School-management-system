import '../services/api_client.dart';
import '../utils/formatters.dart';
import '../utils/json_utils.dart';

class TeacherRepository {
  TeacherRepository(this._api);

  final ApiClient _api;

  Future<Map<String, dynamic>> dashboard() => _api.get(
    '/teacher/dashboard',
    query: {'date': dateInputValue(DateTime.now())},
  );

  Future<List<Map<String, dynamic>>> modules() =>
      _api.getList('/teacher/modules');

  Future<List<Map<String, dynamic>>> attendance({
    required DateTime date,
    String className = '',
  }) => _api.getList(
    '/teacher/attendance',
    query: {
      'date': dateInputValue(date),
      'class': className.isEmpty ? null : className,
    },
  );

  Future<Map<String, dynamic>> saveAttendance({
    required DateTime date,
    required List<Map<String, dynamic>> records,
  }) => _api.post(
    '/teacher/attendance',
    body: {'date': dateInputValue(date), 'records': records},
  );

  Future<Map<String, dynamic>> recordMark({
    required String studentId,
    required String subject,
    required String term,
    required String testName,
    required double marks,
    required double totalMarks,
  }) => _api.post(
    '/teacher/marks',
    body: {
      'studentId': studentId,
      'subject': subject,
      'term': term,
      'testName': testName,
      'marks': marks,
      'totalMarks': totalMarks,
    },
  );

  List<Map<String, dynamic>> attendanceRows(
    List<Map<String, dynamic>> source,
  ) => source.map((student) {
    final record = asMap(student['attendance']);
    return {
      ...student,
      'status': asString(record['status']).isEmpty
          ? 'Present'
          : asString(record['status']),
      'remarks': asString(record['remarks']),
    };
  }).toList();
}
