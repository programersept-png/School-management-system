import '../utils/json_utils.dart';

const questionTypeLabels = <String, String>{
  'multiple_choice': 'Multiple choice',
  'true_false': 'True / false',
  'short_answer': 'Short answer',
  'essay': 'Essay',
  'mathematics': 'Mathematics',
  'programming': 'Programming',
  'diagram': 'Diagram',
  'file': 'File upload',
};

String questionTypeLabel(String type) => questionTypeLabels[type] ?? type;

String _idOf(Map<String, dynamic> json) =>
    asString(json['_id'] ?? json['id']);

DateTime? _dateOf(dynamic value) {
  final text = asString(value);
  return text.isEmpty ? null : DateTime.tryParse(text);
}

double _doubleOf(dynamic value) => asDouble(value) ?? 0;

class AssessmentCounts {
  const AssessmentCounts({
    this.assigned = 0,
    this.total = 0,
    this.submitted = 0,
    this.reviewed = 0,
    this.aiReady = 0,
    this.aiProcessing = 0,
  });

  factory AssessmentCounts.fromJson(Map<String, dynamic> json) =>
      AssessmentCounts(
        assigned: asInt(json['assigned']),
        total: asInt(json['total']),
        submitted: asInt(json['submitted']),
        reviewed: asInt(json['reviewed']),
        aiReady: asInt(json['aiReady']),
        aiProcessing: asInt(json['aiProcessing']),
      );

  final int assigned;
  final int total;
  final int submitted;
  final int reviewed;
  final int aiReady;
  final int aiProcessing;
}

class AssessmentSubmissionSummary {
  const AssessmentSubmissionSummary({
    required this.status,
    this.submittedAt,
    this.isLate = false,
    this.reviewStatus = 'pending',
    this.score,
    this.feedback = '',
  });

  factory AssessmentSubmissionSummary.fromJson(Map<String, dynamic> json) =>
      AssessmentSubmissionSummary(
        status: asString(json['status']),
        submittedAt: _dateOf(json['submittedAt']),
        isLate: json['isLate'] == true,
        reviewStatus: asString(json['reviewStatus']).isEmpty
            ? 'pending'
            : asString(json['reviewStatus']),
        score: asDouble(json['score']),
        feedback: asString(json['feedback']),
      );

  final String status;
  final DateTime? submittedAt;
  final bool isLate;
  final String reviewStatus;
  final double? score;
  final String feedback;
}

class OnlineAssessment {
  const OnlineAssessment({
    required this.id,
    required this.title,
    required this.module,
    required this.className,
    required this.assessmentType,
    required this.assessmentNumber,
    required this.term,
    required this.description,
    required this.maximumMarks,
    required this.durationMinutes,
    required this.openAt,
    required this.deadlineAt,
    required this.latePolicy,
    required this.status,
    required this.questionCount,
    required this.questions,
    required this.resultsPublishedAt,
    required this.resultRevision,
    required this.counts,
    this.submission,
  });

  factory OnlineAssessment.fromJson(Map<String, dynamic> json) =>
      OnlineAssessment(
        id: _idOf(json),
        title: asString(json['title']),
        module: asString(json['module']),
        className: asString(json['className']),
        assessmentType: asString(json['assessmentType']),
        assessmentNumber: asString(json['assessmentNumber']),
        term: asString(json['term']),
        description: asString(json['description']),
        maximumMarks: _doubleOf(json['maximumMarks']),
        durationMinutes: asInt(json['durationMinutes']) == 0
            ? null
            : asInt(json['durationMinutes']),
        openAt: _dateOf(json['openAt']),
        deadlineAt: _dateOf(json['deadlineAt']),
        latePolicy: asString(json['latePolicy']).isEmpty
            ? 'reject'
            : asString(json['latePolicy']),
        status: asString(json['status']),
        questionCount: asInt(json['questionCount']) == 0
            ? asMapList(json['questions']).length
            : asInt(json['questionCount']),
        questions: asMapList(json['questions'])
            .map(AssessmentQuestion.fromJson)
            .toList(),
        resultsPublishedAt: _dateOf(json['resultsPublishedAt']),
        resultRevision: asInt(json['resultRevision']),
        counts: json['counts'] is Map
            ? AssessmentCounts.fromJson(asMap(json['counts']))
            : AssessmentCounts(assigned: asMapList(json['assignedStudents']).length),
        submission: json['submission'] is Map
            ? AssessmentSubmissionSummary.fromJson(asMap(json['submission']))
            : null,
      );

