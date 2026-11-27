const crypto = require('node:crypto');
const Homework = require('../models/Homework');
const HomeworkSubmission = require('../models/HomeworkSubmission');
const Mark = require('../models/Mark');
const Message = require('../models/Message');
const { gradeAnswer } = require('./mlService');
const {
  getAdjustmentTotal,
  getDeductionTotal,
  getFinalMarks,
  getMarkBreakdown,
  getOriginalMarks,
  roundMark
} = require('./markCalculations');

const hashAnswer = (answer) => crypto.createHash('sha256').update(String(answer), 'utf8').digest('hex');

const pendingGrade = (answerHash) => ({
  status: 'pending',
  answerHash,
  suggestedMarks: null,
  maximumMarks: null,
  feedback: '',
  confidence: null,
  modelVersion: '',
  generatedAt: null,
  provisionalNotifiedAt: null,
  studentReviewedAt: null,
  reviewedAt: null,
  reviewedBy: null,
  approvedMarks: null,
  approvedFeedback: '',
  officialMark: null,
  finalNotifiedAt: null,
  error: ''
});

const serializeStudentGrade = (submission) => {
  const grade = submission?.grade;
  if (!grade) return null;
  const status = grade.status === 'ready' && !grade.provisionalNotifiedAt ? 'processing' : grade.status;
  return {
    status,
    answerHash: grade.answerHash || submission.answerHash || '',
    suggestedMarks: ['ready', 'approved'].includes(grade.status) ? grade.suggestedMarks : null,
    maximumMarks: grade.maximumMarks,
    feedback: ['ready', 'approved'].includes(grade.status) ? grade.feedback : '',
    confidence: grade.status === 'ready' ? grade.confidence : null,
    generatedAt: grade.generatedAt,
    studentReviewedAt: grade.studentReviewedAt,
    approvedMarks: grade.status === 'approved' ? grade.approvedMarks : null,
    approvedFeedback: grade.status === 'approved' ? grade.approvedFeedback : '',
    reviewedAt: grade.reviewedAt,
    finalNotifiedAt: grade.finalNotifiedAt,
    error: grade.status === 'failed' ? 'AI grading is unavailable right now.' : ''
  };
};

const serializeTeacherGrade = (submission) => {
  const grade = submission?.grade;
  if (!grade) return null;
  if (grade.status === 'ready' && !grade.provisionalNotifiedAt) {
    return { status: 'processing', answerHash: grade.answerHash || submission.answerHash || '' };
  }
  if (grade.status === 'ready' && !grade.studentReviewedAt) {
    return {
      status: 'awaiting_student',
      answerHash: grade.answerHash || submission.answerHash || '',
      maximumMarks: grade.maximumMarks,
      generatedAt: grade.generatedAt
    };
  }
  return {
    status: grade.status,
    answerHash: grade.answerHash || submission.answerHash || '',
    suggestedMarks: ['ready', 'approved'].includes(grade.status) ? grade.suggestedMarks : null,
    maximumMarks: grade.maximumMarks,
    feedback: ['ready', 'approved'].includes(grade.status) ? grade.feedback : '',
    confidence: grade.status === 'ready' ? grade.confidence : null,
    modelVersion: grade.modelVersion,
    generatedAt: grade.generatedAt,
    studentReviewedAt: grade.studentReviewedAt,
    reviewedAt: grade.reviewedAt,
    approvedMarks: grade.status === 'approved' ? grade.approvedMarks : null,
    approvedFeedback: grade.status === 'approved' ? grade.approvedFeedback : '',
    officialMark: grade.officialMark,
    finalNotifiedAt: grade.finalNotifiedAt,
    error: grade.status === 'failed' ? 'AI grading is unavailable right now.' : ''
  };
};

const createResultMessage = async ({ eventKey, sender, receiver, subject, body }) => {
  try {
    await Message.create({
      eventKey,
      sender,
      senderModel: 'User',
      receiver,
      receiverModel: 'Student',
      subject,
      body,
      category: 'Academic',
      categorySource: 'manual',
      categoryReviewed: true
    });
  } catch (error) {
    if (error.code !== 11000) throw error;
  }
};

