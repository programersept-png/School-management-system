const test = require('node:test');
const assert = require('node:assert/strict');
const Assessment = require('./Assessment');
const AssessmentSubmission = require('./AssessmentSubmission');

const onlineAssessmentData = () => ({
  module: 'Mathematics',
  className: 'S1A',
  assessmentType: 'CAT',
  term: 'Term 1',
  maximumMarks: 2,
  assessmentNumber: 'Assessment 1',
  description: 'Answer both questions.',
  deliveryMode: 'online',
  title: 'Algebra check',
  status: 'draft',
  durationMinutes: 30,
  deadlineAt: new Date(Date.now() + 3600000),
  createdBy: '507f1f77bcf86cd799439011',
  questions: [
    { id: 'q1', type: 'true_false', prompt: '2 + 2 = 4', marks: 1, correctAnswer: 'true' },
    { id: 'q2', type: 'short_answer', prompt: 'Name an even number.', marks: 1, correctAnswer: '2' }
  ]
});

test('accepts a valid online assessment with questions and scheduling', async () => {
  const assessment = new Assessment(onlineAssessmentData());
  await assessment.validate();
  assert.equal(assessment.deliveryMode, 'online');
  assert.equal(assessment.questions.length, 2);
  assert.equal(assessment.questionsRevision, 1);
});

test('rejects invalid online question types and marks', async () => {
  const data = onlineAssessmentData();
  data.questions[0].type = 'unsupported';
  data.questions[1].marks = -1;
  const assessment = new Assessment(data);
  await assert.rejects(assessment.validate(), (error) => {
    assert.ok(error.errors['questions.0.type']);
    assert.ok(error.errors['questions.1.marks']);
    return true;
  });
});

test('keeps legacy assessments in marks delivery mode by default', async () => {
  const data = onlineAssessmentData();
  delete data.deliveryMode;
  delete data.title;
  delete data.status;
  delete data.durationMinutes;
  delete data.deadlineAt;
  delete data.questions;
  const assessment = new Assessment(data);
  await assessment.validate();
  assert.equal(assessment.deliveryMode, 'marks');
});

test('creates locked submission defaults and enforces non-negative review scores', async () => {
  const submission = new AssessmentSubmission({
    assessment: '507f1f77bcf86cd799439012',
    student: '507f1f77bcf86cd799439013'
  });
  await submission.validate();
  assert.equal(submission.status, 'draft');
  assert.equal(submission.version, 0);
  assert.equal(submission.review.status, 'pending');
  assert.equal(submission.aiSuggestion.status, 'idle');
  submission.review.score = -1;
  await assert.rejects(submission.validate(), /review\.score/);
});

test('defines one submission per student and assessment', () => {
  const indexes = AssessmentSubmission.schema.indexes();
  assert.ok(indexes.some(([fields, options]) => (
    fields.assessment === 1 && fields.student === 1 && options.unique === true
  )));
});