  final String id;
  final String title;
  final String module;
  final String className;
  final String assessmentType;
  final String assessmentNumber;
  final String term;
  final String description;
  final double maximumMarks;
  final int? durationMinutes;
  final DateTime? openAt;
  final DateTime? deadlineAt;
  final String latePolicy;
  final String status;
  final int questionCount;
  final List<AssessmentQuestion> questions;
  final DateTime? resultsPublishedAt;
  final int resultRevision;
  final AssessmentCounts counts;
  final AssessmentSubmissionSummary? submission;

  bool get isDraft => status == 'draft';
  bool get isPublished => status == 'published';
  bool get hasPublishedResult =>
      resultsPublishedAt != null &&
      submission?.reviewStatus == 'reviewed' &&
      submission?.score != null;
}

class AssessmentOption {
  const AssessmentOption({required this.id, required this.text});

  factory AssessmentOption.fromJson(Map<String, dynamic> json) =>
      AssessmentOption(id: asString(json['id']), text: asString(json['text']));

  final String id;
  final String text;

  Map<String, dynamic> toJson() => {'id': id, 'text': text};
}

class AssessmentQuestion {
  const AssessmentQuestion({
    required this.id,
    required this.type,
    required this.prompt,
    required this.marks,
    required this.options,
    required this.correctAnswer,
    required this.rubric,
    required this.codeLanguage,
  });

  factory AssessmentQuestion.fromJson(Map<String, dynamic> json) =>
      AssessmentQuestion(
        id: asString(json['id']),
        type: asString(json['type']),
        prompt: asString(json['prompt']),
        marks: _doubleOf(json['marks']),
        options: asMapList(json['options'])
            .map(AssessmentOption.fromJson)
            .toList(),
        correctAnswer: asString(json['correctAnswer']),
        rubric: asString(json['rubric']),
        codeLanguage: asString(json['codeLanguage']),
      );

  final String id;
  final String type;
  final String prompt;
  final double marks;
  final List<AssessmentOption> options;
  final String correctAnswer;
  final String rubric;
  final String codeLanguage;

  bool get isAttachment => type == 'diagram' || type == 'file';
  bool get isTextAnswer => !isAttachment && type != 'multiple_choice' && type != 'true_false';

  Map<String, dynamic> toJson() => {
    'id': id,
    'type': type,
    'prompt': prompt,
    'marks': marks,
    'options': options.map((option) => option.toJson()).toList(),
    'correctAnswer': correctAnswer,
    'rubric': rubric,
    'codeLanguage': codeLanguage,
  };
}

class AssessmentAttachment {
  const AssessmentAttachment({
    required this.id,
    required this.originalName,
    required this.mimeType,
    required this.size,
    required this.downloadUrl,
  });

  factory AssessmentAttachment.fromJson(Map<String, dynamic> json) =>
      AssessmentAttachment(
        id: asString(json['id'] ?? json['storedName']),
        originalName: asString(json['originalName']),
        mimeType: asString(json['mimeType']),
        size: asInt(json['size']),
        downloadUrl: asString(json['downloadUrl']),
      );

  final String id;
  final String originalName;
  final String mimeType;
  final int size;
  final String downloadUrl;

  bool get isImage => mimeType.startsWith('image/');
}

class StudentAnswer {
  const StudentAnswer({
    required this.questionId,
    this.text = '',
    this.selectedOption = '',
    this.attachment,
  });

  factory StudentAnswer.fromJson(Map<String, dynamic> json) => StudentAnswer(
    questionId: asString(json['questionId']),
    text: asString(json['text']),
    selectedOption: asString(json['selectedOption']),
    attachment: json['attachment'] is Map
        ? AssessmentAttachment.fromJson(asMap(json['attachment']))
        : null,
  );

