import '../services/api_client.dart';
import '../utils/json_utils.dart';

class DeanRepository {
  DeanRepository(this._api);

  final ApiClient _api;
  static const _base = '/dean-studies';

  Future<Map<String, dynamic>> overview() => _api.get('$_base/overview');

  Future<Map<String, dynamic>> performance({
    String term = '',
    String className = '',
    String subject = '',
  }) => _api.get(
    '$_base/performance',
    query: {'term': term, 'className': className, 'subject': subject},
  );

  Future<Map<String, dynamic>> atRisk({
    String term = '',
    String className = '',
    String subject = '',
  }) => _api.get(
    '$_base/at-risk-students',
    query: {'term': term, 'className': className, 'subject': subject},
  );

  Future<Map<String, dynamic>> marks({
    String term = '',
    String className = '',
    String subject = '',
    String search = '',
    int page = 1,
    int limit = 20,
  }) => _api.get(
    '$_base/marks',
    query: {
      'term': term,
      'className': className,
      'subject': subject,
      'search': search,
      'page': page,
      'limit': limit,
    },
  );

  Future<List<Map<String, dynamic>>> students() =>
      _api.getList('$_base/students');

  Future<List<Map<String, dynamic>>> classes() =>
      _api.getList('$_base/classes');

  Future<List<Map<String, dynamic>>> teachers() =>
      _api.getList('$_base/teachers');

  Future<Map<String, dynamic>> supportPlans({
    String status = '',
    String className = '',
    String search = '',
  }) => _api.get(
    '$_base/support-plans',
    query: {'status': status, 'className': className, 'search': search},
  );

  Future<Map<String, dynamic>> createSupportPlan(Map<String, dynamic> plan) =>
      _api.post('$_base/support-plans', body: plan);

  Future<Map<String, dynamic>> updateSupportStatus(String id, String status) =>
      _api.patch('$_base/support-plans/$id', body: {'status': status});

  Future<Map<String, dynamic>> assessmentMonitor({
    String term = '',
    String className = '',
    String subject = '',
    String status = '',
    String search = '',
    int page = 1,
  }) => _api.get(
    '$_base/assessment-monitor',
    query: {
      'term': term,
      'className': className,
      'subject': subject,
      'status': status,
      'search': search,
      'page': page,
      'limit': 50,
    },
  );

  Future<Map<String, dynamic>> assessmentStudents(
    String assessmentId, {
    String status = 'all',
    int page = 1,
  }) => _api.get(
    '$_base/assessment-monitor/$assessmentId/students',
    query: {'status': status, 'page': page, 'limit': 25},
  );

  List<Map<String, dynamic>> studentOptions(
    List<Map<String, dynamic>> students,
  ) => students
      .map((student) => {...student, 'label': _studentLabel(student)})
      .toList();

  String _studentLabel(Map<String, dynamic> student) {
    final name = asString(student['name']);
    final id = asString(student['studentId']);
    final className = asString(student['class']);
    return [
      name,
      id.isNotEmpty ? id : className,
    ].where((part) => part.isNotEmpty).join(' · ');
  }
}