const notifyProvisionalResult = async (submission, homework) => {
  const answerHash = submission.grade.answerHash || submission.answerHash;
  await createResultMessage({
    eventKey: `homework-grade-provisional:${submission._id}:${answerHash}`,
    sender: homework.createdBy,
    receiver: submission.student,
    subject: `Provisional result: ${homework.title}`,
    body: `Your AI-reviewed result for "${homework.title}" is ready: ${submission.grade.suggestedMarks}/${submission.grade.maximumMarks}. ${submission.grade.feedback}\n\nReview the provisional result in Assignments. It becomes official only after your teacher confirms it.`
  });
};

const notifyFinalResult = async (submission, homework, mark) => {
  const answerHash = submission.grade.answerHash || submission.answerHash;
  const breakdown = getMarkBreakdown(mark);
  await createResultMessage({
    eventKey: `homework-grade-final:${submission._id}:${answerHash}`,
    sender: homework.createdBy,
    receiver: submission.student,
    subject: `Official mark: ${homework.title}`,
    body: `Your teacher confirmed your result for "${homework.title}": ${breakdown.finalMarks}/${mark.totalMarks}.${submission.grade.approvedFeedback ? `\n\n${submission.grade.approvedFeedback}` : ''}`
  });
};

const loadSubmission = async (submissionId) => {
  const submission = await HomeworkSubmission.findById(submissionId);
  if (!submission) return null;
  const homework = await Homework.findById(submission.homework).populate('grading.assessment');
  if (!homework?.grading?.enabled || !homework.grading.assessment) return { submission, homework: null };
  return { submission, homework };
};

const gradeSubmission = async (submissionId) => {
  let context = await loadSubmission(submissionId);
  if (!context?.homework) return context?.submission || null;
  let { submission, homework } = context;
  if (['approved', 'rejected'].includes(submission.grade?.status)) return submission;

  const answerHash = submission.answerHash || hashAnswer(submission.answer);
  if (!submission.answerHash || submission.grade?.answerHash !== answerHash) {
    submission = await HomeworkSubmission.findOneAndUpdate(
      { _id: submission._id },
      { $set: { answerHash, grade: pendingGrade(answerHash) } },
      { new: true }
    );
  }

  if (submission.grade.status === 'ready') {
    try {
      await notifyProvisionalResult(submission, homework);
      if (!submission.grade.provisionalNotifiedAt) {
        submission = await HomeworkSubmission.findByIdAndUpdate(
          submission._id,
          { $set: { 'grade.provisionalNotifiedAt': new Date() } },
          { new: true }
        );
      }
    } catch {
      return submission;
    }
    return submission;
  }
  if (submission.grade.status === 'processing') return submission;

  submission = await HomeworkSubmission.findOneAndUpdate(
    { _id: submission._id, 'grade.status': { $in: ['pending', 'failed'] } },
    { $set: { 'grade.status': 'processing', 'grade.error': '' } },
    { new: true }
  );
  if (!submission || submission.grade.status !== 'processing') return submission;

  const assessment = homework.grading.assessment;
  try {
    const result = await gradeAnswer({
      question: `${homework.title}\n${homework.instructions}`.trim(),
      answer: submission.answer,
      maximum_marks: assessment.maximumMarks,
      rubric: assessment.description || ''
    });
    const suggestedMarks = Number(result.suggested_marks);
    const confidence = Number(result.confidence);
    if (!Number.isFinite(suggestedMarks) || suggestedMarks < 0 || suggestedMarks > assessment.maximumMarks
      || !Number.isFinite(confidence) || confidence < 0 || confidence > 1
      || typeof result.feedback !== 'string' || !result.feedback.trim()) {
      throw new Error('Invalid AI grading result');
    }
    submission = await HomeworkSubmission.findByIdAndUpdate(
      submission._id,
      {
        $set: {
          grade: {
            status: 'ready',
            answerHash,
            suggestedMarks: roundMark(suggestedMarks),
            maximumMarks: assessment.maximumMarks,
            feedback: result.feedback.trim().slice(0, 2000),
            confidence,
            modelVersion: String(result.model_version || '').slice(0, 100),
            generatedAt: new Date(),
            provisionalNotifiedAt: null,
            studentReviewedAt: null,
            reviewedAt: null,
            reviewedBy: null,
            approvedMarks: null,
            approvedFeedback: '',
            officialMark: null,
            finalNotifiedAt: null,
            error: ''
          }
        }
      },
      { new: true }
    );
  } catch {
    submission = await HomeworkSubmission.findByIdAndUpdate(
      submission._id,
      {
        $set: {
          'grade.status': 'failed',
          'grade.answerHash': answerHash,
          'grade.maximumMarks': assessment.maximumMarks,
          'grade.error': 'AI grading is unavailable right now.',
          'grade.generatedAt': new Date()
        }
      },
      { new: true }
    );
    return submission;
  }

  try {
    await notifyProvisionalResult(submission, homework);
    submission = await HomeworkSubmission.findByIdAndUpdate(
      submission._id,
      { $set: { 'grade.provisionalNotifiedAt': new Date() } },
      { new: true }
    );
  } catch {
    return submission;
  }
  return submission;
};