  final String questionId;
  final String text;
  final String selectedOption;
  final AssessmentAttachment? attachment;

  bool get isAnswered {
    if (attachment != null) return true;
    if (selectedOption.isNotEmpty) return true;
    return plainAssessmentText(text).isNotEmpty;
  }

  Map<String, dynamic> toJson() => {
    'questionId': questionId,
    'text': text,
    'selectedOption': selectedOption,
  };
}

class StudentReview {
  const StudentReview({
    this.status = 'pending',
    this.score,
    this.feedback = '',
  });

  factory StudentReview.fromJson(Map<String, dynamic> json) => StudentReview(
    status: asString(json['status']).isEmpty
        ? 'pending'
        : asString(json['status']),
    score: asDouble(json['score']),
    feedback: asString(json['feedback']),
  );

  final String status;
  final double? score;
  final String feedback;
}

class StudentSubmission {
  const StudentSubmission({
    required this.status,
    required this.version,
    required this.answers,
    required this.review,
    this.startedAt,
    this.lastAutosavedAt,
    this.submittedAt,
    this.isLate = false,
  });

  factory StudentSubmission.fromJson(Map<String, dynamic> json) =>
      StudentSubmission(
        status: asString(json['status']),
        version: asInt(json['version']),
        answers: asMapList(json['answers'])
            .map(StudentAnswer.fromJson)
            .toList(),
        review: json['review'] is Map
            ? StudentReview.fromJson(asMap(json['review']))
            : const StudentReview(),
        startedAt: _dateOf(json['startedAt']),
        lastAutosavedAt: _dateOf(json['lastAutosavedAt']),
        submittedAt: _dateOf(json['submittedAt']),
        isLate: json['isLate'] == true,
      );

  final String status;
  final int version;
  final List<StudentAnswer> answers;
  final StudentReview review;
  final DateTime? startedAt;
  final DateTime? lastAutosavedAt;
  final DateTime? submittedAt;
  final bool isLate;
}

class AssessmentReceipt {
  const AssessmentReceipt({
    required this.receiptId,
    required this.assessmentId,
    required this.title,
    required this.submittedAt,
    required this.isLate,
    required this.attemptNumber,
    required this.answerCount,
    required this.maximumMarks,
  });

  factory AssessmentReceipt.fromJson(Map<String, dynamic> json) =>
      AssessmentReceipt(
        receiptId: asString(json['receiptId']),
        assessmentId: asString(json['assessmentId']),
        title: asString(json['title']),
        submittedAt: _dateOf(json['submittedAt']),
        isLate: json['isLate'] == true,
        attemptNumber: asInt(json['attemptNumber']),
        answerCount: asInt(json['answerCount']),
        maximumMarks: _doubleOf(json['maximumMarks']),
      );

  final String receiptId;
  final String assessmentId;
  final String title;
  final DateTime? submittedAt;
  final bool isLate;
  final int attemptNumber;
  final int answerCount;
  final double maximumMarks;
}

class ResultQuestion {
  const ResultQuestion({
    required this.id,
    required this.prompt,
    required this.marks,
    required this.correctAnswer,
    required this.rubric,
    this.answer,
  });

  factory ResultQuestion.fromJson(Map<String, dynamic> json) => ResultQuestion(
    id: asString(json['id']),
    prompt: asString(json['prompt']),
    marks: _doubleOf(json['marks']),
    correctAnswer: asString(json['correctAnswer']),
    rubric: asString(json['rubric']),
    answer: json['answer'] is Map
        ? StudentAnswer.fromJson(asMap(json['answer']))
        : null,
  );

  final String id;
  final String prompt;
  final double marks;
  final String correctAnswer;
  final String rubric;
  final StudentAnswer? answer;
}

class AssessmentResult {
  const AssessmentResult({
    required this.score,
    required this.maximumMarks,
    required this.feedback,
    required this.publishedAt,
    required this.questions,
  });

