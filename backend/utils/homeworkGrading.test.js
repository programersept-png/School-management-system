const test = require('node:test');
const assert = require('node:assert/strict');
const Homework = require('../models/Homework');
const HomeworkSubmission = require('../models/HomeworkSubmission');
const Message = require('../models/Message');
const {
  HomeworkGradingError,
  hashAnswer,
  pendingGrade,
  serializeStudentGrade,
  serializeTeacherGrade,
  validateApproval
} = require('./homeworkGrading');

const studentId = '507f1f77bcf86cd799439011';
const teacherId = '507f1f77bcf86cd799439012';
const moduleId = '507f1f77bcf86cd799439013';
const assessmentId = '507f1f77bcf86cd799439014';
const homeworkId = '507f1f77bcf86cd799439015';

const readySubmission = () => {
  const answerHash = hashAnswer('Photosynthesis converts light into chemical energy.');
  return {
    _id: '507f1f77bcf86cd799439016',
    answerHash,
    grade: {
      ...pendingGrade(answerHash),
      status: 'ready',
      suggestedMarks: 8.5,
      maximumMarks: 10,
      feedback: 'Clear explanation with one useful example.',
      confidence: 0.82,
      modelVersion: 'grading-model',
      generatedAt: new Date('2026-11-27T10:00:00.000Z'),
      provisionalNotifiedAt: new Date('2026-11-27T10:00:01.000Z')
    }
  };
};

test('hashes answer versions so changed answers invalidate old AI results', () => {
  const first = hashAnswer('First answer');
  assert.match(first, /^[a-f0-9]{64}$/);
  assert.equal(first, hashAnswer('First answer'));
  assert.notEqual(first, hashAnswer('Changed answer'));
});

test('resets all review and publication fields for a new answer version', () => {
  const answerHash = hashAnswer('New answer');
  const grade = pendingGrade(answerHash);
  assert.equal(grade.status, 'pending');
  assert.equal(grade.answerHash, answerHash);
  assert.equal(grade.suggestedMarks, null);
  assert.equal(grade.studentReviewedAt, null);
  assert.equal(grade.officialMark, null);
  assert.equal(grade.finalNotifiedAt, null);
});

test('shows provisional results to students but hides AI marks from teachers until review', () => {
  const submission = readySubmission();
  const studentGrade = serializeStudentGrade(submission);
  const teacherGrade = serializeTeacherGrade(submission);

  assert.equal(studentGrade.status, 'ready');
  assert.equal(studentGrade.suggestedMarks, 8.5);
  assert.equal(studentGrade.approvedMarks, null);
  assert.equal(teacherGrade.status, 'awaiting_student');
  assert.equal(teacherGrade.suggestedMarks, undefined);

  submission.grade.studentReviewedAt = new Date('2026-11-27T10:05:00.000Z');
  const reviewedTeacherGrade = serializeTeacherGrade(submission);
  assert.equal(reviewedTeacherGrade.status, 'ready');
  assert.equal(reviewedTeacherGrade.suggestedMarks, 8.5);
});

test('serializes official results without exposing them as provisional suggestions', () => {
  const submission = readySubmission();
  submission.grade.status = 'approved';
  submission.grade.studentReviewedAt = new Date('2026-11-27T10:05:00.000Z');
  submission.grade.approvedMarks = 9;
  submission.grade.approvedFeedback = 'Corrected the missing example.';
  submission.grade.reviewedAt = new Date('2026-11-27T11:00:00.000Z');

  const grade = serializeStudentGrade(submission);
  assert.equal(grade.status, 'approved');
  assert.equal(grade.approvedMarks, 9);
  assert.equal(grade.approvedFeedback, 'Corrected the missing example.');
  assert.equal(grade.studentReviewedAt.toISOString(), '2026-11-27T10:05:00.000Z');
});

test('validates official marks against the assessment maximum and decimal precision', () => {
  assert.deepEqual(validateApproval('8.50', '  Good work.  ', 10), {
    marks: 8.5,
    feedback: 'Good work.'
  });
  for (const marks of ['', 'no', -1, 11, 8.555]) {
    assert.throws(() => validateApproval(marks, '', 10), HomeworkGradingError);
  }
  assert.throws(() => validateApproval(8, 'x'.repeat(2001), 10), HomeworkGradingError);
});

test('requires linked grading metadata to be internally consistent', async () => {
  const homework = new Homework({
    title: 'Graded homework',
    module: moduleId,
    className: 'S1A',
    targetType: 'class',
    instructions: 'Answer the question.',
    grading: { enabled: true, assessment: assessmentId },
    createdBy: teacherId
  });
  await homework.validate();
  assert.equal(homework.grading.assessment.toString(), assessmentId);

  homework.grading.assessment = null;
  await assert.rejects(homework.validate(), /Select an assessment for AI grading/);
});

test('stores answer hashes and review metadata on submissions', async () => {
  const answerHash = hashAnswer('Answer');
  const submission = new HomeworkSubmission({
    homework: homeworkId,
    student: studentId,
    answer: 'Answer',
    answerHash,
    grade: { ...pendingGrade(answerHash), status: 'approved', approvedMarks: 7 }
  });
  await submission.validate();
  assert.equal(submission.answerHash, answerHash);
  assert.equal(submission.grade.approvedMarks, 7);
});

test('supports idempotent system message keys without indexing ordinary messages', () => {
  assert.ok(Message.schema.indexes().some(([fields, options]) => (
    fields.eventKey === 1 && options.unique && options.sparse
  )));
});
