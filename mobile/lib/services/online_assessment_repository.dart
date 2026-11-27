import 'dart:typed_data';

import '../models/online_assessment.dart';
import '../utils/json_utils.dart';
import 'api_client.dart';

class OnlineAssessmentRepository {
  OnlineAssessmentRepository(this._api);

  final ApiClient _api;
  static const _base = '/online-assessments';

  Future<List<OnlineAssessment>> teacherAssessments() async {
    final rows = await _api.getList('$_base/teacher/assessments');
    return rows.map(OnlineAssessment.fromJson).toList();
  }

  Future<OnlineAssessment> createAssessment(
    Map<String, dynamic> assessment,
  ) async {
    final data = await _api.post(
      '$_base/teacher/assessments',
      body: assessment,
    );
    return OnlineAssessment.fromJson(asMap(data['assessment'] ?? data));
  }

  Future<OnlineAssessment> updateAssessment(
    String id,
    Map<String, dynamic> assessment,
  ) async {
    final data = await _api.put(
      '$_base/teacher/assessments/$id',
      body: assessment,
    );
    return OnlineAssessment.fromJson(asMap(data['assessment'] ?? data));
  }

  Future<OnlineAssessment> openAssessment(String id) async {
    final data = await _api.post('$_base/teacher/assessments/$id/open');
    return OnlineAssessment.fromJson(asMap(data['assessment'] ?? data));
  }

  Future<TeacherSubmissionDashboard> submissions(String id) async {
    final data = await _api.get('$_base/teacher/assessments/$id/submissions');
    return TeacherSubmissionDashboard.fromJson(data);
  }

  Future<TeacherSubmission> requestAiReview(
    String assessmentId,
    String submissionId,
  ) async {
    final data = await _api.post(
      '$_base/teacher/assessments/$assessmentId/submissions/$submissionId/ai-review',
    );
    return TeacherSubmission.fromJson(asMap(data['submission'] ?? data));
  }

  Future<TeacherSubmission> saveReview({
    required String assessmentId,
    required String submissionId,
    required double score,
    required String feedback,
  }) async {
    final data = await _api.patch(
      '$_base/teacher/assessments/$assessmentId/submissions/$submissionId/review',
      body: {'score': score, 'feedback': feedback},
    );
    return TeacherSubmission.fromJson(asMap(data['submission'] ?? data));
  }

  Future<({OnlineAssessment assessment, int publishedCount, int revision})>
  publishAssessment(String id) async {
    final data = await _api.post('$_base/teacher/assessments/$id/publish');
    return (
      assessment: OnlineAssessment.fromJson(asMap(data['assessment'] ?? data)),
      publishedCount: (data['publishedCount'] as num?)?.toInt() ?? 0,
      revision: (data['revision'] as num?)?.toInt() ?? 0,
    );
  }

  Future<ReopenResult> reopenAssessment(
    String id, {
    required String reason,
    required DateTime newDeadlineAt,
  }) async {
    final data = await _api.post(
      '$_base/teacher/assessments/$id/reopen',
      body: {
        'reason': reason,
        'newDeadlineAt': newDeadlineAt.toUtc().toIso8601String(),
      },
    );
    return ReopenResult.fromJson(data);
  }

  Future<List<OnlineAssessment>> studentAssessments() async {
    final rows = await _api.getList('$_base/student/assessments');
    return rows.map(OnlineAssessment.fromJson).toList();
  }

  Future<StudentAttempt> attempt(String id) =>
      _loadAttempt('$_base/student/assessments/$id');

  Future<StudentAttempt> _loadAttempt(String path) async {
    final data = await _api.get(path);
    return StudentAttempt.fromJson(data);
  }

  Future<StudentSubmission> saveDraft(
    String id, {
    required int version,
    required List<StudentAnswer> answers,
  }) async {
    final data = await _api.put(
      '$_base/student/assessments/$id/draft',
      body: {
        'version': version,
        'answers': answers.map((answer) => answer.toJson()).toList(),
      },
    );
    return StudentSubmission.fromJson(asMap(data['submission'] ?? data));
  }

  Future<StudentSubmission> uploadAttachment(
    String assessmentId, {
    required String questionId,
    required int version,
    required List<int> bytes,
    required String filename,
  }) async {
    final data = await _api.upload(
      '$_base/student/assessments/$assessmentId/attachments',
      fields: {'questionId': questionId, 'version': version},
      bytes: bytes,
      filename: filename,
    );
    return StudentSubmission.fromJson(asMap(data['submission'] ?? data));
  }

  Future<AssessmentReceipt> submitAssessment({
    required String id,
    required int version,
  }) async {
    final data = await _api.post(
      '$_base/student/assessments/$id/submit',
      body: {'version': version},
    );
    return AssessmentReceipt.fromJson(asMap(data['receipt'] ?? data));
  }

  Future<AssessmentResult> result(String id) async {
    final data = await _api.get('$_base/student/assessments/$id/result');
    return AssessmentResult.fromJson(data);
  }

  Future<Uint8List> attachment({
    required String role,
    required String assessmentId,
    required String attachmentId,
  }) => _api.getBytes(
    '$_base/$role/assessments/$assessmentId/attachments/${Uri.encodeComponent(attachmentId)}',
  );
}
