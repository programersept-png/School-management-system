const test = require('node:test');
const assert = require('node:assert/strict');
const {
  buildLocalSuggestion,
  getAssessmentAvailabilityError,
  getUnansweredQuestionIds,
  sanitizeAnswers,
  sanitizeRichText,
  serializeStudentAssessment,
  validateAssessmentInput
} = require('./onlineAssessment');

const validBody = () => ({
  module: 'Mathematics',
  className: 'S1A',
  title: 'Algebra check',
  topic: 'Linear equations',
  description: '<p>Show your working.</p>',
  assessmentType: 'CAT',
  term: 'Term 1',
  assessmentNumber: 'Assessment 1',
  maximumMarks: 5,
  durationMinutes: 45,
  latePolicy: 'reject',
  openAt: null,
  deadlineAt: new Date(Date.now() + 3600000).toISOString(),
  questions: [
    { id: 'q1', type: 'multiple_choice', prompt: '2 + 2?', marks: 1, options: [{ id: 'a', text: '3' }, { id: 'b', text: '4' }], correctAnswer: 'b', rubric: '' },
    { id: 'q2', type: 'true_false', prompt: '4 is even.', marks: 1, correctAnswer: 'true', rubric: '' },
    { id: 'q3', type: 'essay', prompt: 'Explain algebra.', marks: 3, correctAnswer: '', rubric: 'Clear explanation' }
  ]
});

test('validates a complete online assessment and sanitizes rich text', () => {
  const result = validateAssessmentInput(validBody());
  assert.equal(result.value.maximumMarks, 5);
  assert.equal(result.value.topic, 'Linear equations');
  assert.equal(result.value.questions.length, 3);
  assert.equal(result.value.description, '<p>Show your working.</p>');
});

test('rejects question totals that do not match maximum marks', () => {
  const body = validBody();
  body.maximumMarks = 6;
  const result = validateAssessmentInput(body);
  assert.match(result.fields.maximumMarks, /must add up to 5/);
});

test('rejects invalid multiple choice answers and duplicate question ids', () => {
  const invalidAnswer = validBody();
  invalidAnswer.questions[0].correctAnswer = 'missing';
  assert.ok(validateAssessmentInput(invalidAnswer).fields['questions.0.correctAnswer']);

  const duplicateIds = validBody();
  duplicateIds.questions[1].id = 'q1';
  assert.ok(validateAssessmentInput(duplicateIds).fields['questions.1.id']);
});

test('sanitizes scripts and event handlers from rich text', () => {
  const clean = sanitizeRichText('<p onclick="alert(1)">Safe<script>alert(1)</script><strong>text</strong></p>');
  assert.equal(clean, '<p>Safe<strong>text</strong></p>');
});

test('sanitizes draft answers while preserving uploaded attachments', () => {
  const questions = [
    { id: 'q1', type: 'multiple_choice', options: [{ id: 'a' }, { id: 'b' }] },
    { id: 'q2', type: 'file', options: [] }
  ];
  const existing = [{ questionId: 'q2', text: '', selectedOption: '', attachment: { storedName: 'file.pdf', originalName: 'file.pdf' } }];
  const result = sanitizeAnswers([{ questionId: 'q1', selectedOption: 'b', text: '' }], questions, existing);
  assert.deepEqual(Object.keys(result.fields), []);
  assert.equal(result.answers[0].selectedOption, 'b');
  assert.equal(result.answers[1].attachment.storedName, 'file.pdf');
});

test('reports unanswered questions using type-specific completion rules', () => {
  const questions = [
    { id: 'q1', type: 'multiple_choice' },
    { id: 'q2', type: 'essay' },
    { id: 'q3', type: 'diagram' }
  ];
  const answers = [
    { questionId: 'q1', selectedOption: 'a' },
    { questionId: 'q2', text: '<p>Answer</p>' },
    { questionId: 'q3', text: '', attachment: null }
  ];
  assert.deepEqual(getUnansweredQuestionIds(questions, answers), ['q3']);
});

test('builds transparent local suggestions without inventing essay marks', () => {
  const assessment = {
    maximumMarks: 5,
    questions: [
      { id: 'q1', type: 'multiple_choice', marks: 1, correctAnswer: 'b' },
      { id: 'q2', type: 'true_false', marks: 1, correctAnswer: 'true' },
      { id: 'q3', type: 'essay', marks: 3, rubric: 'Explanation' }
    ]
  };
  const submission = {
    answers: [
      { questionId: 'q1', selectedOption: 'b' },
      { questionId: 'q2', selectedOption: 'false' },
      { questionId: 'q3', text: 'A response' }
    ]
  };
  const suggestion = buildLocalSuggestion(assessment, submission);
  assert.equal(suggestion.source, 'local_assistance');
  assert.equal(suggestion.score, null);
  assert.equal(suggestion.criteria[0].score, 1);
  assert.equal(suggestion.criteria[1].score, 0);
  assert.equal(suggestion.criteria[2].score, null);
});

test('enforces opening state, deadline rules, and timed duration on the server', () => {
  const now = new Date('2026-11-27T10:00:00.000Z');
  const assessment = {
    status: 'open',
    openAt: new Date('2026-11-27T09:00:00.000Z'),
    deadlineAt: new Date('2026-11-27T11:00:00.000Z'),
    latePolicy: 'reject',
    durationMinutes: 30
  };
  const submission = { startedAt: new Date('2026-11-27T09:20:00.000Z') };
  assert.equal(getAssessmentAvailabilityError(assessment, submission, now)?.status, 410);
  assert.equal(getAssessmentAvailabilityError({ ...assessment, durationMinutes: null }, submission, now), null);
  assert.equal(getAssessmentAvailabilityError({ ...assessment, status: 'draft' }, submission, now)?.status, 409);
  assert.equal(getAssessmentAvailabilityError({ ...assessment, openAt: new Date('2026-11-27T10:30:00.000Z') }, submission, now)?.status, 403);
  assert.equal(getAssessmentAvailabilityError({ ...assessment, deadlineAt: new Date('2026-11-27T09:30:00.000Z'), durationMinutes: null }, submission, now)?.status, 410);
  assert.equal(getAssessmentAvailabilityError({ ...assessment, deadlineAt: new Date('2026-11-27T09:30:00.000Z'), latePolicy: 'allow', durationMinutes: null }, submission, now), null);
});

test('does not expose scores or feedback before publication', () => {
  const assessment = { resultsPublishedAt: null, questions: [], resultRevision: 0 };
  const submission = { status: 'submitted', review: { status: 'reviewed', score: 4, feedback: 'Well done' } };
  const hidden = serializeStudentAssessment(assessment, submission);
  assert.equal(hidden.submission.score, null);
  assert.equal(hidden.submission.feedback, '');
  assessment.resultsPublishedAt = new Date();
  const visible = serializeStudentAssessment(assessment, submission);
  assert.equal(visible.submission.score, 4);
  assert.equal(visible.submission.feedback, 'Well done');
});