  factory AssessmentResult.fromJson(Map<String, dynamic> json) =>
      AssessmentResult(
        score: _doubleOf(json['score']),
        maximumMarks: _doubleOf(json['maximumMarks']),
        feedback: asString(json['feedback']),
        publishedAt: _dateOf(json['publishedAt']),
        questions: asMapList(json['questions'])
            .map(ResultQuestion.fromJson)
            .toList(),
      );

  final double score;
  final double maximumMarks;
  final String feedback;
  final DateTime? publishedAt;
  final List<ResultQuestion> questions;
}

class StudentAttempt {
  const StudentAttempt({
    required this.assessment,
    required this.questions,
    required this.submission,
    required this.serverTime,
    required this.expiresAt,
    required this.receipt,
    required this.result,
  });

  factory StudentAttempt.fromJson(Map<String, dynamic> json) {
    final submission = json['submission'] is Map
        ? StudentSubmission.fromJson(asMap(json['submission']))
        : null;
    return StudentAttempt(
      assessment: OnlineAssessment.fromJson(asMap(json['assessment'])),
      questions: asMapList(json['questions'])
          .map(AssessmentQuestion.fromJson)
          .toList(),
      submission: submission,
      serverTime: _dateOf(json['serverTime']) ?? DateTime.now(),
      expiresAt: _dateOf(json['expiresAt']),
      receipt: json['receipt'] is Map
          ? AssessmentReceipt.fromJson(asMap(json['receipt']))
          : null,
      result: json['result'] is Map
          ? AssessmentResult.fromJson(asMap(json['result']))
          : null,
    );
  }

  final OnlineAssessment assessment;
  final List<AssessmentQuestion> questions;
  final StudentSubmission? submission;
  final DateTime serverTime;
  final DateTime? expiresAt;
  final AssessmentReceipt? receipt;
  final AssessmentResult? result;
}

class AiCriterion {
  const AiCriterion({
    required this.questionId,
    this.score,
    required this.maximumMarks,
    this.feedback = '',
  });

  factory AiCriterion.fromJson(Map<String, dynamic> json) => AiCriterion(
    questionId: asString(json['questionId']),
    score: asDouble(json['score']),
    maximumMarks: _doubleOf(json['maximumMarks']),
    feedback: asString(json['feedback']),
  );

  final String questionId;
  final double? score;
  final double maximumMarks;
  final String feedback;
}

class AiSuggestion {
  const AiSuggestion({
    this.status = 'idle',
    this.score,
    this.feedback = '',
    this.criteria = const [],
    this.source = '',
    this.model = '',
    this.error = '',
  });

  factory AiSuggestion.fromJson(Map<String, dynamic> json) => AiSuggestion(
    status: asString(json['status']).isEmpty
        ? 'idle'
        : asString(json['status']),
    score: asDouble(json['score']),
    feedback: asString(json['feedback']),
    criteria: asMapList(json['criteria'])
        .map(AiCriterion.fromJson)
        .toList(),
    source: asString(json['source']),
    model: asString(json['model']),
    error: asString(json['error']),
  );

  final String status;
  final double? score;
  final String feedback;
  final List<AiCriterion> criteria;
  final String source;
  final String model;
  final String error;
}

class TeacherSubmission {
  const TeacherSubmission({
    required this.id,
    required this.studentName,
    required this.studentId,
    required this.status,
    required this.version,
    required this.answers,
    required this.aiSuggestion,
    required this.reviewStatus,
    this.reviewScore,
    this.reviewFeedback = '',
    this.startedAt,
    this.lastAutosavedAt,
    this.submittedAt,
    this.isLate = false,
    this.attemptCount = 0,
  });