class HomeworkGradingError extends Error {
  constructor(status, message, fields = {}) {
    super(message);
    this.status = status;
    this.fields = fields;
  }
}

const validateApproval = (marks, feedback, maximumMarks) => {
  const fields = {};
  const value = Number(marks);
  if (marks === '' || marks === null || marks === undefined || !Number.isFinite(value)) {
    fields.marks = 'Enter a valid official mark.';
  } else if (value < 0 || value > maximumMarks) {
    fields.marks = `Enter a mark between 0 and ${maximumMarks}.`;
  } else if (Math.abs(value * 100 - Math.round(value * 100)) > 0.000001) {
    fields.marks = 'Use no more than two decimal places.';
  }
  if (typeof feedback !== 'string') fields.feedback = 'Feedback must be text.';
  else if (feedback.trim().length > 2000) fields.feedback = 'Feedback must be 2,000 characters or fewer.';
  if (Object.keys(fields).length) {
    throw new HomeworkGradingError(400, 'Please correct the highlighted review fields.', fields);
  }
  return { marks: roundMark(value), feedback: feedback.trim() };
};

const publishOfficialMark = async ({ submission, homework, teacherId, approvedMarks, approvedFeedback }) => {
  const assessment = homework.grading.assessment;
  let mark = await Mark.findOne({ assessment: assessment._id, student: submission.student });
  const reason = approvedFeedback
    ? `AI homework approval: ${approvedFeedback}`.slice(0, 500)
    : 'Teacher approval of AI-graded homework';

  if (!mark) {
    mark = await Mark.create({
      student: submission.student,
      subject: assessment.module,
      term: assessment.term,
      testName: `${assessment.assessmentType} ${assessment.assessmentNumber}`,
      marks: approvedMarks,
      originalMarks: approvedMarks,
      totalMarks: assessment.maximumMarks,
      enteredBy: teacherId,
      assessment: assessment._id
    });
  } else {
    const previousObtained = roundMark(getOriginalMarks(mark) + getAdjustmentTotal(mark));
    const delta = roundMark(approvedMarks - previousObtained);
    if (delta !== 0) {
      const finalMarks = roundMark(Math.max(0, Math.min(assessment.maximumMarks, approvedMarks - getDeductionTotal(mark))));
      mark.markAdjustments.push({
        delta,
        previousObtained,
        adjustedObtained: approvedMarks,
        previousFinalMarks: getFinalMarks(mark),
        finalMarks,
        reason,
        adjustedBy: teacherId,
        adjustedAt: new Date()
      });
    }
    mark.marks = getFinalMarks(mark);
    mark.enteredBy = teacherId;
    await mark.save();
  }

  submission = await HomeworkSubmission.findByIdAndUpdate(
    submission._id,
    { $set: { 'grade.officialMark': mark._id } },
    { new: true }
  );
  await notifyFinalResult(submission, homework, mark);
  await HomeworkSubmission.findByIdAndUpdate(
    submission._id,
    { $set: { 'grade.finalNotifiedAt': new Date() } },
    { new: true }
  );
  return mark;
};

