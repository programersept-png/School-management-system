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

  Future<List<Map<String, dynamic>>> assessments() =>
      _api.getList('/teacher/assessments');

  Future<Map<String, dynamic>> createAssessment({
    required String module,
    required String className,
    required String assessmentType,
    required String term,
    required double maximumMarks,
    required String assessmentNumber,
    String assessmentCategory = 'Formative Assessment',
    String description = '',
  }) => _api.post(
    '/teacher/assessments',
    body: {
      'module': module,
      'className': className,
      'assessmentType': assessmentType,
      'assessmentCategory': assessmentCategory,
      'term': term,
      'maximumMarks': maximumMarks,
      'assessmentNumber': assessmentNumber,
      'description': description,
    },
  );

  Future<Map<String, dynamic>> saveAssessmentMarks({
    required String assessmentId,
    required String term,
    required List<Map<String, dynamic>> records,
  }) => _api.post(
    '/teacher/marks/bulk',
    body: {'assessmentId': assessmentId, 'term': term, 'records': records},
  );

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

  Future<List<Map<String, dynamic>>> homework() =>
      _api.getList('/teacher/homework');

  Future<Map<String, dynamic>> createHomework({
    required String title,
    required String moduleId,
    required String className,
    required String instructions,
  }) => _api.post(
    '/teacher/homework',
    body: {
      'title': title,
      'moduleId': moduleId,
      'className': className,
      'targetType': 'class',
      'instructions': instructions,
    },
  );

  Future<List<Map<String, dynamic>>> registrationCodes() =>
      _api.getList('/teacher/registration-codes');

  Future<Map<String, dynamic>> createRegistrationCode(String className) =>
      _api.post('/teacher/registration-codes', body: {'className': className});

  Future<Map<String, dynamic>> conduct({
    required String className,
    required String term,
    required String academicYear,
  }) => _api.get(
    '/teacher/conduct',
    query: {'className': className, 'term': term, 'academicYear': academicYear},
  );

  Future<Map<String, dynamic>> saveConduct({
    required String className,
    required String term,
    required String academicYear,
    required double maximumMarks,
    required List<Map<String, dynamic>> records,
  }) => _api.post(
    '/teacher/conduct',
    body: {
      'className': className,
      'term': term,
      'academicYear': academicYear,
      'maximumMarks': maximumMarks,
      'records': records,
    },
  );

  Future<Map<String, dynamic>> messages() => _api.get('/messages/workspace');

  Future<Map<String, dynamic>> sendMessage({
    required String receiverId,
    required String receiverModel,
    required String subject,
    required String body,
  }) => _api.post(
    '/messages',
    body: {
      'receiverId': receiverId,
      'receiverModel': receiverModel,
      'subject': subject,
      'body': body,
    },
  );

  Future<Map<String, dynamic>> markMessagesRead(List<String> messageIds) =>
      _api.patch('/messages/read', body: {'messageIds': messageIds});

  Future<Map<String, dynamic>> saveTheme(String preference) =>
      _api.patch('/auth/preferences', body: {'themePreference': preference});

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