  factory TeacherSubmission.fromJson(
    Map<String, dynamic> json, {
    String fallbackName = '',
    String fallbackStudentId = '',
  }) {
    final student = json['student'] is Map ? asMap(json['student']) : const {};
    final review = json['review'] is Map ? asMap(json['review']) : const {};
    return TeacherSubmission(
      id: _idOf(json),
      studentName: asString(student['name']).isEmpty
          ? fallbackName
          : asString(student['name']),
      studentId: asString(student['studentId']).isEmpty
          ? fallbackStudentId
          : asString(student['studentId']),
      status: asString(json['status']),
      version: asInt(json['version']),
      answers: asMapList(json['answers'])
          .map(StudentAnswer.fromJson)
          .toList(),
      aiSuggestion: json['aiSuggestion'] is Map
          ? AiSuggestion.fromJson(asMap(json['aiSuggestion']))
          : const AiSuggestion(),
      reviewStatus: asString(review['status']).isEmpty
          ? 'pending'
          : asString(review['status']),
      reviewScore: asDouble(review['score']),
      reviewFeedback: asString(review['feedback']),
      startedAt: _dateOf(json['startedAt']),
      lastAutosavedAt: _dateOf(json['lastAutosavedAt']),
      submittedAt: _dateOf(json['submittedAt']),
      isLate: json['isLate'] == true,
      attemptCount: asInt(json['attemptCount']),
    );
  }

  final String id;
  final String studentName;
  final String studentId;
  final String status;
  final int version;
  final List<StudentAnswer> answers;
  final AiSuggestion aiSuggestion;
  final String reviewStatus;
  final double? reviewScore;
  final String reviewFeedback;
  final DateTime? startedAt;
  final DateTime? lastAutosavedAt;
  final DateTime? submittedAt;
  final bool isLate;
  final int attemptCount;

  bool get isReviewed => reviewStatus == 'reviewed';
}

class TeacherSubmissionRow {
  const TeacherSubmissionRow({
    required this.studentName,
    required this.studentId,
    required this.state,
    this.submission,
  });

  factory TeacherSubmissionRow.fromJson(Map<String, dynamic> json) {
    final student = json['student'] is Map ? asMap(json['student']) : const {};
    return TeacherSubmissionRow(
      studentName: asString(student['name']),
      studentId: asString(student['studentId']),
      state: asString(json['state']),
      submission: json['submission'] is Map
          ? TeacherSubmission.fromJson(
              asMap(json['submission']),
              fallbackName: asString(student['name']),
              fallbackStudentId: asString(student['studentId']),
            )
          : null,
    );
  }

  final String studentName;
  final String studentId;
  final String state;
  final TeacherSubmission? submission;
}

class TeacherSubmissionDashboard {
  const TeacherSubmissionDashboard({
    required this.assessment,
    required this.rows,
  });

  factory TeacherSubmissionDashboard.fromJson(Map<String, dynamic> json) =>
      TeacherSubmissionDashboard(
        assessment: OnlineAssessment.fromJson(asMap(json['assessment'])),
        rows: asMapList(json['students'])
            .map(TeacherSubmissionRow.fromJson)
            .toList(),
      );

  final OnlineAssessment assessment;
  final List<TeacherSubmissionRow> rows;
}

class ReopenResult {
  const ReopenResult({required this.assessment, this.reopenedSubmissions = 0});

  factory ReopenResult.fromJson(Map<String, dynamic> json) => ReopenResult(
    assessment: OnlineAssessment.fromJson(asMap(json['assessment'])),
    reopenedSubmissions: asInt(json['reopenedSubmissions']),
  );

  final OnlineAssessment assessment;
  final int reopenedSubmissions;
}

String plainAssessmentText(String value) {
  return value
      .replaceAll(RegExp(r'<br\s*/?>', caseSensitive: false), '\n')
      .replaceAll(
        RegExp(r'</(?:p|div|li|tr|td|th|blockquote)>', caseSensitive: false),
        '\n',
      )
      .replaceAll(RegExp(r'<[^>]+>'), '')
      .replaceAll('&nbsp;', ' ')
      .replaceAll('&amp;', '&')
      .replaceAll('&lt;', '<')
      .replaceAll('&gt;', '>')
      .replaceAll('&quot;', '"')
      .replaceAll('&#39;', "'")
      .trim();
}

String formatMarks(num? value) {
  if (value == null) return '—';
  if (value == value.roundToDouble()) return value.toInt().toString();
  return value.toStringAsFixed(2).replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
}