const approveSubmission = async ({ homeworkId, submissionId, teacherId, marks, feedback }) => {
  const homework = await Homework.findOne({ _id: homeworkId, createdBy: teacherId }).populate('grading.assessment');
  if (!homework) throw new HomeworkGradingError(404, 'Homework assignment not found.');
  if (!homework.grading?.enabled || !homework.grading.assessment) {
    throw new HomeworkGradingError(400, 'This homework is not linked to a graded assessment.');
  }
  let submission = await HomeworkSubmission.findOne({ _id: submissionId, homework: homework._id });
  if (!submission || !homework.assignedStudents.some((studentId) => String(studentId) === String(submission.student))) {
    throw new HomeworkGradingError(404, 'Student submission not found.');
  }
  if (submission.grade.status === 'approved') {
    const mark = submission.grade.officialMark
      ? await Mark.findById(submission.grade.officialMark)
      : await Mark.findOne({ assessment: homework.grading.assessment._id, student: submission.student });
    if (mark) {
      await notifyFinalResult(submission, homework, mark);
      if (!submission.grade.finalNotifiedAt) {
        submission = await HomeworkSubmission.findByIdAndUpdate(
          submission._id,
          { $set: { 'grade.finalNotifiedAt': new Date() } },
          { new: true }
        );
      }
      return { submission, mark };
    }
    throw new HomeworkGradingError(409, 'The official mark could not be found. Contact an administrator.');
  }
  if (submission.grade.status !== 'ready' || !submission.grade.provisionalNotifiedAt || !submission.grade.studentReviewedAt) {
    throw new HomeworkGradingError(409, 'The student must review the provisional AI result before it can be approved.');
  }
  const answerHash = submission.answerHash || hashAnswer(submission.answer);
  if (submission.grade.answerHash !== answerHash) {
    throw new HomeworkGradingError(409, 'The student changed this answer. Request a new AI grade before approving it.');
  }
  const approved = validateApproval(marks, feedback, homework.grading.assessment.maximumMarks);
  submission = await HomeworkSubmission.findOneAndUpdate(
    { _id: submission._id, 'grade.status': 'ready' },
    {
      $set: {
        'grade.status': 'approved',
        'grade.reviewedAt': new Date(),
        'grade.reviewedBy': teacherId,
        'grade.approvedMarks': approved.marks,
        'grade.approvedFeedback': approved.feedback
      }
    },
    { new: true }
  );
  if (!submission) throw new HomeworkGradingError(409, 'This AI result has already been reviewed.');

  try {
    const mark = await publishOfficialMark({
      submission,
      homework,
      teacherId,
      approvedMarks: approved.marks,
      approvedFeedback: approved.feedback
    });
    return { submission: await HomeworkSubmission.findById(submission._id), mark };
  } catch (error) {
    await HomeworkSubmission.findOneAndUpdate(
      { _id: submission._id, 'grade.status': 'approved', 'grade.officialMark': null },
      {
        $set: {
          'grade.status': 'ready',
          'grade.reviewedAt': null,
          'grade.reviewedBy': null,
          'grade.approvedMarks': null,
          'grade.approvedFeedback': ''
        }
      }
    );
    throw error;
  }
};

const markStudentReviewed = async ({ homeworkId, studentId }) => {
  const submission = await HomeworkSubmission.findOne({ homework: homeworkId, student: studentId });
  if (!submission || submission.grade.status !== 'ready' || !submission.grade.provisionalNotifiedAt) {
    throw new HomeworkGradingError(404, 'Provisional result not found.');
  }
  const answerHash = submission.answerHash || hashAnswer(submission.answer);
  if (submission.grade.answerHash !== answerHash) {
    throw new HomeworkGradingError(409, 'This result belongs to an older answer.');
  }
  return HomeworkSubmission.findByIdAndUpdate(
    submission._id,
    { $set: { 'grade.studentReviewedAt': submission.grade.studentReviewedAt || new Date() } },
    { new: true }
  );
};

module.exports = {
  HomeworkGradingError,
  approveSubmission,
  gradeSubmission,
  hashAnswer,
  markStudentReviewed,
  pendingGrade,
  serializeStudentGrade,
  serializeTeacherGrade,
  validateApproval
};
